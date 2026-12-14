'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Pure Node.js low-memory media finalizer & segment merger for EdmaCam Pro.
 * Converts Chromium MediaRecorder fragmented MP4 (fMP4 with duration=0, moov+moof/mdat)
 * — including multi-segment pause/resume recordings — into a single standard progressive
 * faststart MP4 (ftyp + moov[stts,stss,stsc,stsz,stco/co64] + mdat) with locked A/V sync
 * so Windows 11 Media Player / Películas y TV / Filmora / CapCut play and seek cleanly.
 */

function makeBox(typeStr, ...payloads) {
    const typeBuf = Buffer.from(typeStr, 'ascii');
    const body = payloads.length === 1 ? payloads[0] : Buffer.concat(payloads);
    const totalLen = 8 + body.length;
    if (totalLen <= 0xffffffff) {
        const hdr = Buffer.allocUnsafe(8);
        hdr.writeUInt32BE(totalLen, 0);
        typeBuf.copy(hdr, 4, 0, 4);
        return Buffer.concat([hdr, body]);
    }
    const hdr = Buffer.allocUnsafe(16);
    hdr.writeUInt32BE(1, 0);
    typeBuf.copy(hdr, 4, 0, 4);
    hdr.writeBigUInt64BE(BigInt(totalLen + 8), 8);
    return Buffer.concat([hdr, body]);
}

function makeFullBox(typeStr, version, flags, ...payloads) {
    const vf = Buffer.allocUnsafe(4);
    vf.writeUInt32BE(((version & 0xff) << 24) | (flags & 0xffffff), 0);
    return makeBox(typeStr, vf, ...payloads);
}

function parseChildBoxes(buf, start = 0, end = buf.length) {
    const out = [];
    let pos = start;
    while (pos + 8 <= end) {
        let size = buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        let hdrSize = 8;
        if (size === 1) {
            if (pos + 16 > end) break;
            size = Number(buf.readBigUInt64BE(pos + 8));
            hdrSize = 16;
        } else if (size === 0) {
            size = end - pos;
        }
        if (size < hdrSize || pos + size > end) break;
        out.push({
            type,
            raw: buf.subarray(pos, pos + size),
            body: buf.subarray(pos + hdrSize, pos + size),
            size,
            hdrSize
        });
        pos += size;
    }
    return out;
}

async function readBoxHeaderAt(fd, pos, fileSize) {
    if (pos + 8 > fileSize) return null;
    const hdr = Buffer.allocUnsafe(16);
    const toRead = Math.min(16, fileSize - pos);
    const { bytesRead } = await fd.read(hdr, 0, toRead, pos);
    if (bytesRead < 8) return null;
    let size = hdr.readUInt32BE(0);
    const type = hdr.toString('ascii', 4, 8);
    let hdrSize = 8;
    if (size === 1) {
        if (bytesRead < 16) return null;
        size = Number(hdr.readBigUInt64BE(8));
        hdrSize = 16;
    } else if (size === 0) {
        size = fileSize - pos;
    }
    if (size < hdrSize || pos + size > fileSize) return null;
    return { type, pos, size, hdrSize, payloadPos: pos + hdrSize, payloadSize: size - hdrSize };
}

async function readRange(fd, pos, len) {
    const buf = Buffer.allocUnsafe(len);
    let offset = 0;
    while (offset < len) {
        const { bytesRead } = await fd.read(buf, offset, len - offset, pos + offset);
        if (bytesRead === 0) break;
        offset += bytesRead;
    }
    return offset === len ? buf : buf.subarray(0, offset);
}

function patchDurationInBox(rawBox, offsetV0, offsetV1, newDuration) {
    const copy = Buffer.from(rawBox);
    const hdrSize = copy.readUInt32BE(0) === 1 ? 16 : 8;
    const version = copy[hdrSize];
    const durBig = BigInt(Math.max(0, Math.round(newDuration)));
    if (version === 0) {
        const clamped = durBig > 0xffffffffn ? 0xffffffff : Number(durBig);
        copy.writeUInt32BE(clamped, hdrSize + offsetV0);
    } else {
        copy.writeBigUInt64BE(durBig, hdrSize + offsetV1);
    }
    return copy;
}

function readTimescaleAndDuration(rawBox, tsOffV0, durOffV0, tsOffV1, durOffV1) {
    const hdrSize = rawBox.readUInt32BE(0) === 1 ? 16 : 8;
    const version = rawBox[hdrSize];
    if (version === 0) {
        return {
            timescale: rawBox.readUInt32BE(hdrSize + tsOffV0),
            duration: rawBox.readUInt32BE(hdrSize + durOffV0)
        };
    }
    return {
        timescale: rawBox.readUInt32BE(hdrSize + tsOffV1),
        duration: Number(rawBox.readBigUInt64BE(hdrSize + durOffV1))
    };
}

