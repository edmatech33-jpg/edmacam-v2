(function (global) {
    'use strict';

    /**
     * Evaluates an ordered list of points evenly spaced around the closed perimeter
     * of a circle or rounded rectangle, returning { px, py, nx, ny, t }.
     */
    function samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count) {
        const points = new Array(count);
        if (isCircle) {
            const cx = rx + rw * 0.5;
            const cy = ry + rh * 0.5;
            const rad = Math.min(rw, rh) * 0.5;
            for (let i = 0; i < count; i++) {
                const t = i / count;
                const ang = t * Math.PI * 2 - Math.PI * 0.5;
                const nx = Math.cos(ang);
                const ny = Math.sin(ang);
                points[i] = {
                    px: cx + nx * rad,
                    py: cy + ny * rad,
                    nx,
                    ny,
                    t
                };
            }
            return points;
        }

        const cr = Math.max(0, Math.min(cornerRadius, rw * 0.5, rh * 0.5));
        const sw = Math.max(0, rw - cr * 2);
        const sh = Math.max(0, rh - cr * 2);
        const arcLen = Math.PI * 0.5 * cr;
        const total = Math.max(1, 2 * sw + 2 * sh + 4 * arcLen);

        const s1 = sw;
        const s2 = s1 + arcLen;
        const s3 = s2 + sh;
        const s4 = s3 + arcLen;
        const s5 = s4 + sw;
        const s6 = s5 + arcLen;
        const s7 = s6 + sh;

        for (let i = 0; i < count; i++) {
            const t = i / count;
            const d = t * total;
            let px, py, nx, ny;

            if (d < s1) {
                px = rx + cr + d;
                py = ry;
                nx = 0;
                ny = -1;
            } else if (d < s2) {
                const ang = -Math.PI * 0.5 + ((d - s1) / Math.max(0.001, arcLen)) * (Math.PI * 0.5);
                nx = Math.cos(ang);
                ny = Math.sin(ang);
                px = rx + rw - cr + nx * cr;
                py = ry + cr + ny * cr;
            } else if (d < s3) {
                px = rx + rw;
                py = ry + cr + (d - s2);
                nx = 1;
                ny = 0;
            } else if (d < s4) {
                const ang = ((d - s3) / Math.max(0.001, arcLen)) * (Math.PI * 0.5);
                nx = Math.cos(ang);
                ny = Math.sin(ang);
                px = rx + rw - cr + nx * cr;
                py = ry + rh - cr + ny * cr;
            } else if (d < s5) {
                px = rx + rw - cr - (d - s4);
                py = ry + rh;
                nx = 0;
                ny = 1;
            } else if (d < s6) {
                const ang = Math.PI * 0.5 + ((d - s5) / Math.max(0.001, arcLen)) * (Math.PI * 0.5);
                nx = Math.cos(ang);
                ny = Math.sin(ang);
                px = rx + cr + nx * cr;
                py = ry + rh - cr + ny * cr;
            } else if (d < s7) {
                px = rx;
                py = ry + rh - cr - (d - s6);
                nx = -1;
                ny = 0;
            } else {
                const ang = Math.PI + ((d - s7) / Math.max(0.001, arcLen)) * (Math.PI * 0.5);
                nx = Math.cos(ang);
                ny = Math.sin(ang);
                px = rx + cr + nx * cr;
                py = ry + cr + ny * cr;
            }

            points[i] = { px, py, nx, ny, t };
        }
        return points;
    }

    function getColorForPoint(t, borderMode, borderColor, phaseRad) {
        const phaseDeg = ((phaseRad || 0) * 180) / Math.PI;
        if (borderMode === 'argb') {
            const hue = (t * 360 + phaseDeg) % 360;
            return `hsl(${hue < 0 ? hue + 360 : hue}, 100%, 60%)`;
        }
        if (borderMode === 'cyber') {
            const angle = (t * Math.PI * 2 + (phaseRad || 0));
            const s = 0.5 + 0.5 * Math.sin(angle);
            if (s < 0.35) return '#00f5ff';
            if (s < 0.68) return '#7c3aed';
            return '#ff00aa';
        }
        return borderColor || '#6366f1';
    }

    function sampleSpectrumValue(bins, t, phaseRad, style) {
        const arr = Array.isArray(bins) && bins.length > 0 ? bins : null;
        const rot = ((phaseRad || 0) / (Math.PI * 2)) * 0.35;
        const wrapped = ((t + rot) % 1 + 1) % 1;
        // Symmetric mirror around perimeter so start & end join seamlessly
        const sym = 1 - Math.abs(wrapped * 2 - 1);
        if (!arr) return 0;

        if (style === 'wave-rays' || style === 'dot-ring') {
            // Smooth continuous organic wave using multi-lobe harmonic blend + FFT envelope
            const idxF = sym * (arr.length - 1);
            const i0 = Math.floor(idxF);
            const i1 = Math.min(arr.length - 1, i0 + 1);
            const frac = idxF - i0;
            const fftVal = arr[i0] * (1 - frac) + arr[i1] * frac;
            const waveMod = 0.72 + 0.28 * Math.sin(wrapped * Math.PI * 10 + (phaseRad || 0) * 1.8);
            return Math.max(0, Math.min(1, fftVal * waveMod));
        }

        const idx = Math.min(arr.length - 1, Math.floor(sym * arr.length));
        return Math.max(0, Math.min(1, Number(arr[idx]) || 0));
    }

    /**
     * Renders any of the 6 audio reactive visualizer styles cleanly around a miniature frame.
     * Supports 'wave-rays', 'eq-blocks', 'dot-rays', 'dash-bars', 'dot-ring', 'pixel-matrix'.
     */
    function render(ctx, opts) {
        if (!ctx || !opts) return;
        const style = opts.style || 'border';
        if (style === 'border' || !style) return;

        const rx = Number(opts.rx) || 0;
        const ry = Number(opts.ry) || 0;
        const rw = Math.max(40, Number(opts.rw) || 120);
        const rh = Math.max(40, Number(opts.rh) || 120);
        const isCircle = opts.shape === 'circle';
        const cornerRadius = opts.shape === 'rounded' ? 24 : 12;
        const borderMode = opts.borderMode || 'solid';
        const borderColor = opts.borderColor || '#6366f1';
        const borderWidth = Math.max(2, Number(opts.borderWidth) || 4);
        const phaseRad = Number(opts.phaseRad) || 0;
        const level = Math.max(0, Math.min(1, Number(opts.level) || 0));
        const bins = opts.bins || null;

        // Scale reach proportionally to miniature size while staying bounded within margin
        const minDim = Math.min(rw, rh);
        const maxReach = Math.max(14, Math.min(opts.maxReach || 32, minDim * 0.16));
        const startOffset = (borderMode === 'none' ? 2 : Math.max(3, borderWidth * 0.65));
        const idleAlpha = level > 0.02 ? 1 : 0.42;

        ctx.save();
        ctx.globalAlpha = idleAlpha;
        ctx.lineCap = 'round';

        if (style === 'wave-rays') {
            const count = Math.max(56, Math.min(110, Math.round((rw + rh) * 0.14)));
            const pts = samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count);
            ctx.lineWidth = Math.max(1.5, Math.min(2.6, minDim * 0.011));
            for (let i = 0; i < pts.length; i++) {
                const p = pts[i];
                const amp = sampleSpectrumValue(bins, p.t, phaseRad, style);
                const len = Math.max(3, maxReach * (0.12 + amp * 0.92));
                ctx.strokeStyle = getColorForPoint(p.t, borderMode, borderColor, phaseRad);
                ctx.beginPath();
                ctx.moveTo(p.px + p.nx * startOffset, p.py + p.ny * startOffset);
                ctx.lineTo(p.px + p.nx * (startOffset + len), p.py + p.ny * (startOffset + len));
                ctx.stroke();
            }
        } else if (style === 'eq-blocks') {
            const count = Math.max(24, Math.min(44, Math.round((rw + rh) * 0.06)));
            const pts = samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count);
            const approxStep = (2 * (rw + rh)) / count;
            const barW = Math.max(4, Math.min(12, approxStep * 0.68));
            const blockH = Math.max(2.5, Math.min(4.2, maxReach / 6));
            const blockGap = Math.max(1.5, blockH * 0.48);
            const maxSteps = Math.max(3, Math.floor(maxReach / (blockH + blockGap)));

            for (let i = 0; i < pts.length; i++) {
                const p = pts[i];
                const amp = sampleSpectrumValue(bins, p.t, phaseRad, style);
                const activeSteps = Math.max(1, Math.round((0.12 + amp * 0.95) * maxSteps));
                ctx.fillStyle = getColorForPoint(p.t, borderMode, borderColor, phaseRad);
                const ang = Math.atan2(p.ny, p.nx);

                ctx.save();
                ctx.translate(p.px, p.py);
                ctx.rotate(ang);
                for (let s = 0; s < activeSteps; s++) {
                    const dist = startOffset + s * (blockH + blockGap);
                    ctx.fillRect(dist, -barW * 0.5, blockH, barW);
                }
                ctx.restore();
            }
        } else if (style === 'dot-rays') {
            const count = Math.max(40, Math.min(76, Math.round((rw + rh) * 0.1)));
            const pts = samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count);
            const dotGap = Math.max(3.2, maxReach / 7);
            const maxDots = Math.max(3, Math.floor(maxReach / dotGap));
            const baseDotR = Math.max(1.1, Math.min(2.0, minDim * 0.008));

            for (let i = 0; i < pts.length; i++) {
                const p = pts[i];
                const amp = sampleSpectrumValue(bins, p.t, phaseRad, style);
                const dotsCount = Math.max(1, Math.round((0.14 + amp * 0.94) * maxDots));
                ctx.fillStyle = getColorForPoint(p.t, borderMode, borderColor, phaseRad);
                for (let d = 0; d < dotsCount; d++) {
                    const dist = startOffset + 1.5 + d * dotGap;
                    const taper = 1 - (d / (maxDots + 1)) * 0.45;
                    ctx.beginPath();
                    ctx.arc(p.px + p.nx * dist, p.py + p.ny * dist, baseDotR * taper, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        } else if (style === 'dash-bars') {
            const count = Math.max(28, Math.min(54, Math.round((rw + rh) * 0.075)));
            const pts = samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count);
            const dashLen = Math.max(2.4, maxReach * 0.13);
            const dashGap = Math.max(1.8, dashLen * 0.72);
            const maxDashes = Math.max(3, Math.floor(maxReach / (dashLen + dashGap)));
            ctx.lineWidth = Math.max(2.0, Math.min(3.5, minDim * 0.015));

            for (let i = 0; i < pts.length; i++) {
                const p = pts[i];
                const amp = sampleSpectrumValue(bins, p.t, phaseRad, style);
                const dashes = Math.max(1, Math.round((0.14 + amp * 0.96) * maxDashes));
                ctx.strokeStyle = getColorForPoint(p.t, borderMode, borderColor, phaseRad);
                for (let d = 0; d < dashes; d++) {
                    const d0 = startOffset + d * (dashLen + dashGap);
                    const d1 = d0 + dashLen;
                    ctx.beginPath();
                    ctx.moveTo(p.px + p.nx * d0, p.py + p.ny * d0);
                    ctx.lineTo(p.px + p.nx * d1, p.py + p.ny * d1);
                    ctx.stroke();
                }
            }
        } else if (style === 'dot-ring') {
            const count = Math.max(60, Math.min(104, Math.round((rw + rh) * 0.14)));
            const pts = samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count);
            const dotR = Math.max(1.0, Math.min(1.8, minDim * 0.0075));
            const ringStep = Math.max(2.8, dotR * 2.5);
            const maxRings = Math.max(3, Math.floor((maxReach * 0.85) / ringStep));

            for (let i = 0; i < pts.length; i++) {
                const p = pts[i];
                const amp = sampleSpectrumValue(bins, p.t, phaseRad, style);
                const rings = Math.max(1, Math.round((0.15 + amp * 0.9) * maxRings));
                ctx.fillStyle = getColorForPoint(p.t, borderMode, borderColor, phaseRad);
                for (let r = 0; r < rings; r++) {
                    const dist = startOffset + 1 + r * ringStep;
                    ctx.beginPath();
                    ctx.arc(p.px + p.nx * dist, p.py + p.ny * dist, dotR, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        } else if (style === 'pixel-matrix') {
            const count = Math.max(26, Math.min(48, Math.round((rw + rh) * 0.065)));
            const pts = samplePerimeterPoints(rx, ry, rw, rh, cornerRadius, isCircle, count);
            const approxStep = (2 * (rw + rh)) / count;
            const cell = Math.max(2.6, Math.min(5.2, approxStep * 0.56));
            const gap = Math.max(1.3, cell * 0.38);
            const maxCells = Math.max(3, Math.floor(maxReach / (cell + gap)));

            for (let i = 0; i < pts.length; i++) {
                const p = pts[i];
                const amp = sampleSpectrumValue(bins, p.t, phaseRad, style);
                const cells = Math.max(1, Math.round((0.12 + amp * 0.96) * maxCells));
                ctx.fillStyle = getColorForPoint(p.t, borderMode, borderColor, phaseRad);
                const ang = Math.atan2(p.ny, p.nx);

                ctx.save();
                ctx.translate(p.px, p.py);
                ctx.rotate(ang);
                for (let c = 0; c < cells; c++) {
                    const dist = startOffset + c * (cell + gap);
                    // Leave occasional digital pixel gaps at the tips on louder peaks
                    if (c === cells - 1 && c >= 3 && ((i + Math.round(phaseRad * 4)) % 3 === 0)) {
                        ctx.fillRect(dist + gap * 0.8, -cell * 0.5, cell, cell);
                    } else {
                        ctx.fillRect(dist, -cell * 0.5, cell, cell);
                    }
                }
                ctx.restore();
            }
        }

        ctx.restore();
    }

    global.EdmaPipVisualizer = {
        render,
        samplePerimeterPoints
    };
})(typeof window !== 'undefined' ? window : globalThis);
