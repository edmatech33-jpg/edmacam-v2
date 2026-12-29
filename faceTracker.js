'use strict';

/**
 * Face tracking for the masks: decides where to look for the face, and turns noisy, slightly
 * late detections into the position the mask needs on the frame being drawn.
 *
 * Positions are measured in frame heights (x goes from 0 to the aspect ratio, y from 0 to 1),
 * so the same movement counts the same in both directions.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.FaceTracker = api;
})(typeof self !== 'undefined' ? self : this, () => {
    // How each value is smoothed. Below `restSpeed` a change is detector noise and the mask stays
    // calm; from `moveSpeed` up it is real movement and the mask follows it.
    // Speeds are in face sizes per second, except the angle, in radians per second.
    const POSITION = { speedHz: 2.2, restHz: 0.2, moveHz: 12, restSpeed: 0.14, moveSpeed: 1.0 };
    const SIZE = { speedHz: 0.6, restHz: 0.15, moveHz: 12, restSpeed: 0.15, moveSpeed: 0.9 };
    const ANGLE = { speedHz: 1.2, restHz: 0.2, moveHz: 4, restSpeed: 0.15, moveSpeed: 1.0 };

    const MAX_PREDICT_MS = 90;
    const RESTART_AFTER_MS = 700;
    const MAX_SEARCH_TILT = 1.2;    // radians

    const lowPass = (hz, dtSec) => 1 - Math.exp(-2 * Math.PI * hz * dtSec);
    const smoothstep = (from, to, v) => {
        const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
        return t * t * (3 - 2 * t);
    };
    const movement = (tuning, speed) => smoothstep(tuning.restSpeed, tuning.moveSpeed, speed);

    function createTracker() {
        let raw = null;     // last detection { x, y, size, angle, t }
        let pos = null;     // the same values, smoothed
        let speed = null;   // change per second of each value
        let misses = 0;

        function reset() {
            raw = pos = speed = null;
            misses = 0;
        }

        /** Adds a detection { x, y, size, angle }. `t` is when its frame arrived. */
        function push(face, t) {
            if (![face.x, face.y, face.size, face.angle, t].every(Number.isFinite) || face.size <= 0) return;
            misses = 0;
            if (!pos || t - pos.t > RESTART_AFTER_MS) {
                raw = { ...face, t };
                pos = { ...face, t };
                speed = { x: 0, y: 0, size: 0, angle: 0 };
                return;
            }
            const dt = (t - pos.t) / 1000;
            if (dt <= 0) return;

            const measureSpeed = (key, tuning) => {
                speed[key] += ((face[key] - raw[key]) / dt - speed[key]) * lowPass(tuning.speedHz, dt);
            };
            measureSpeed('x', POSITION);
            measureSpeed('y', POSITION);
            measureSpeed('size', SIZE);
            measureSpeed('angle', ANGLE);

            const follow = (key, tuning, amount) => {
                const hz = tuning.restHz + tuning.moveHz * movement(tuning, amount);
                pos[key] += (face[key] - pos[key]) * lowPass(hz, dt);
            };
            const moving = Math.hypot(speed.x, speed.y) / pos.size;
            const growing = Math.abs(speed.size) / pos.size;
            follow('x', POSITION, moving);
            follow('y', POSITION, moving);
            follow('size', SIZE, growing);
            follow('angle', ANGLE, Math.abs(speed.angle));
            pos.t = t;
            raw = { ...face, t };
        }

        function miss() {
            misses++;
        }

        /** Where the face is on the frame that arrived at `t`, or null if it was never seen. */
        function at(t) {
            if (!pos) return null;
            const ahead = Math.max(0, Math.min(MAX_PREDICT_MS, t - pos.t)) / 1000;
            const moveGain = movement(POSITION, Math.hypot(speed.x, speed.y) / pos.size);
            const turnGain = movement(ANGLE, Math.abs(speed.angle));
            return {
                x: pos.x + speed.x * ahead * moveGain,
                y: pos.y + speed.y * ahead * moveGain,
                size: pos.size,
                angle: pos.angle + speed.angle * ahead * turnGain,
                lastSeen: pos.t
            };
        }

        /**
         * Square { x, y, side, angle } to search on the frame that arrived at `t`. Following the
         * face up close is what makes it precise: in the whole frame it is only a few pixels wide.
         * When it is lost, it alternates between the last place, the whole frame and its parts.
         */
        function searchArea(t, aspect) {
            const face = at(t);
            const known = Boolean(face && t - face.lastSeen < RESTART_AFTER_MS);
            if (known && misses === 0) return aroundFace(face, 2.5);

            const inset = Math.min(aspect, 1) / 2;
            const areas = [
                { x: aspect / 2, y: 0.5, side: Math.max(aspect, 1), angle: 0 },
                { x: aspect / 2, y: 0.5, side: Math.min(aspect, 1), angle: 0 },
                { x: inset, y: inset, side: Math.min(aspect, 1), angle: 0 },
                { x: aspect - inset, y: 1 - inset, side: Math.min(aspect, 1), angle: 0 }
            ];
            if (known) areas.unshift(aroundFace(face, 3.5));
            return areas[Math.max(0, misses - (known ? 1 : 0)) % areas.length];
        }

        function aroundFace(face, scale) {
            return {
                x: face.x,
                y: face.y,
                side: face.size * scale,
                angle: Math.max(-MAX_SEARCH_TILT, Math.min(MAX_SEARCH_TILT, face.angle))
            };
        }

        return { push, miss, at, searchArea, reset };
    }

    /** Converts a detection inside a search area to frame coordinates. */
    function fromSearchArea(area, detection) {
        const box = detection?.boundingBox;
        if (!box || !(box.height > 0)) return null;
        const cos = Math.cos(area.angle);
        const sin = Math.sin(area.angle);
        const centerX = Number.isFinite(box.xCenter) ? box.xCenter : box.xMin + box.width / 2;
        const centerY = Number.isFinite(box.yCenter) ? box.yCenter : box.yMin + box.height / 2;
        const dx = (centerX - 0.5) * area.side;
        const dy = (centerY - 0.5) * area.side;
        const [rightEye, leftEye] = detection.landmarks || [];
        const tilt = rightEye && leftEye ? Math.atan2(leftEye.y - rightEye.y, leftEye.x - rightEye.x) : 0;
        return {
            x: area.x + dx * cos - dy * sin,
            y: area.y + dx * sin + dy * cos,
            size: box.height * area.side,
            angle: area.angle + tilt
        };
    }

    return { createTracker, fromSearchArea };
});