function readTrackId(tkhdRaw) {
    const hdrSize = tkhdRaw.readUInt32BE(0) === 1 ? 16 : 8;
    const version = tkhdRaw[hdrSize];
    return tkhdRaw.readUInt32BE(hdrSize + (version === 0 ? 12 : 20));
}

function parseStsdEntries(stsdRaw) {
    const hdrSize = stsdRaw.readUInt32BE(0) === 1 ? 16 : 8;
    const body = stsdRaw.subarray(hdrSize);
    if (body.length < 8) return [];
    const count = body.readUInt32BE(4);
    const entries = [];
    let pos = 8;
    for (let i = 0; i < count && pos + 8 <= body.length; i++) {
        const sz = body.readUInt32BE(pos);
        if (sz < 8 || pos + sz > body.length) break;
        entries.push(Buffer.from(body.subarray(pos, pos + sz)));
        pos += sz;
    }
    return entries;
}

function buildStsdBox(entries) {
    const countBuf = Buffer.allocUnsafe(4);
    countBuf.writeUInt32BE(entries.length, 0);
    return makeFullBox('stsd', 0, 0, countBuf, ...entries);
}

function detectAudioParamsFromStsd(stsdRaw) {
    const entries = parseStsdEntries(stsdRaw);
    if (entries.length === 0) return { channels: 2, sampleRate: 48000 };
    const entry = entries[0];
    // MP4AudioSampleEntry: 8-byte box hdr + 6 reserved + 2 dataRefIdx + 8 reserved + 2 channels + 2 sampleSize + 4 predef + 4 sampleRate(16.16)
    let channels = 2;
    let sampleRate = 48000;
    if (entry.length >= 36) {
        channels = entry.readUInt16BE(24) || 2;
        const srFixed = entry.readUInt32BE(32);
        const sr = srFixed >>> 16;
        if (sr >= 8000 && sr <= 192000) sampleRate = sr;
    }
    return { channels, sampleRate };
}

function buildSilentAacFrame(channels) {
    // Minimal valid raw AAC-LC frame (1024 samples of silence):
    // Stereo: CPE(id=0) + zero + END; Mono: SCE(id=0) + zero + END
    if (channels === 1) {
        return Buffer.from([0x01, 0x18, 0x20, 0x07]);
    }
    return Buffer.from([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]);
}

function buildStts(durations) {
    const runs = [];
    for (let i = 0; i < durations.length; i++) {
        const d = Math.max(0, Math.round(durations[i]));
        if (runs.length > 0 && runs[runs.length - 1].delta === d) {
            runs[runs.length - 1].count++;
        } else {
            runs.push({ count: 1, delta: d });
        }
    }
    const body = Buffer.allocUnsafe(4 + runs.length * 8);
    body.writeUInt32BE(runs.length, 0);
    for (let i = 0; i < runs.length; i++) {
        body.writeUInt32BE(runs[i].count, 4 + i * 8);
        body.writeUInt32BE(runs[i].delta, 8 + i * 8);
    }
    return makeFullBox('stts', 0, 0, body);
}

function buildCtts(ctos) {
    let hasNonZero = false;
    let hasNegative = false;
    for (let i = 0; i < ctos.length; i++) {
        if (ctos[i] !== 0) hasNonZero = true;
        if (ctos[i] < 0) hasNegative = true;
    }
    if (!hasNonZero) return null;
    const runs = [];
    for (let i = 0; i < ctos.length; i++) {
        const o = Math.round(ctos[i]);
        if (runs.length > 0 && runs[runs.length - 1].offset === o) {
            runs[runs.length - 1].count++;
        } else {
            runs.push({ count: 1, offset: o });
        }
    }
    const body = Buffer.allocUnsafe(4 + runs.length * 8);
    body.writeUInt32BE(runs.length, 0);
    for (let i = 0; i < runs.length; i++) {
        body.writeUInt32BE(runs[i].count, 4 + i * 8);
        if (hasNegative) {
            body.writeInt32BE(runs[i].offset, 8 + i * 8);
        } else {
            body.writeUInt32BE(runs[i].offset >>> 0, 8 + i * 8);
        }
    }
    return makeFullBox('ctts', hasNegative ? 1 : 0, 0, body);
}

function buildStss(syncIndices) {
    if (!syncIndices || syncIndices.length === 0) return null;
    const body = Buffer.allocUnsafe(4 + syncIndices.length * 4);
    body.writeUInt32BE(syncIndices.length, 0);
    for (let i = 0; i < syncIndices.length; i++) {
        body.writeUInt32BE(syncIndices[i], 4 + i * 4);
    }
    return makeFullBox('stss', 0, 0, body);
}

