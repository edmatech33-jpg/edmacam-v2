'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Pure Node.js low-memory media finalizer for EdmaCam Pro.
 * Converts Chromium MediaRecorder fragmented MP4 (fMP4 with duration=0, moov+moof/mdat)
 * into a standard progressive faststart MP4 (ftyp + moov[stts,stss,stsc,stsz,stco/co64] + mdat)
 * so Windows 11 Media Player / Películas y TV can read exact total duration and seek freely.
 * Also supports patching missing Duration metadata in WebM (EBML) fallback recordings.
 */

const CONTAINER_BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex', 'moof', 'traf']);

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
    // FullBox: version+flags (4), creation(4/8), mod(4/8), track_ID(4)
    return tkhdRaw.readUInt32BE(hdrSize + (version === 0 ? 12 : 20));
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
    body.writeUInt32BE(0, 0); // variable sample sizes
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

/**
 * Inspects fMP4 top-level structure cleanly and remuxes into a progressive MP4.
 * Returns { processed: true, format: 'mp4', remuxed: true/false, durationSec }
 */
async function remuxFragmentedMp4(filePath) {
    const fd = await fs.promises.open(filePath, 'r');
    let tmpPath = null;
    try {
        const stat = await fd.stat();
        const fileSize = stat.size;
        if (fileSize < 16) return { processed: false, reason: 'too-small' };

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
            // Check if already progressive MP4 with non-zero mvhd duration
            if (moovBuf) {
                const moovChildren = parseChildBoxes(moovBuf, moovBuf.readUInt32BE(0) === 1 ? 16 : 8);
                const mvhd = moovChildren.find(c => c.type === 'mvhd');
                if (mvhd) {
                    const { timescale, duration } = readTimescaleAndDuration(mvhd.raw, 12, 16, 20, 24);
                    return {
                        processed: false,
                        alreadyProgressive: moofs.length === 0,
                        durationSec: timescale > 0 ? duration / timescale : 0
                    };
                }
            }
            return { processed: false, reason: 'not-fmp4' };
        }

        const moovHdrSize = moovBuf.readUInt32BE(0) === 1 ? 16 : 8;
        const moovChildren = parseChildBoxes(moovBuf, moovHdrSize);
        const mvhdBox = moovChildren.find(c => c.type === 'mvhd');
        if (!mvhdBox) return { processed: false, reason: 'no-mvhd' };
        const { timescale: mvhdTimescale } = readTimescaleAndDuration(mvhdBox.raw, 12, 16, 20, 24);

        // Parse trex defaults from mvex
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

        // Prepare per-track collectors
        const trackStates = new Map();
        const trakBoxes = moovChildren.filter(c => c.type === 'trak');
        for (const trak of trakBoxes) {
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
            const handlerType = hdlr.body.length >= 12 ? hdlr.body.toString('ascii', 8, 12) : '';
            const minfChildren = parseChildBoxes(minf.body);
            const stbl = minfChildren.find(c => c.type === 'stbl');
            if (!stbl) continue;
            const stblChildren = parseChildBoxes(stbl.body);
            const stsd = stblChildren.find(c => c.type === 'stsd');
            if (!stsd) continue;

            trackStates.set(trackId, {
                trackId,
                handlerType,
                mdhdTimescale,
                trakChildren,
                mdiaChildren,
                minfChildren,
                tkhd,
                mdhd,
                stsd,
                durations: [],
                sizes: [],
                ctos: [],
                syncSamples: [],
                hasNonSync: false,
                chunks: [], // { trackId, srcOffset, byteLength, sampleCount, sampleDescIndex, outMdatRelOffset }
                totalDuration: 0,
                lastFragmentIdx: -1
            });
        }

        // Collect all chunks & samples from moofs in exact fragment order
        const copyRuns = []; // interleaved output runs
        let totalMdatPayloadBytes = 0n;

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
                const state = trackStates.get(trackId);
                if (!state) continue;

                const trex = trexMap.get(trackId) || {
                    defaultSampleDescIndex: 1,
                    defaultSampleDuration: 0,
                    defaultSampleSize: 0,
                    defaultSampleFlags: 0
                };

                let off = 8;
                let baseDataOffset = null;
                if (tfhdFlags & 0x000001) {
                    baseDataOffset = Number(tfhd.body.readBigUInt64BE(off));
                    off += 8;
                } else if (tfhdFlags & 0x020000) {
                    baseDataOffset = moof.pos;
                } else {
                    baseDataOffset = moof.pos;
                }

                const sampleDescIndex = (tfhdFlags & 0x000002) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleDescIndex;
                if (tfhdFlags & 0x000002) off += 4;
                const defDuration = (tfhdFlags & 0x000008) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleDuration;
                if (tfhdFlags & 0x000008) off += 4;
                const defSize = (tfhdFlags & 0x000010) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleSize;
                if (tfhdFlags & 0x000010) off += 4;
                const defFlags = (tfhdFlags & 0x000020) ? tfhd.body.readUInt32BE(off) : trex.defaultSampleFlags;
                if (tfhdFlags & 0x000020) off += 4;

                // Read tfdt to reconcile tiny cumulative timestamp rounding drift between fragments
                const tfdt = trafChildren.find(c => c.type === 'tfdt');
                if (tfdt && tfdt.body.length >= 8) {
                    const tfdtVer = tfdt.body[0];
                    const baseMediaDecodeTime = tfdtVer === 0
                        ? tfdt.body.readUInt32BE(4)
                        : Number(tfdt.body.readBigUInt64BE(4));
                    if (state.durations.length > 0 && baseMediaDecodeTime > state.totalDuration) {
                        const drift = baseMediaDecodeTime - state.totalDuration;
                        state.durations[state.durations.length - 1] += drift;
                        state.totalDuration += drift;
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

                    for (let i = 0; i < sampleCount; i++) {
                        let sDur = defDuration;
                        let sSize = defSize;
                        let sFlags = (i === 0 && hasFirstFlags) ? firstSampleFlags : defFlags;
                        let sCto = 0;

                        if (trunFlags & 0x000100) {
                            sDur = trun.body.readUInt32BE(toff);
                            toff += 4;
                        }
                        if (trunFlags & 0x000200) {
                            sSize = trun.body.readUInt32BE(toff);
                            toff += 4;
                        }
                        if (trunFlags & 0x000400) {
                            sFlags = trun.body.readUInt32BE(toff);
                            toff += 4;
                        }
                        if (trunFlags & 0x000800) {
                            sCto = trunVer === 0 ? trun.body.readUInt32BE(toff) : trun.body.readInt32BE(toff);
                            toff += 4;
                        }

                        const sampleIndex1Based = state.sizes.length + 1;
                        state.durations.push(sDur);
                        state.sizes.push(sSize);
                        state.ctos.push(sCto);
                        state.totalDuration += sDur;

                        const isNonSync = (sFlags & 0x00010000) !== 0;
                        if (isNonSync) {
                            state.hasNonSync = true;
                        } else if (state.handlerType === 'vide') {
                            state.syncSamples.push(sampleIndex1Based);
                        }

                        chunkBytes += sSize;
                        runningOffset += sSize;
                    }

                    if (chunkBytes > 0) {
                        const chunkObj = {
                            trackId,
                            srcOffset: chunkSrcStart,
                            byteLength: chunkBytes,
                            sampleCount,
                            sampleDescIndex: sampleDescIndex || 1,
                            outMdatRelOffset: totalMdatPayloadBytes
                        };
                        state.chunks.push(chunkObj);
                        copyRuns.push(chunkObj);
                        totalMdatPayloadBytes += BigInt(chunkBytes);
                    }
                }
            }
        }

        if (copyRuns.length === 0) {
            return { processed: false, reason: 'no-samples' };
        }

        // Determine clean progressive ftyp
        let outFtyp = ftypBuf;
        if (!outFtyp) {
            outFtyp = makeBox('ftyp', Buffer.from('isom\x00\x00\x02\x00isomiso2avc1mp41', 'latin1'));
        }

        // Compute mvhd duration as max(track durations converted to mvhd timescale)
        let maxMvhdDuration = 0;
        for (const state of trackStates.values()) {
            const trkDurInMvhd = state.mdhdTimescale > 0
                ? Math.round((state.totalDuration * mvhdTimescale) / state.mdhdTimescale)
                : 0;
            state.tkhdDuration = trkDurInMvhd;
            if (trkDurInMvhd > maxMvhdDuration) maxMvhdDuration = trkDurInMvhd;
        }

        // Helper to assemble progressive moov once we know stco vs co64 and mdat payload base offset
        function assembleMoov(use64BitOffsets, mdatPayloadStartOffset) {
            const newMoovParts = [];
            newMoovParts.push(patchDurationInBox(mvhdBox.raw, 16, 24, maxMvhdDuration));

            for (const c of moovChildren) {
                if (c.type === 'mvhd' || c.type === 'mvex') continue;
                if (c.type !== 'trak') {
                    newMoovParts.push(c.raw);
                    continue;
                }
                const trakChildren = parseChildBoxes(c.body);
                const tkhd = trakChildren.find(x => x.type === 'tkhd');
                const tid = tkhd ? readTrackId(tkhd.raw) : null;
                const state = tid != null ? trackStates.get(tid) : null;
                if (!state) {
                    newMoovParts.push(c.raw);
                    continue;
                }

                // Rebuild stbl
                const stblChildren = [
                    state.stsd.raw,
                    buildStts(state.durations)
                ];
                const cttsBox = buildCtts(state.ctos);
                if (cttsBox) stblChildren.push(cttsBox);
                if (state.handlerType === 'vide' && state.hasNonSync && state.syncSamples.length > 0) {
                    stblChildren.push(buildStss(state.syncSamples));
                }
                stblChildren.push(buildStsc(state.chunks));
                stblChildren.push(buildStsz(state.sizes));
                const absOffsets = state.chunks.map(ch => mdatPayloadStartOffset + ch.outMdatRelOffset);
                stblChildren.push(buildChunkOffsets(absOffsets, use64BitOffsets));
                const newStbl = makeBox('stbl', ...stblChildren);

                // Rebuild minf
                const newMinfParts = [];
                for (const mc of state.minfChildren) {
                    newMinfParts.push(mc.type === 'stbl' ? newStbl : mc.raw);
                }
                const newMinf = makeBox('minf', ...newMinfParts);

                // Rebuild mdia
                const newMdiaParts = [];
                for (const mc of state.mdiaChildren) {
                    if (mc.type === 'mdhd') {
                        newMdiaParts.push(patchDurationInBox(mc.raw, 16, 24, state.totalDuration));
                    } else if (mc.type === 'minf') {
                        newMdiaParts.push(newMinf);
                    } else {
                        newMdiaParts.push(mc.raw);
                    }
                }
                const newMdia = makeBox('mdia', ...newMdiaParts);

                // Rebuild trak (drop stale fragment edts if present, keep others)
                const newTrakParts = [];
                for (const tc of state.trakChildren) {
                    if (tc.type === 'tkhd') {
                        newTrakParts.push(patchDurationInBox(tc.raw, 20, 28, state.tkhdDuration));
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

        // First pass: measure exact moov size with 32-bit offsets, switch to 64-bit if final offsets > 4GB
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

        // Write temp progressive MP4 in same directory then atomically replace
        tmpPath = `${filePath}.remux.tmp`;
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
                let remaining = run.byteLength;
                let srcPos = run.srcOffset;
                while (remaining > 0) {
                    const chunkLen = Math.min(remaining, ioBuf.length);
                    const { bytesRead } = await fd.read(ioBuf, 0, chunkLen, srcPos);
                    if (bytesRead <= 0) break;
                    await outFd.write(ioBuf, 0, bytesRead);
                    srcPos += bytesRead;
                    remaining -= bytesRead;
                }
            }
        } finally {
            await outFd.close();
        }

        await fd.close();

        // Replace original file cleanly
        await fs.promises.unlink(filePath);
        await fs.promises.rename(tmpPath, filePath);
        tmpPath = null;

        const durationSec = mvhdTimescale > 0 ? maxMvhdDuration / mvhdTimescale : 0;
        return { processed: true, format: 'mp4', remuxed: true, durationSec };
    } catch (err) {
        try { await fd.close(); } catch (_) { }
        if (tmpPath) {
            try { await fs.promises.unlink(tmpPath); } catch (_) { }
        }
        throw err;
    }
}

/**
 * Checks recorded video file header (MP4 ftyp vs EBML WebM) and applies container finalization:
 * - If fMP4: converts in-place to progressive faststart MP4 with stts/stss/stco & duration.
 * - If EBML/WebM saved with .mp4 extension by fallback: ensures matching .webm extension if requested.
 */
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

    // EBML / WebM signature: 1A 45 DF A3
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
    finalizeRecordedVideoFile
};
