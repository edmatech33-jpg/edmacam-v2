'use strict';

/**
 * Decodes the phone's H.264 stream (Annex B) with WebCodecs, using the GPU when available.
 * Exposes window.PhoneH264 = { isSupported, createPlayer, rewriteSps }.
 */
(() => {
    const NAL_SPS = 7;
    // After a Wi-Fi hiccup many frames arrive at once and decode in an instant, so a long queue is
    // only a problem when it lasts: that means this PC can't keep up.
    const MAX_DECODE_QUEUE = 4;
    const MAX_BACKLOG_MS = 250;
    const KEYFRAME_REQUEST_GAP_MS = 500;
    const MAX_ERRORS = 3;
    const ERROR_WINDOW_MS = 10000;

    // ---- SPS bit reader / writer -------------------------------------------------------

    class BitReader {
        constructor(bytes) { this.bytes = bytes; this.pos = 0; }
        bit() {
            const byte = this.bytes[this.pos >> 3];
            if (byte === undefined) throw new Error('SPS truncado');
            const value = (byte >> (7 - (this.pos & 7))) & 1;
            this.pos++;
            return value;
        }
        bits(n) { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + this.bit(); return v; }
        ue() {
            let zeros = 0;
            while (this.bit() === 0) { if (++zeros > 31) throw new Error('SPS no válido'); }
            return (2 ** zeros) - 1 + this.bits(zeros);
        }
        se() { const k = this.ue(); return k & 1 ? (k + 1) / 2 : -k / 2; }
    }

    class BitWriter {
        constructor() { this.list = []; }
        bit(b) { this.list.push(b & 1); }
        ue(v) {
            const binary = (v + 1).toString(2);
            for (let i = 1; i < binary.length; i++) this.bit(0);
            for (const c of binary) this.bit(c === '1' ? 1 : 0);
        }
        toBytes() {
            this.bit(1); // rbsp_stop_one_bit
            while (this.list.length % 8) this.bit(0);
            const out = new Uint8Array(this.list.length / 8);
            this.list.forEach((b, i) => { out[i >> 3] |= b << (7 - (i & 7)); });
            return out;
        }
    }

    function unescapeRbsp(nal) {
        const out = [];
        for (let i = 0, zeros = 0; i < nal.length; i++) {
            if (zeros >= 2 && nal[i] === 3) { zeros = 0; continue; }
            out.push(nal[i]);
            zeros = nal[i] === 0 ? zeros + 1 : 0;
        }
        return Uint8Array.from(out);
    }

    function escapeRbsp(rbsp) {
        const out = [];
        let zeros = 0;
        for (const b of rbsp) {
            if (zeros >= 2 && b <= 3) { out.push(3); zeros = 0; }
            out.push(b);
            zeros = b === 0 ? zeros + 1 : 0;
        }
        return Uint8Array.from(out);
    }

    function skipScalingList(r, size) {
        let last = 8, next = 8;
        for (let i = 0; i < size; i++) {
            if (next !== 0) next = (last + r.se() + 256) % 256;
            last = next === 0 ? last : next;
        }
    }

    function skipHrd(r) {
        const count = r.ue() + 1;
        r.bits(8);
        for (let i = 0; i < count; i++) { r.ue(); r.ue(); r.bit(); }
        r.bits(20);
    }

    /**
     * Declares "no frame reordering" in the SPS. Phones usually omit it, and the decoder then
     * holds back several frames in case B-frames appear, which adds 100 ms or more of delay.
     * Takes and returns the NAL without start code.
     */
    function rewriteSps(nal) {
        const rbsp = unescapeRbsp(nal.subarray(1));
        const r = new BitReader(rbsp);
        const profile = r.bits(8);
        r.bits(16);
        r.ue();
        if ([100, 110, 122, 244, 44, 83, 86, 118, 128].includes(profile)) {
            const chroma = r.ue();
            if (chroma === 3) r.bit();
            r.ue(); r.ue(); r.bit();
            if (r.bit()) {
                for (let i = 0; i < (chroma === 3 ? 12 : 8); i++) {
                    if (r.bit()) skipScalingList(r, i < 6 ? 16 : 64);
                }
            }
        }
        r.ue();
        const pocType = r.ue();
        if (pocType === 0) {
            r.ue();
        } else if (pocType === 1) {
            r.bit(); r.se(); r.se();
            const cycle = r.ue();
            for (let i = 0; i < cycle; i++) r.se();
        }
        const maxRefFrames = r.ue();
        r.bit(); r.ue(); r.ue();
        if (!r.bit()) r.bit();
        r.bit();
        if (r.bit()) { r.ue(); r.ue(); r.ue(); r.ue(); }

        const vuiFlagPos = r.pos;
        const hasVui = r.bit();
        let restrictionPos = -1;
        if (hasVui) {
            if (r.bit()) { if (r.bits(8) === 255) r.bits(32); }
            if (r.bit()) r.bit();
            if (r.bit()) { r.bits(4); if (r.bit()) r.bits(24); }
            if (r.bit()) { r.ue(); r.ue(); }
            if (r.bit()) r.bits(65);
            const nalHrd = r.bit();
            if (nalHrd) skipHrd(r);
            const vclHrd = r.bit();
            if (vclHrd) skipHrd(r);
            if (nalHrd || vclHrd) r.bit();
            r.bit();
            restrictionPos = r.pos;
        }

        const w = new BitWriter();
        const copy = new BitReader(rbsp);
        const keep = hasVui ? restrictionPos : vuiFlagPos;
        for (let i = 0; i < keep; i++) w.bit(copy.bit());
        if (!hasVui) {
            w.bit(1);                              // vui_parameters_present_flag
            for (let i = 0; i < 8; i++) w.bit(0);  // every optional VUI block absent, pic_struct = 0
        }
        w.bit(1);          // bitstream_restriction_flag
        w.bit(1);          // motion_vectors_over_pic_boundaries_flag
        w.ue(2);           // max_bytes_per_pic_denom
        w.ue(1);           // max_bits_per_mb_denom
        w.ue(16); w.ue(16); // log2_max_mv_length_*
        w.ue(0);           // max_num_reorder_frames
        w.ue(maxRefFrames); // max_dec_frame_buffering

        const body = escapeRbsp(w.toBytes());
        const out = new Uint8Array(body.length + 1);
        out[0] = nal[0];
        out.set(body, 1);
        return out;
    }

    /** Finds the SPS in a key frame; returns { start, end } without start code, or null. */
    function findSps(data) {
        let start = -1;
        for (let i = 0; i + 3 < data.length; i++) {
            if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 1) continue;
            if (start >= 0) return { start, end: data[i - 1] === 0 ? i - 1 : i };
            const type = data[i + 3] & 0x1f;
            if (type === NAL_SPS) start = i + 3;
            else if (type === 5 || type === 1) return null;
            i += 2;
        }
        return start >= 0 ? { start, end: data.length } : null;
    }

    function prepareKeyFrame(data) {
        const range = findSps(data);
        if (!range) return null;
        const sps = data.subarray(range.start, range.end);
        const codec = 'avc1.' + [sps[1], sps[2], sps[3]].map((b) => b.toString(16).padStart(2, '0')).join('');
        let fixed;
        try { fixed = rewriteSps(sps); } catch (_) { return { codec, data }; }
        const out = new Uint8Array(data.length - sps.length + fixed.length);
        out.set(data.subarray(0, range.start), 0);
        out.set(fixed, range.start);
        out.set(data.subarray(range.end), range.start + fixed.length);
        return { codec, data: out };
    }

    // ---- Player ------------------------------------------------------------------------

    /**
     * onFrame(videoFrame, meta): draw synchronously, the frame is closed right after. When drawing
     * is slower than the stream, only the newest decoded frame is delivered.
     * onKeyFrameNeeded(): ask the phone for a key frame.
     * onFatal(error): decoding keeps failing; switch to JPEG.
     */
    function createPlayer({ onFrame, onKeyFrameNeeded, onFatal }) {
        let decoder = null;
        let configKey = '';
        let waitingForKey = true;
        let backlogSince = null;
        let nextTimestamp = 0;
        let lastKeyRequest = -Infinity;
        let errorTimes = [];
        const metaByTimestamp = new Map();
        let newest = null; // { frame, meta } decoded but not drawn yet
        const drawChannel = new MessageChannel(); // unlike timers and rAF, never throttled
        drawChannel.port1.onmessage = () => {
            const ready = newest;
            newest = null;
            if (!ready) return;
            try { onFrame(ready.frame, ready.meta); } finally { ready.frame.close(); }
        };

        function queueDraw(frame, meta) {
            if (newest) newest.frame.close();
            else drawChannel.port2.postMessage(0);
            newest = { frame, meta };
        }

        function requestKey() {
            const now = performance.now();
            if (now - lastKeyRequest < KEYFRAME_REQUEST_GAP_MS) return;
            lastKeyRequest = now;
            onKeyFrameNeeded();
        }

        function closeDecoder() {
            if (decoder && decoder.state !== 'closed') {
                try { decoder.close(); } catch (_) {}
            }
            decoder = null;
            configKey = '';
            waitingForKey = true;
            metaByTimestamp.clear();
            if (newest) newest.frame.close();
            newest = null;
        }

        function handleError(err) {
            closeDecoder();
            const now = performance.now();
            errorTimes = errorTimes.filter((t) => now - t < ERROR_WINDOW_MS);
            errorTimes.push(now);
            if (errorTimes.length >= MAX_ERRORS) {
                errorTimes = [];
                onFatal(err);
            } else {
                requestKey();
            }
        }

        function isFallingBehind() {
            if (!decoder || decoder.decodeQueueSize <= MAX_DECODE_QUEUE) {
                backlogSince = null;
                return false;
            }
            backlogSince ??= performance.now();
            return performance.now() - backlogSince > MAX_BACKLOG_MS;
        }

        function openDecoder(codec) {
            const own = new VideoDecoder({
                output: (frame) => {
                    const meta = metaByTimestamp.get(frame.timestamp);
                    for (const ts of metaByTimestamp.keys()) {
                        if (ts > frame.timestamp) break;
                        metaByTimestamp.delete(ts);
                    }
                    if (decoder === own && meta) queueDraw(frame, meta);
                    else frame.close();
                },
                error: (err) => { if (decoder === own) handleError(err); }
            });
            own.configure({ codec, optimizeForLatency: true });
            decoder = own;
        }

        return {
            push(packet) {
                try {
                    let data = packet.data;
                    if (packet.key) {
                        const prepared = prepareKeyFrame(data);
                        if (!prepared) return;
                        data = prepared.data;
                        const key = `${prepared.codec}|${packet.width}x${packet.height}`;
                        if (!decoder || key !== configKey) {
                            closeDecoder();
                            openDecoder(prepared.codec);
                            configKey = key;
                        }
                        waitingForKey = false;
                    } else {
                        if (isFallingBehind()) waitingForKey = true;
                        if (waitingForKey) { requestKey(); return; }
                    }
                    const nowUs = Math.round(performance.now() * 1000);
                    const timestamp = Math.max(nextTimestamp, nowUs);
                    nextTimestamp = timestamp + 1;
                    metaByTimestamp.set(timestamp, packet);
                    decoder.decode(new EncodedVideoChunk({ type: packet.key ? 'key' : 'delta', timestamp, data }));
                } catch (err) {
                    handleError(err);
                }
            },
            reset() {
                closeDecoder();
                errorTimes = [];
            }
        };
    }

    async function isSupported() {
        if (typeof VideoDecoder === 'undefined') return false;
        try {
            const res = await VideoDecoder.isConfigSupported({ codec: 'avc1.640028', optimizeForLatency: true });
            return Boolean(res.supported);
        } catch (_) {
            return false;
        }
    }

    window.PhoneH264 = { isSupported, createPlayer, rewriteSps };
})();