function buildStsc(chunks) {
    const entries = [];
    for (let i = 0; i < chunks.length; i++) {
        const spc = chunks[i].sampleCount;
        const sdi = chunks[i].sampleDescIndex || 1;
        const prev = entries[entries.length - 1];
        if (!prev || prev.spc !== spc || prev.sdi !== sdi) {
            entries.push({ firstChunk: i + 1, spc, sdi });
        }
    }
    const body = Buffer.allocUnsafe(4 + entries.length * 12);
    body.writeUInt32BE(entries.length, 0);
    for (let i = 0; i < entries.length; i++) {
        body.writeUInt32BE(entries[i].firstChunk, 4 + i * 12);
        body.writeUInt32BE(entries[i].spc, 8 + i * 12);
        body.writeUInt32BE(entries[i].sdi, 12 + i * 12);
    }
    return makeFullBox('stsc', 0, 0, body);
}

function buildStsz(sizes) {
    const body = Buffer.allocUnsafe(8 + sizes.length * 4);
    body.writeUInt32BE(0, 0);
    body.writeUInt32BE(sizes.length, 4);
    for (let i = 0; i < sizes.length; i++) {
        body.writeUInt32BE(sizes[i], 8 + i * 4);
    }
    return makeFullBox('stsz', 0, 0, body);
}

function buildChunkOffsets(offsets, use64Bit) {
    if (!use64Bit) {
        const body = Buffer.allocUnsafe(4 + offsets.length * 4);
        body.writeUInt32BE(offsets.length, 0);
        for (let i = 0; i < offsets.length; i++) {
            body.writeUInt32BE(Number(offsets[i]), 4 + i * 4);
        }
        return makeFullBox('stco', 0, 0, body);
    }
    const body = Buffer.allocUnsafe(4 + offsets.length * 8);
    body.writeUInt32BE(offsets.length, 0);
    for (let i = 0; i < offsets.length; i++) {
        body.writeBigUInt64BE(BigInt(offsets[i]), 4 + i * 8);
    }
    return makeFullBox('co64', 0, 0, body);
}

