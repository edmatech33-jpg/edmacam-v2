// @ts-nocheck
(() => {
    const OUTPUT_W = 1280;
    const OUTPUT_H = 720;
    const BRIDGE_WS_URL = 'ws://127.0.0.1:9876';
    const MIN_USB_SEND_INTERVAL_MS = 32;

    const dom = {
        outputStatusBadge: document.getElementById('outputStatusBadge'),
        outputStatusText: document.getElementById('outputStatusText'),
        trayBtn: document.getElementById('trayBtn'),
        minBtn: document.getElementById('minBtn'),
        maxBtn: document.getElementById('maxBtn'),
        closeBtn: document.getElementById('closeBtn'),

        previewCanvas: document.getElementById('previewCanvas'),
        standbyOverlay: document.getElementById('standbyOverlay'),
        sourceBadge: document.getElementById('sourceBadge'),
        metricsBadge: document.getElementById('metricsBadge'),
        heroUsbBtn: document.getElementById('heroUsbBtn'),
        heroWifiBtn: document.getElementById('heroWifiBtn'),

        rotateBtn: document.getElementById('rotateBtn'),
        rotateLabel: document.getElementById('rotateLabel'),
        mirrorBtn: document.getElementById('mirrorBtn'),
        fitBtn: document.getElementById('fitBtn'),
        fitLabel: document.getElementById('fitLabel'),
        toggleOutputBtn: document.getElementById('toggleOutputBtn'),
        disconnectBtn: document.getElementById('disconnectBtn'),

        adbBadge: document.getElementById('adbBadge'),
        connectUsbBtn: document.getElementById('connectUsbBtn'),
        discoveredBox: document.getElementById('discoveredBox'),
        discoveredList: document.getElementById('discoveredList'),
        wifiUrlInput: document.getElementById('wifiUrlInput'),
        connectWifiBtn: document.getElementById('connectWifiBtn'),
        installApkBtn: document.getElementById('installApkBtn'),
        openApkFolderBtn: document.getElementById('openApkFolderBtn'),
        mobileRemotePanel: document.getElementById('mobileRemotePanel'),

        usbCamSelect: document.getElementById('usbCamSelect'),
        refreshUsbCamsBtn: document.getElementById('refreshUsbCamsBtn'),
        connectPcCamBtn: document.getElementById('connectPcCamBtn'),

        togglePipBtn: document.getElementById('togglePipBtn'),
        pipShapeBtns: document.querySelectorAll('.pip-shape-btn'),
        pipBorderColorInput: document.getElementById('pipBorderColorInput'),
        pipSwatches: document.querySelectorAll('.swatch-btn'),
        pipNoBorderBtn: document.getElementById('pipNoBorderBtn'),

        driverBadge: document.getElementById('driverBadge'),
        driverDetails: document.getElementById('driverDetails'),
        installDriverBtn: document.getElementById('installDriverBtn'),
        toast: document.getElementById('toast')
    };

    const previewCtx = dom.previewCanvas.getContext('2d', { alpha: false });
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = OUTPUT_W;
    offscreenCanvas.height = OUTPUT_H;
    const offscreenCtx = offscreenCanvas.getContext('2d', { alpha: false, willReadFrequently: true });

    const state = {
        sourceType: null, // 'mobile-usb' | 'mobile-wifi' | 'pc-usb' | null
        sourceLabel: 'Sin fuente',
        mobileBaseUrl: '',
        usbVideo: null,
        usbStream: null,
        isStreaming: false,
        rotationDeg: 0,
        mirrorH: false,
        fitMode: 'cover', // 'cover' | 'contain'
        outputEnabled: true,
        outputWs: null,
        wsConnected: false,
        lastSentAt: 0,
        universalDriverReady: false,
        directShowReady: false,
        mfReady: false,
        isWindowHidden: false,
        usbLoopId: null,
        usbVideoCallbackId: null,
        fpsCounter: 0,
        lastFpsTick: performance.now(),
        lastMobileWidth: 1280,
        lastMobileHeight: 720,
        decodingPreview: false,
        discoveredPhones: new Map(),
        pipActive: false,
        pipShape: localStorage.getItem('edma_lite_pip_shape') || 'rounded',
        pipBorderColor: localStorage.getItem('edma_lite_pip_color') || '#6366f1',
        pipBorderEnabled: localStorage.getItem('edma_lite_pip_border') !== 'false',
        pipSending: false,
        lastPipSentAt: 0
    };

    let toastTimer = null;
    function showToast(msg) {
        if (!dom.toast) return;
        dom.toast.textContent = msg;
        dom.toast.classList.remove('hidden');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => dom.toast.classList.add('hidden'), 3400);
    }

    function syncTransformToMain() {
        window.liteAPI?.setMobileTransform({
            rotationDeg: state.rotationDeg,
            mirrorH: state.mirrorH,
            fitMode: state.fitMode,
            outputEnabled: state.outputEnabled
        });
    }

    function syncPipUIAndWindow() {
        if (dom.togglePipBtn) {
            dom.togglePipBtn.textContent = state.pipActive ? 'Activa' : 'Activar';
            dom.togglePipBtn.classList.toggle('active', state.pipActive);
        }
        dom.pipShapeBtns?.forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.shape === state.pipShape);
        });
        if (dom.pipBorderColorInput) {
            dom.pipBorderColorInput.value = state.pipBorderColor;
        }
        dom.pipSwatches?.forEach((btn) => {
            const match = state.pipBorderEnabled && (btn.dataset.color || '').toLowerCase() === state.pipBorderColor.toLowerCase();
            btn.classList.toggle('active', match);
        });
        if (dom.pipNoBorderBtn) {
            dom.pipNoBorderBtn.classList.toggle('active', !state.pipBorderEnabled);
        }

        try {
            localStorage.setItem('edma_lite_pip_shape', state.pipShape);
            localStorage.setItem('edma_lite_pip_color', state.pipBorderColor);
            localStorage.setItem('edma_lite_pip_border', String(state.pipBorderEnabled));
        } catch (_) { }

        window.liteAPI?.updatePipState({
            active: state.pipActive,
            shape: state.pipShape,
            borderColor: state.pipBorderColor,
            borderEnabled: state.pipBorderEnabled,
            rotationDeg: state.rotationDeg,
            mirrorH: state.mirrorH,
            fitMode: state.fitMode
        });
    }

    // ==================== VIRTUAL CAM BRIDGE (WS for status + PC USB) ====================
    let wsReconnectTimer = null;

    function connectBridgeWs() {
        if (state.outputWs && (state.outputWs.readyState === WebSocket.OPEN || state.outputWs.readyState === WebSocket.CONNECTING)) {
            return;
        }
        try {
            const ws = new WebSocket(BRIDGE_WS_URL);
            ws.binaryType = 'arraybuffer';

            ws.onopen = () => {
                state.outputWs = ws;
                state.wsConnected = true;
                updateOutputBadge();
                refreshDriverStatus();
            };

            ws.onerror = () => {
                state.wsConnected = false;
                updateOutputBadge();
            };

            ws.onclose = () => {
                state.wsConnected = false;
                state.outputWs = null;
                updateOutputBadge();
                if (!wsReconnectTimer) {
                    wsReconnectTimer = setTimeout(() => {
                        wsReconnectTimer = null;
                        connectBridgeWs();
                    }, 2000);
                }
            };
        } catch (_) {
            state.wsConnected = false;
            updateOutputBadge();
        }
    }

    function sendStandbyToBridge() {
        if (state.outputWs && state.outputWs.readyState === WebSocket.OPEN) {
            try { state.outputWs.send('standby'); } catch (_) { }
        }
    }

    function updateOutputBadge() {
        if (!dom.outputStatusBadge || !dom.outputStatusText) return;
        dom.outputStatusBadge.classList.remove('status-live', 'status-warn', 'status-paused', 'status-connecting');

        if (!state.outputEnabled) {
            dom.outputStatusBadge.classList.add('status-paused');
            dom.outputStatusText.textContent = 'Salida Pausada';
            dom.toggleOutputBtn.textContent = '▶ Reanudar Salida';
            dom.toggleOutputBtn.className = 'btn btn-ghost btn-sm';
            return;
        }

        dom.toggleOutputBtn.textContent = '● Transmitiendo';
        dom.toggleOutputBtn.className = 'btn btn-success btn-sm';

        if (!state.wsConnected) {
            dom.outputStatusBadge.classList.add('status-connecting');
            dom.outputStatusText.textContent = 'Conectando salida virtual...';
        } else if (!state.universalDriverReady) {
            dom.outputStatusBadge.classList.add('status-warn');
            dom.outputStatusText.textContent = 'Activar Driver Universal';
        } else {
            dom.outputStatusBadge.classList.add('status-live');
            dom.outputStatusText.textContent = 'Transmitiendo: edmacam PRO';
        }
    }

    async function refreshDriverStatus() {
        if (!window.liteAPI?.getOutputDriverName) return;
        try {
            const info = await window.liteAPI.getOutputDriverName();
            state.directShowReady = Boolean(info.directShowInstalled);
            state.mfReady = Boolean(info.mfInstalled);
            state.universalDriverReady = Boolean(info.universalReady);

            if (state.universalDriverReady) {
                dom.driverBadge.textContent = 'Listo (Universal)';
                dom.driverBadge.className = 'mini-badge ok';
                dom.driverDetails.textContent = 'DirectShow (Filmora/OBS) + Media Foundation (CapCut/Win11) activos';
            } else if (state.directShowReady || state.mfReady) {
                dom.driverBadge.textContent = 'Parcial';
                dom.driverBadge.className = 'mini-badge warn';
                dom.driverDetails.textContent = `DirectShow: ${state.directShowReady ? 'OK' : 'Falta'} | MF Win11: ${state.mfReady ? 'OK' : 'Falta'}`;
            } else {
                dom.driverBadge.textContent = 'Sin registrar';
                dom.driverBadge.className = 'mini-badge warn';
                dom.driverDetails.textContent = 'Haz clic abajo para registrar "edmacam PRO" en Windows';
            }
            updateOutputBadge();
        } catch (_) { }
    }

    async function installVirtualDriver() {
        if (!window.liteAPI?.installOutputDriver) return;
        showToast('Registrando cámara virtual "edmacam PRO" (acepta el permiso de Windows)...');
        const res = await window.liteAPI.installOutputDriver();
        if (res.success) {
            showToast('Driver "edmacam PRO" registrado correctamente');
            await refreshDriverStatus();
            connectBridgeWs();
        } else {
            showToast('Error al registrar driver: ' + (res.error || 'Cancelado'));
        }
    }

    // ==================== SHARED CANVAS TRANSFORM ====================
    function drawSourceToContext(ctx, source, srcW, srcH, dstW, dstH) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, dstW, dstH);

        const rotated = state.rotationDeg === 90 || state.rotationDeg === 270;
        const effectiveW = rotated ? srcH : srcW;
        const effectiveH = rotated ? srcW : srcH;

        const scaleX = dstW / effectiveW;
        const scaleY = dstH / effectiveH;
        const scale = state.fitMode === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);

        const drawW = srcW * scale;
        const drawH = srcH * scale;

        ctx.save();
        ctx.translate(dstW / 2, dstH / 2);
        if (state.mirrorH) ctx.scale(-1, 1);
        if (state.rotationDeg !== 0) ctx.rotate((state.rotationDeg * Math.PI) / 180);
        ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
    }

    // ==================== MOBILE DIRECT PREVIEW RENDERER ====================
    async function handleIncomingMobileFrame(jpegBytes) {
        if (!state.isStreaming || state.sourceType === 'pc-usb') {
            window.liteAPI?.ackMobilePreviewFrame();
            return;
        }
        if (state.decodingPreview || state.isWindowHidden || document.hidden) {
            window.liteAPI?.ackMobilePreviewFrame();
            return;
        }
        state.decodingPreview = true;
        try {
            const blob = new Blob([jpegBytes], { type: 'image/jpeg' });
            const bitmap = await createImageBitmap(blob);
            state.lastMobileWidth = bitmap.width;
            state.lastMobileHeight = bitmap.height;
            drawSourceToContext(previewCtx, bitmap, bitmap.width, bitmap.height, OUTPUT_W, OUTPUT_H);
            bitmap.close();
        } catch (_) {
        } finally {
            state.decodingPreview = false;
            window.liteAPI?.ackMobilePreviewFrame();
        }
    }

    // ==================== PC USB CAMERA ZERO-REENCODE LOOP ====================
    function processPcUsbFrame() {
        if (!state.isStreaming || state.sourceType !== 'pc-usb' || !state.usbVideo) return;
        const v = state.usbVideo;
        if (v.readyState < 2 || v.videoWidth <= 0) return;

        if (!state.isWindowHidden && !document.hidden) {
            drawSourceToContext(previewCtx, v, v.videoWidth, v.videoHeight, OUTPUT_W, OUTPUT_H);
        }

        state.fpsCounter++;
        const now = performance.now();
        if (now - state.lastFpsTick >= 1000) {
            const fps = Math.round((state.fpsCounter * 1000) / (now - state.lastFpsTick));
            state.fpsCounter = 0;
            state.lastFpsTick = now;
            dom.metricsBadge.textContent = `${v.videoWidth}×${v.videoHeight} • ${fps} FPS`;
        }

        if (
            state.outputEnabled &&
            state.outputWs &&
            state.outputWs.readyState === WebSocket.OPEN &&
            state.outputWs.bufferedAmount < 4194304 &&
            now - state.lastSentAt >= MIN_USB_SEND_INTERVAL_MS
        ) {
            state.lastSentAt = now;
            drawSourceToContext(offscreenCtx, v, v.videoWidth, v.videoHeight, OUTPUT_W, OUTPUT_H);
            const rgba = offscreenCtx.getImageData(0, 0, OUTPUT_W, OUTPUT_H).data;
            state.outputWs.send(rgba);
        }

        if (state.pipActive && !state.pipSending && now - state.lastPipSentAt >= 33) {
            state.lastPipSentAt = now;
            state.pipSending = true;
            drawSourceToContext(offscreenCtx, v, v.videoWidth, v.videoHeight, OUTPUT_W, OUTPUT_H);
            offscreenCanvas.toBlob(async (blob) => {
                try {
                    if (blob && state.pipActive && state.sourceType === 'pc-usb') {
                        const buf = new Uint8Array(await blob.arrayBuffer());
                        window.liteAPI?.sendPipFrame({ buffer: buf, mime: 'image/webp' });
                    }
                } catch (_) {
                } finally {
                    state.pipSending = false;
                }
            }, 'image/webp', 0.72);
        }
    }

    function schedulePcUsbLoop() {
        if (!state.isStreaming || state.sourceType !== 'pc-usb') return;
        const v = state.usbVideo;
        if (v && typeof v.requestVideoFrameCallback === 'function' && !state.isWindowHidden && !document.hidden) {
            state.usbVideoCallbackId = v.requestVideoFrameCallback(() => {
                processPcUsbFrame();
                schedulePcUsbLoop();
            });
        } else {
            state.usbLoopId = setTimeout(() => {
                processPcUsbFrame();
                schedulePcUsbLoop();
            }, 33);
        }
    }

    async function stopCurrentSource(notifyStandby = true) {
        state.isStreaming = false;
        if (state.usbLoopId) {
            clearTimeout(state.usbLoopId);
            state.usbLoopId = null;
        }
        if (state.usbVideo && state.usbVideoCallbackId && typeof state.usbVideo.cancelVideoFrameCallback === 'function') {
            try { state.usbVideo.cancelVideoFrameCallback(state.usbVideoCallbackId); } catch (_) { }
            state.usbVideoCallbackId = null;
        }
        if (state.usbStream) {
            state.usbStream.getTracks().forEach(t => t.stop());
            state.usbStream = null;
        }
        if (state.usbVideo) {
            state.usbVideo.srcObject = null;
            state.usbVideo = null;
        }

        if (state.sourceType === 'mobile-usb' || state.sourceType === 'mobile-wifi') {
            await window.liteAPI?.stopMobileStream(notifyStandby);
        } else if (notifyStandby) {
            sendStandbyToBridge();
        }

        state.sourceType = null;
        state.sourceLabel = 'Sin fuente';
        state.mobileBaseUrl = '';
        dom.sourceBadge.textContent = 'Sin fuente';
        dom.metricsBadge.textContent = '1280×720 • 0 FPS';
        dom.standbyOverlay.classList.remove('hidden');
        dom.disconnectBtn.disabled = true;
        dom.mobileRemotePanel.classList.add('disabled-panel');
        previewCtx.fillStyle = '#030407';
        previewCtx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);
        window.liteAPI?.clearPipFrame();
    }

    // ==================== MOBILE CAMERA (USB & WI-FI) ====================
    function normalizeMobileVideoUrl(raw) {
        let input = (raw || '').trim();
        if (!input) return '';
        if (!input.startsWith('http://') && !input.startsWith('https://')) {
            input = 'http://' + input;
        }
        try {
            const u = new URL(input);
            if (!u.port) u.port = '8080';
            if (!u.pathname || u.pathname === '/') u.pathname = '/video';
            return u.toString();
        } catch (_) {
            return input.replace(/\/+$/, '') + '/video';
        }
    }

    async function connectMobileUrl(rawUrl, modeLabel = 'Teléfono Wi-Fi', sourceType = 'mobile-wifi') {
        const videoUrl = normalizeMobileVideoUrl(rawUrl);
        if (!videoUrl) {
            showToast('Ingresa la IP o URL de EdmaCam Mobile');
            return;
        }

        await stopCurrentSource(false);
        dom.wifiUrlInput.value = videoUrl;
        showToast(`Conectando a ${modeLabel}...`);

        const baseOrigin = new URL(videoUrl).origin;
        // Request balanced low-latency 720p stream on phone if it was previously stuck at 4K/high bitrate
        try {
            fetch(`${baseOrigin}/control?quality=720&jpeg=65`, { mode: 'cors' }).catch(() => {});
        } catch (_) { }

        syncTransformToMain();
        const streamRes = await window.liteAPI?.startMobileStream(videoUrl);
        if (!streamRes?.success) {
            showToast(streamRes?.error || 'No se recibió video del teléfono. Verifica EdmaCam Mobile.');
            await stopCurrentSource(true);
            return;
        }

        state.sourceType = sourceType;
        state.sourceLabel = modeLabel;
        state.mobileBaseUrl = baseOrigin;
        state.isStreaming = true;

        dom.sourceBadge.textContent = modeLabel;
        dom.standbyOverlay.classList.add('hidden');
        dom.disconnectBtn.disabled = false;
        dom.mobileRemotePanel.classList.remove('disabled-panel');

        showToast(`Conectado: ${modeLabel} → edmacam PRO (baja latencia)`);
    }

    async function connectMobileUsb() {
        if (!window.liteAPI?.setupUsbBridge) return;
        showToast('Detectando teléfono por cable USB...');
        const res = await window.liteAPI.setupUsbBridge();
        if (!res.success) {
            showToast(res.error || 'No se pudo conectar por USB');
            return;
        }
        await connectMobileUrl(res.url, 'Teléfono USB (ADB)', 'mobile-usb');
    }

    async function sendMobileCommand(query) {
        if (!state.mobileBaseUrl) return;
        try {
            await fetch(`${state.mobileBaseUrl}/control?${query}`, { mode: 'cors' });
        } catch (_) {
            showToast('No se pudo enviar el comando al teléfono');
        }
    }

    // ==================== PC USB CAMERA ====================
    async function refreshPcUsbCameras() {
        if (!navigator.mediaDevices?.enumerateDevices) return;
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const cams = devices.filter(d => {
                if (d.kind !== 'videoinput') return false;
                const label = (d.label || '').toLowerCase();
                return !label.includes('edmacam');
            });

            const current = dom.usbCamSelect.value;
            dom.usbCamSelect.innerHTML = '<option value="">Selecciona una cámara...</option>';
            cams.forEach((cam, idx) => {
                const opt = document.createElement('option');
                opt.value = cam.deviceId;
                opt.textContent = cam.label || `Cámara USB ${idx + 1}`;
                dom.usbCamSelect.appendChild(opt);
            });
            if (current) dom.usbCamSelect.value = current;
        } catch (_) { }
    }

    async function connectPcUsbCamera() {
        const deviceId = dom.usbCamSelect.value;
        try {
            const constraints = {
                audio: false,
                video: deviceId
                    ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
                    : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
            };
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            await stopCurrentSource(false);

            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.srcObject = stream;
            await video.play();

            const track = stream.getVideoTracks()[0];
            const label = track?.label || 'Cámara USB PC';

            state.sourceType = 'pc-usb';
            state.sourceLabel = label;
            state.usbStream = stream;
            state.usbVideo = video;
            state.isStreaming = true;
            state.fpsCounter = 0;
            state.lastFpsTick = performance.now();

            dom.sourceBadge.textContent = label;
            dom.standbyOverlay.classList.add('hidden');
            dom.disconnectBtn.disabled = false;
            dom.mobileRemotePanel.classList.add('disabled-panel');

            await refreshPcUsbCameras();
            showToast(`Conectada cámara USB: ${label}`);
            schedulePcUsbLoop();
        } catch (err) {
            showToast('Error abriendo cámara USB: ' + err.message);
        }
    }

    // ==================== ADB & AUTO-DISCOVERY POLLERS ====================
    async function pollAdbDevices() {
        if (!window.liteAPI?.checkAdbDevices) return;
        try {
            const res = await window.liteAPI.checkAdbDevices();
            const devs = res?.devices || [];
            const active = devs.find(d => d.state === 'device');
            const unauthorized = devs.find(d => d.state === 'unauthorized');
            if (active) {
                dom.adbBadge.textContent = `USB: ${active.id.slice(0, 10)}`;
                dom.adbBadge.className = 'mini-badge ok';
            } else if (unauthorized) {
                dom.adbBadge.textContent = 'USB: Autorizar';
                dom.adbBadge.className = 'mini-badge warn';
            } else {
                dom.adbBadge.textContent = 'USB: Esperando';
                dom.adbBadge.className = 'mini-badge';
            }
        } catch (_) { }
    }

    function renderDiscoveredPhones() {
        const now = Date.now();
        for (const [ip, entry] of state.discoveredPhones.entries()) {
            if (now - entry.lastSeen > 8000) state.discoveredPhones.delete(ip);
        }
        if (state.discoveredPhones.size === 0) {
            dom.discoveredBox.classList.add('hidden');
            dom.discoveredList.innerHTML = '';
            return;
        }
        dom.discoveredBox.classList.remove('hidden');
        dom.discoveredList.innerHTML = '';
        for (const entry of state.discoveredPhones.values()) {
            const item = document.createElement('button');
            item.className = 'discovered-item';
            item.innerHTML = `<span>📱 ${entry.name}</span><span>${entry.ip}</span>`;
            item.addEventListener('click', () => connectMobileUrl(entry.url, `${entry.name} (Wi-Fi)`, 'mobile-wifi'));
            dom.discoveredList.appendChild(item);
        }
    }

    // ==================== UI EVENT WIRING ====================
    function setupEvents() {
        dom.trayBtn.addEventListener('click', () => window.liteAPI?.hideToTray());
        dom.minBtn.addEventListener('click', () => window.liteAPI?.minimizeWindow());
        dom.maxBtn.addEventListener('click', () => window.liteAPI?.maximizeWindow());
        dom.closeBtn.addEventListener('click', () => window.liteAPI?.closeWindow());

        dom.outputStatusBadge.addEventListener('click', () => {
            if (state.wsConnected && !state.universalDriverReady) {
                installVirtualDriver();
            } else {
                dom.toggleOutputBtn.click();
            }
        });

        dom.toggleOutputBtn.addEventListener('click', () => {
            state.outputEnabled = !state.outputEnabled;
            syncTransformToMain();
            if (!state.outputEnabled) sendStandbyToBridge();
            updateOutputBadge();
        });

        dom.disconnectBtn.addEventListener('click', async () => {
            await stopCurrentSource(true);
            showToast('Cámara desconectada');
        });

        dom.rotateBtn.addEventListener('click', () => {
            state.rotationDeg = (state.rotationDeg + 90) % 360;
            dom.rotateLabel.textContent = `${state.rotationDeg}°`;
            syncTransformToMain();
        });

        dom.mirrorBtn.addEventListener('click', () => {
            state.mirrorH = !state.mirrorH;
            dom.mirrorBtn.classList.toggle('active', state.mirrorH);
            syncTransformToMain();
        });

        dom.fitBtn.addEventListener('click', () => {
            state.fitMode = state.fitMode === 'cover' ? 'contain' : 'cover';
            dom.fitLabel.textContent = state.fitMode === 'cover' ? 'Llenar' : 'Ajustar';
            syncTransformToMain();
        });

        dom.connectUsbBtn.addEventListener('click', connectMobileUsb);
        dom.heroUsbBtn.addEventListener('click', connectMobileUsb);

        dom.connectWifiBtn.addEventListener('click', () => {
            connectMobileUrl(dom.wifiUrlInput.value, 'Teléfono Wi-Fi', 'mobile-wifi');
        });

        dom.heroWifiBtn.addEventListener('click', () => {
            dom.wifiUrlInput.focus();
            showToast('Escribe la IP de tu teléfono o haz clic en uno detectado');
        });

        dom.wifiUrlInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                connectMobileUrl(dom.wifiUrlInput.value, 'Teléfono Wi-Fi', 'mobile-wifi');
            }
        });

        dom.installApkBtn.addEventListener('click', async () => {
            if (!window.liteAPI?.installMobileApk) return;
            showToast('Instalando EdmaCamMobile.apk en tu teléfono por USB...');
            const res = await window.liteAPI.installMobileApk();
            if (res.success) {
                showToast('APK instalada y abierta en el teléfono');
            } else {
                showToast('Error instalando APK: ' + (res.error || 'Conecta el cable USB'));
            }
        });

        dom.openApkFolderBtn.addEventListener('click', async () => {
            await window.liteAPI?.openApkFolder();
        });

        dom.mobileRemotePanel.querySelectorAll('[data-cmd]').forEach((btn) => {
            btn.addEventListener('click', () => sendMobileCommand(btn.getAttribute('data-cmd')));
        });

        dom.refreshUsbCamsBtn.addEventListener('click', refreshPcUsbCameras);
        dom.connectPcCamBtn.addEventListener('click', connectPcUsbCamera);
        dom.installDriverBtn.addEventListener('click', installVirtualDriver);

        dom.togglePipBtn?.addEventListener('click', () => {
            state.pipActive = !state.pipActive;
            syncPipUIAndWindow();
        });

        dom.pipShapeBtns?.forEach((btn) => {
            btn.addEventListener('click', () => {
                state.pipShape = btn.dataset.shape || 'rounded';
                syncPipUIAndWindow();
            });
        });

        dom.pipBorderColorInput?.addEventListener('input', (e) => {
            state.pipBorderColor = e.target.value || '#6366f1';
            state.pipBorderEnabled = true;
            syncPipUIAndWindow();
        });

        dom.pipSwatches?.forEach((btn) => {
            btn.addEventListener('click', () => {
                state.pipBorderColor = btn.dataset.color || '#6366f1';
                state.pipBorderEnabled = true;
                syncPipUIAndWindow();
            });
        });

        dom.pipNoBorderBtn?.addEventListener('click', () => {
            state.pipBorderEnabled = !state.pipBorderEnabled;
            syncPipUIAndWindow();
        });

        window.liteAPI?.onPipClosed(() => {
            state.pipActive = false;
            syncPipUIAndWindow();
        });

        window.liteAPI?.onMobileFrame((buf) => {
            handleIncomingMobileFrame(buf);
        });

        window.liteAPI?.onMobileStats((stats) => {
            if (!state.isStreaming || state.sourceType === 'pc-usb') return;
            const fps = stats?.fps ?? 0;
            dom.metricsBadge.textContent = `${state.lastMobileWidth}×${state.lastMobileHeight} • ${fps} FPS`;
        });

        window.liteAPI?.onPhoneDiscovered((data) => {
            if (!data?.ip) return;
            state.discoveredPhones.set(data.ip, {
                ip: data.ip,
                name: data.name || 'EdmaCam Celular',
                url: data.url,
                lastSeen: Date.now()
            });
            renderDiscoveredPhones();
        });

        window.liteAPI?.onWindowHiddenChanged((hidden) => {
            state.isWindowHidden = Boolean(hidden);
        });
    }

    // ==================== BOOTSTRAP ====================
    setupEvents();
    syncTransformToMain();
    syncPipUIAndWindow();
    connectBridgeWs();
    refreshDriverStatus();
    refreshPcUsbCameras();
    pollAdbDevices();
    setInterval(pollAdbDevices, 3500);
    setInterval(renderDiscoveredPhones, 3000);
})();