async function parseFragmentedMp4Segment(filePath, segmentIndex) {
    const fd = await fs.promises.open(filePath, 'r');
    try {
        const stat = await fd.stat();
        const fileSize = stat.size;
        if (fileSize < 16) return { isFmp4: false, reason: 'too-small' };

        let pos = 0;
        let ftypBuf = null;
        let moovBuf = null;
        const moofs = [];
        let hasMdat = false;

        while (pos + 8 <= fileSize) {
            const box = await readBoxHeaderAt(fd, pos, fileSize);
            if (!box) break;
            if (box.type === 'ftyp' && !ftypBuf) {
                ftypBuf = await readRange(fd, box.pos, box.size);
            } else if (box.type === 'moov' && !moovBuf) {
                moovBuf = await readRange(fd, box.pos, box.size);
            } else if (box.type === 'moof') {
                moofs.push({ pos: box.pos, buf: await readRange(fd, box.pos, box.size) });
            } else if (box.type === 'mdat') {
                hasMdat = true;
            }
            pos += box.size;
        }

        if (!moovBuf || moofs.length === 0 || !hasMdat) {
            let durationSec = 0;
            let alreadyProgressive = false;
            if (moovBuf) {
                const moovChildren = parseChildBoxes(moovBuf, moovBuf.readUInt32BE(0) === 1 ? 16 : 8);
                const mvhd = moovChildren.find(c => c.type === 'mvhd');
                if (mvhd) {
                    const { timescale, duration } = readTimescaleAndDuration(mvhd.raw, 12, 16, 20, 24);
                    durationSec = timescale > 0 ? duration / timescale : 0;
                    alreadyProgressive = moofs.length === 0;
                }
            }
            return { isFmp4: false, alreadyProgressive, durationSec, reason: 'not-fmp4' };
        }

        const moovHdrSize = moovBuf.readUInt32BE(0) === 1 ? 16 : 8;
        const moovChildren = parseChildBoxes(moovBuf, moovHdrSize);
        const mvhdBox = moovChildren.find(c => c.type === 'mvhd');
        if (!mvhdBox) return { isFmp4: false, reason: 'no-mvhd' };
        const { timescale: mvhdTimescale } = readTimescaleAndDuration(mvhdBox.raw, 12, 16, 20, 24);

        const trexMap = new Map();
        const mvexBox = moovChildren.find(c => c.type === 'mvex');
        if (mvexBox) {
            for (const c of parseChildBoxes(mvexBox.body)) {
                if (c.type === 'trex' && c.body.length >= 20) {
                    const tid = c.body.readUInt32BE(4);
                    trexMap.set(tid, {
                        defaultSampleDescIndex: c.body.readUInt32BE(8) || 1,
                        defaultSampleDuration: c.body.readUInt32BE(12),
                        defaultSampleSize: c.body.readUInt32BE(16),
                        defaultSampleFlags: c.body.readUInt32BE(20)
                    });
                }
            }
        }

        const trackById = new Map();
        const tracksByHandler = new Map();
        for (const trak of moovChildren.filter(c => c.type === 'trak')) {
            const trakChildren = parseChildBoxes(trak.body);
            const tkhd = trakChildren.find(c => c.type === 'tkhd');
            const mdia = trakChildren.find(c => c.type === 'mdia');
            if (!tkhd || !mdia) continue;
            const trackId = readTrackId(tkhd.raw);
            const mdiaChildren = parseChildBoxes(mdia.body);
            const mdhd = mdiaChildren.find(c => c.type === 'mdhd');
            const hdlr = mdiaChildren.find(c => c.type === 'hdlr');
            const minf = mdiaChildren.find(c => c.type === 'minf');
            if (!mdhd || !hdlr || !minf) continue;

            const { timescale: mdhdTimescale } = readTimescaleAndDuration(mdhd.raw, 12, 16, 20, 24);
            const handlerType = hdlr.body.length >= 12 ? hdlr.body.toString('ascii', 8, 12) : `unk_${trackId}`;
            const minfChildren = parseChildBoxes(minf.body);
            const stbl = minfChildren.find(c => c.type === 'stbl');
            if (!stbl) continue;
            const stsd = parseChildBoxes(stbl.body).find(c => c.type === 'stsd');
            if (!stsd) continue;

            const meta = {
                trackId,
                handlerType,
                mdhdTimescale,
                trakChildren,
                mdiaChildren,
                minfChildren,
                tkhd,
                mdhd,
                stsd,
                segDuration: 0,
                sampleCountTotal: 0,
                lastChunkRef: null
            };
            trackById.set(trackId, meta);
            if (!tracksByHandler.has(handlerType)) {
                tracksByHandler.set(handlerType, meta);
            }
        }

        const orderedChunks = [];
        for (const moof of moofs) {
            const moofHdrSize = moof.buf.readUInt32BE(0) === 1 ? 16 : 8;
            const moofChildren = parseChildBoxes(moof.buf, moofHdrSize);

            for (const traf of moofChildren) {
                if (traf.type !== 'traf') continue;
                const trafChildren = parseChildBoxes(traf.body);
                const tfhd = trafChildren.find(c => c.type === 'tfhd');
                if (!tfhd || tfhd.body.length < 8) continue;

                const tfhdFlags = tfhd.body.readUInt32BE(0) & 0xffffff;
                const trackId = tfhd.body.readUInt32BE(4);
                const tMeta = trackById.get(trackId);
                if (!tMeta) continue;

                const trex = trexMap.get(trackId) || {
                    defaultSampleDescIndex: 1,
                    defaultSampleDuration: 0,
                    defaultSampleSize: 0,
                    defaultSampleFlags: 0
                };

                let off = 8;
                let baseDataOffset = moof.pos;
                if (tfhdFlags & 0x000001) {
                    baseDataOffset = Number(tfhd.body.readBigUInt64BE(off));
                    off += 8;
                }

                const sampleDescIndex = (tfhdFlags & 0x000002) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleDescIndex;
                if (tfhdFlags & 0x000002) off += 4;
                const defDuration = (tfhdFlags & 0x000008) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleDuration;
                if (tfhdFlags & 0x000008) off += 4;
                const defSize = (tfhdFlags & 0x000010) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleSize;
                if (tfhdFlags & 0x000010) off += 4;
                const defFlags = (tfhdFlags & 0x000020) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleFlags;
                if (tfhdFlags & 0x000020) off += 4;

                const tfdt = trafChildren.find(c => c.type === 'tfdt');
                if (tfdt && tfdt.body.length >= 8 && tMeta.lastChunkRef && tMeta.lastChunkRef.durations.length > 0) {
                    const tfdtVer = tfdt.body[0];
                    const baseMediaDecodeTime = tfdtVer === 0
                        ? tfdt.body.readUInt32BE(4)
                        : Number(tfdt.body.readBigUInt64BE(4));
                    const drift = baseMediaDecodeTime - tMeta.segDuration;
                    // Only reconcile realistic intra-fragment rounding drift (< 2s)
                    if (drift > 0 && drift < (tMeta.mdhdTimescale * 2)) {
                        const dArr = tMeta.lastChunkRef.durations;
                        dArr[dArr.length - 1] += drift;
                        tMeta.segDuration += drift;
                    }
                }

                let runningOffset = baseDataOffset;
                for (const trun of trafChildren) {
                    if (trun.type !== 'trun' || trun.body.length < 8) continue;
                    const trunVer = trun.body[0];
                    const trunFlags = trun.body.readUInt32BE(0) & 0xffffff;
                    const sampleCount = trun.body.readUInt32BE(4);
                    let toff = 8;

                    if (trunFlags & 0x000001) {
                        const dataOffset = trun.body.readInt32BE(toff);
                        toff += 4;
                        runningOffset = baseDataOffset + dataOffset;
                    }
                    let firstSampleFlags = defFlags;
                    let hasFirstFlags = false;
                    if (trunFlags & 0x000004) {
                        firstSampleFlags = trun.body.readUInt32BE(toff);
                        toff += 4;
                        hasFirstFlags = true;
                    }

                    if (sampleCount === 0) continue;

                    const chunkSrcStart = runningOffset;
                    let chunkBytes = 0;
                    const durations = [];
                    const sizes = [];
                    const ctos = [];
                    const syncFlags = [];

                    for (let i = 0; i < sampleCount; i++) {
                        let sDur = defDuration;
                        let sSize = defSize;
                        let sFlags = (i === 0 && hasFirstFlags) ? firstSampleFlags : defFlags;
                        let sCto = 0;

                        if (trunFlags & 0x000100) { sDur = trun.body.readUInt32BE(toff); toff += 4; }
                        if (trunFlags & 0x000200) { sSize = trun.body.readUInt32BE(toff); toff += 4; }
                        if (trunFlags & 0x000400) { sFlags = trun.body.readUInt32BE(toff); toff += 4; }
                        if (trunFlags & 0x000800) {
                            sCto = trunVer === 0 ? trun.body.readUInt32BE(toff) : trun.body.readInt32BE(toff);
                            toff += 4;
                        }

                        durations.push(sDur);
                        sizes.push(sSize);
                        ctos.push(sCto);
                        syncFlags.push((sFlags & 0x00010000) !== 0);

                        tMeta.segDuration += sDur;
                        tMeta.sampleCountTotal++;
                        chunkBytes += sSize;
                        runningOffset += sSize;
                    }

                    if (chunkBytes > 0) {
                        const chunkObj = {
                            segmentIndex,
                            handlerType: tMeta.handlerType,
                            srcOffset: chunkSrcStart,
                            byteLength: chunkBytes,
                            sampleCount,
                            sampleDescIndex: sampleDescIndex || 1,
                            durations,
                            sizes,
                            ctos,
                            syncFlags
                        };
                        orderedChunks.push(chunkObj);
                        tMeta.lastChunkRef = chunkObj;
                    }
                }
            }
        }

        return {
            isFmp4: true,
            filePath,
            ftypBuf,
            moovChildren,
            mvhdBox,
            mvhdTimescale,
            tracksByHandler,
            orderedChunks
        };
    } finally {
        await fd.close();
    }
}

async function mergeAndFinalizeMp4Segments(segmentPaths, outputPath) {
    const validInputPaths = (Array.isArray(segmentPaths) ? segmentPaths : [segmentPaths])
        .filter(p => p && fs.existsSync(p));
    if (validInputPaths.length === 0) {
        return { processed: false, reason: 'no-inputs' };
    }

    const parsedSegments = [];
    for (let i = 0; i < validInputPaths.length; i++) {
        const parsed = await parseFragmentedMp4Segment(validInputPaths[i], i);
        if (parsed.isFmp4 && parsed.orderedChunks.length > 0) {
            parsedSegments.push(parsed);
        } else if (validInputPaths.length === 1) {
            return {
                processed: false,
                alreadyProgressive: parsed.alreadyProgressive,
                durationSec: parsed.durationSec || 0,
                reason: parsed.reason || 'not-fmp4'
            };
        }
    }

    if (parsedSegments.length === 0) {
        return { processed: false, reason: 'no-samples' };
    }

    const firstSeg = parsedSegments[0];
    const canonicalTracks = new Map();

    // Register canonical tracks in deterministic order ('vide' then 'soun', plus any others)
    const allHandlers = new Set();
    for (const seg of parsedSegments) {
        for (const h of seg.tracksByHandler.keys()) {
            allHandlers.add(h);
        }
    }
    const sortedHandlers = Array.from(allHandlers).sort((a, b) => {
        if (a === 'vide') return -1;
        if (b === 'vide') return 1;
        if (a === 'soun') return -1;
        if (b === 'soun') return 1;
        return a.localeCompare(b);
    });

    for (const handlerType of sortedHandlers) {
        const refSeg = parsedSegments.find(s => s.tracksByHandler.has(handlerType));
        const meta = refSeg.tracksByHandler.get(handlerType);
        canonicalTracks.set(handlerType, {
            trackId: meta.trackId,
            handlerType,
            mdhdTimescale: meta.mdhdTimescale,
            trakChildren: meta.trakChildren,
            mdiaChildren: meta.mdiaChildren,
            minfChildren: meta.minfChildren,
            stsdEntries: parseStsdEntries(meta.stsd.raw),
            durations: [],
            sizes: [],
            ctos: [],
            syncSamples: [],
            hasNonSync: false,
            chunks: [],
            totalDuration: 0
        });
    }

    const copyRuns = [];
    let totalMdatPayloadBytes = 0n;

    for (let sIdx = 0; sIdx < parsedSegments.length; sIdx++) {
        const seg = parsedSegments[sIdx];
        const segDescIndexMap = new Map();

        // Reconcile stsd sample entries if a later segment produced a distinct entry
        for (const [handlerType, segMeta] of seg.tracksByHandler.entries()) {
            const canon = canonicalTracks.get(handlerType);
            const segEntries = parseStsdEntries(segMeta.stsd.raw);
            const idxMap = new Map();
            for (let eIdx = 0; eIdx < segEntries.length; eIdx++) {
                const candidate = segEntries[eIdx];
                let matchIdx = canon.stsdEntries.findIndex(existing => Buffer.compare(existing, candidate) === 0);
                if (matchIdx === -1) {
                    canon.stsdEntries.push(candidate);
                    matchIdx = canon.stsdEntries.length - 1;
                }
                idxMap.set(eIdx + 1, matchIdx + 1);
            }
            segDescIndexMap.set(handlerType, idxMap);
        }

        for (const chunk of seg.orderedChunks) {
            const canon = canonicalTracks.get(chunk.handlerType);
            const segMeta = seg.tracksByHandler.get(chunk.handlerType);
            if (!canon || !segMeta) continue;

            const scaleRatio = (segMeta.mdhdTimescale > 0 && segMeta.mdhdTimescale !== canon.mdhdTimescale)
                ? (canon.mdhdTimescale / segMeta.mdhdTimescale)
                : 1;

            for (let i = 0; i < chunk.sampleCount; i++) {
                const dur = scaleRatio === 1 ? chunk.durations[i] : Math.round(chunk.durations[i] * scaleRatio);
                const cto = scaleRatio === 1 ? chunk.ctos[i] : Math.round(chunk.ctos[i] * scaleRatio);
                const sampleIndex1Based = canon.sizes.length + 1;

                canon.durations.push(dur);
                canon.sizes.push(chunk.sizes[i]);
                canon.ctos.push(cto);
                canon.totalDuration += dur;

                if (chunk.syncFlags[i]) {
                    canon.hasNonSync = true;
                } else if (canon.handlerType === 'vide') {
                    canon.syncSamples.push(sampleIndex1Based);
                }
            }

            const mappedDescIdx = segDescIndexMap.get(chunk.handlerType)?.get(chunk.sampleDescIndex) || 1;
            const outChunk = {
                segmentIndex: chunk.segmentIndex,
                srcPath: seg.filePath,
                srcOffset: chunk.srcOffset,
                byteLength: chunk.byteLength,
                sampleCount: chunk.sampleCount,
                sampleDescIndex: mappedDescIdx,
                outMdatRelOffset: totalMdatPayloadBytes
            };
            canon.chunks.push(outChunk);
            copyRuns.push(outChunk);
            totalMdatPayloadBytes += BigInt(chunk.byteLength);
        }

        // At every pause/resume boundary (between segments), lock video & audio cumulative duration
        if (sIdx < parsedSegments.length - 1) {
            const vide = canonicalTracks.get('vide');
            const soun = canonicalTracks.get('soun');
            if (vide && soun && vide.mdhdTimescale > 0 && soun.mdhdTimescale > 0 && vide.durations.length > 0) {
                const videSec = vide.totalDuration / vide.mdhdTimescale;
                let sounSec = soun.totalDuration / soun.mdhdTimescale;

                if (videSec > sounSec + 0.012) {
                    const { channels, sampleRate } = detectAudioParamsFromStsd(
                        buildStsdBox(soun.stsdEntries)
                    );
                    const silentFrame = buildSilentAacFrame(channels);
                    const frameDur = Math.max(1, Math.round((1024 * soun.mdhdTimescale) / sampleRate));
                    const padCount = Math.floor(((videSec - sounSec) * soun.mdhdTimescale) / frameDur);
                    if (padCount > 0 && padCount <= 250) {
                        const padBuf = Buffer.concat(Array(padCount).fill(silentFrame));
                        const padDurations = Array(padCount).fill(frameDur);
                        const padSizes = Array(padCount).fill(silentFrame.length);
                        for (let p = 0; p < padCount; p++) {
                            soun.durations.push(padDurations[p]);
                            soun.sizes.push(padSizes[p]);
                            soun.ctos.push(0);
                            soun.totalDuration += padDurations[p];
                        }
                        const padChunk = {
                            segmentIndex: -1,
                            inlineBuf: padBuf,
                            byteLength: padBuf.length,
                            sampleCount: padCount,
                            sampleDescIndex: 1,
                            outMdatRelOffset: totalMdatPayloadBytes
                        };
                        soun.chunks.push(padChunk);
                        copyRuns.push(padChunk);
                        totalMdatPayloadBytes += BigInt(padBuf.length);
                        sounSec = soun.totalDuration / soun.mdhdTimescale;
                    }
                }

                if (sounSec > videSec) {
                    const extraTicks = Math.round((sounSec - videSec) * vide.mdhdTimescale);
                    if (extraTicks > 0 && extraTicks < vide.mdhdTimescale * 2) {
                        vide.durations[vide.durations.length - 1] += extraTicks;
                        vide.totalDuration += extraTicks;
                    }
                }
            }
        }
    }

    if (copyRuns.length === 0) {
        return { processed: false, reason: 'no-samples' };
    }

    const outFtyp = firstSeg.ftypBuf || makeBox('ftyp', Buffer.from('isom\x00\x00\x02\x00isomiso2avc1mp41', 'latin1'));
    const mvhdTimescale = firstSeg.mvhdTimescale;

    let maxMvhdDuration = 0;
    for (const track of canonicalTracks.values()) {
        const trkDurInMvhd = track.mdhdTimescale > 0
            ? Math.round((track.totalDuration * mvhdTimescale) / track.mdhdTimescale)
            : 0;
        track.tkhdDuration = trkDurInMvhd;
        if (trkDurInMvhd > maxMvhdDuration) maxMvhdDuration = trkDurInMvhd;
    }

    function assembleMoov(use64BitOffsets, mdatPayloadStartOffset) {
        const newMoovParts = [];
        newMoovParts.push(patchDurationInBox(firstSeg.mvhdBox.raw, 16, 24, maxMvhdDuration));

        for (const handlerType of sortedHandlers) {
            const track = canonicalTracks.get(handlerType);
            if (!track || track.sizes.length === 0) continue;

            const stblChildren = [
                buildStsdBox(track.stsdEntries),
                buildStts(track.durations)
            ];
            const cttsBox = buildCtts(track.ctos);
            if (cttsBox) stblChildren.push(cttsBox);
            if (track.handlerType === 'vide' && track.hasNonSync && track.syncSamples.length > 0) {
                stblChildren.push(buildStss(track.syncSamples));
            }
            stblChildren.push(buildStsc(track.chunks));
            stblChildren.push(buildStsz(track.sizes));
            const absOffsets = track.chunks.map(ch => mdatPayloadStartOffset + ch.outMdatRelOffset);
            stblChildren.push(buildChunkOffsets(absOffsets, use64BitOffsets));
            const newStbl = makeBox('stbl', ...stblChildren);

            const newMinfParts = [];
            for (const mc of track.minfChildren) {
                newMinfParts.push(mc.type === 'stbl' ? newStbl : mc.raw);
            }
            const newMinf = makeBox('minf', ...newMinfParts);

            const newMdiaParts = [];
            for (const mc of track.mdiaChildren) {
                if (mc.type === 'mdhd') {
                    newMdiaParts.push(patchDurationInBox(mc.raw, 16, 24, track.totalDuration));
                } else if (mc.type === 'minf') {
                    newMdiaParts.push(newMinf);
                } else {
                    newMdiaParts.push(mc.raw);
                }
            }
            const newMdia = makeBox('mdia', ...newMdiaParts);

            const newTrakParts = [];
            for (const tc of track.trakChildren) {
                if (tc.type === 'tkhd') {
                    newTrakParts.push(patchDurationInBox(tc.raw, 20, 28, track.tkhdDuration));
                } else if (tc.type === 'mdia') {
                    newTrakParts.push(newMdia);
                } else if (tc.type !== 'edts') {
                    newTrakParts.push(tc.raw);
                }
            }
            newMoovParts.push(makeBox('trak', ...newTrakParts));
        }

        return makeBox('moov', ...newMoovParts);
    }

    const use64MdatHeader = (totalMdatPayloadBytes + 8n) > 0xffffffffn;
    const mdatHdrSize = BigInt(use64MdatHeader ? 16 : 8);

    let draftMoov = assembleMoov(false, 0n);
    let mdatStart = BigInt(outFtyp.length + draftMoov.length) + mdatHdrSize;
    const use64Offsets = (mdatStart + totalMdatPayloadBytes) > 0xffffffffn;
    if (use64Offsets) {
        draftMoov = assembleMoov(true, 0n);
        mdatStart = BigInt(outFtyp.length + draftMoov.length) + mdatHdrSize;
    }
    const finalMoov = assembleMoov(use64Offsets, mdatStart);

    const tmpPath = `${outputPath}.remux.tmp`;
    const openFds = new Map();
    const outFd = await fs.promises.open(tmpPath, 'w');
    try {
        await outFd.write(outFtyp, 0, outFtyp.length);
        await outFd.write(finalMoov, 0, finalMoov.length);

        if (!use64MdatHeader) {
            const mdatHdr = Buffer.allocUnsafe(8);
            mdatHdr.writeUInt32BE(Number(totalMdatPayloadBytes + 8n), 0);
            mdatHdr.write('mdat', 4, 4, 'ascii');
            await outFd.write(mdatHdr, 0, 8);
        } else {
            const mdatHdr = Buffer.allocUnsafe(16);
            mdatHdr.writeUInt32BE(1, 0);
            mdatHdr.write('mdat', 4, 4, 'ascii');
            mdatHdr.writeBigUInt64BE(totalMdatPayloadBytes + 16n, 8);
            await outFd.write(mdatHdr, 0, 16);
        }

        const ioBuf = Buffer.allocUnsafe(1024 * 1024);
        for (const run of copyRuns) {
            if (run.inlineBuf) {
                await outFd.write(run.inlineBuf, 0, run.inlineBuf.length);
                continue;
            }
            let srcFd = openFds.get(run.srcPath);
            if (!srcFd) {
                srcFd = await fs.promises.open(run.srcPath, 'r');
                openFds.set(run.srcPath, srcFd);
            }
            let remaining = run.byteLength;
            let srcPos = run.srcOffset;
            while (remaining > 0) {
                const chunkLen = Math.min(remaining, ioBuf.length);
                const { bytesRead } = await srcFd.read(ioBuf, 0, chunkLen, srcPos);
                if (bytesRead <= 0) break;
                await outFd.write(ioBuf, 0, bytesRead);
                srcPos += bytesRead;
                remaining -= bytesRead;
            }
        }
    } catch (err) {
        try { await outFd.close(); } catch (_) { }
        for (const fdItem of openFds.values()) {
            try { await fdItem.close(); } catch (_) { }
        }
        try { await fs.promises.unlink(tmpPath); } catch (_) { }
        throw err;
    }

    await outFd.close();
    for (const fdItem of openFds.values()) {
        try { await fdItem.close(); } catch (_) { }
    }

    if (fs.existsSync(outputPath)) {
        await fs.promises.unlink(outputPath);
    }
    await fs.promises.rename(tmpPath, outputPath);

    const durationSec = mvhdTimescale > 0 ? maxMvhdDuration / mvhdTimescale : 0;
    return {
        processed: true,
        format: 'mp4',
        remuxed: true,
        mergedSegments: parsedSegments.length,
        durationSec
    };
}

async function remuxFragmentedMp4(filePath) {
    return mergeAndFinalizeMp4Segments([filePath], filePath);
}

async function finalizeRecordedVideoFile(filePath) {
    if (!filePath || !fs.existsSync(filePath)) {
        return { processed: false, filePath, reason: 'missing' };
    }
    const fd = await fs.promises.open(filePath, 'r');
    let head;
    try {
        head = Buffer.allocUnsafe(16);
        const { bytesRead } = await fd.read(head, 0, 16, 0);
        head = head.subarray(0, bytesRead);
    } finally {
        await fd.close();
    }

    if (head.length >= 8 && head.toString('ascii', 4, 8) === 'ftyp') {
        const res = await remuxFragmentedMp4(filePath);
        return { ...res, filePath };
    }

    if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
        let finalPath = filePath;
        if (path.extname(filePath).toLowerCase() === '.mp4') {
            const webmPath = filePath.slice(0, -4) + '.webm';
            await fs.promises.rename(filePath, webmPath);
            finalPath = webmPath;
        }
        return { processed: true, format: 'webm', remuxed: false, filePath: finalPath };
    }

    return { processed: false, filePath, reason: 'unknown-container' };
}

module.exports = {
    remuxFragmentedMp4,
    mergeAndFinalizeMp4Segments,
    finalizeRecordedVideoFile
};
