// @ts-nocheck
// Detect and self-heal if launched in Node mode (e.g. from IDE terminal with ELECTRON_RUN_AS_NODE=1)
const electron = require('electron');
if (typeof electron === 'string') {
    const { spawn } = require('child_process');
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(electron, [__dirname, ...process.argv.slice(2)], {
        env,
        stdio: 'inherit'
    });
    child.on('exit', (code) => process.exit(code || 0));
    return;
}

const { app, BrowserWindow, session, desktopCapturer, ipcMain, shell, dialog, powerSaveBlocker, Tray, Menu, nativeImage, screen } = electron;
const path = require('path');
const fs = require('fs');
const { spawn, exec, execSync, execFileSync } = require('child_process');
const dgram = require('dgram');

let mainWindow = null;
let pipWindow = null;
let pipWindowReady = false;
let pipVisibilityTimer = null;
let lastNotifiedPipVisible = false;
let pipDragSession = null;
let pipResizeSession = null;
const PIP_MIN_PCT = 10;
const PIP_MAX_PCT = 65;
const PIP_SHADOW_PAD = 16;
let pipState = {
    active: false,
    isRecording: false,
    isScreenSharing: false,
    pipSize: 28,
    pipShape: 'rounded',
    pipPosition: 'bottom-right',
    pipBorderColor: '#6366f1',
    pipBorderMode: 'solid',
    pipBorderWidth: 4,
    pipRainbowBorder: false,
    normX: null,
    normY: null
};
let appTray = null;
let isQuitting = false;
let pendingWindowFocus = false;

// Ensure only a single instance can run (blocks duplicate launches while loading or already running)
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    app.quit();
    return;
}

function focusMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    if (!mainWindow.isAlwaysOnTop()) {
        mainWindow.setAlwaysOnTop(true);
        mainWindow.setAlwaysOnTop(false);
    }
    mainWindow.moveTop();
    mainWindow.focus();
}

app.on('second-instance', () => {
    if (isQuitting) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
        focusMainWindow();
    } else if (app.isReady()) {
        createWindow();
        focusMainWindow();
    } else {
        pendingWindowFocus = true;
    }
});

// Hardware acceleration & DirectX 11 GPU performance flags for Windows
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,D3D11VideoDecoder,PlatformHEVCDecoderSupport');

// Prevent Windows DWM & Chromium from throttling / sleeping or pausing media when minimized or occluded
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-media-suspend');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Disables D3D11 texture capture locks in Windows Media Foundation that cause "Failed to reserve output capture buffer"
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,MediaFoundationD3D11VideoCapture,ZeroCopyVideoCapture');

// Catch any unhandled process exceptions to prevent fatal error modal popups
process.on('uncaughtException', (err) => {
    console.error('[Global Uncaught Exception]:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('[Global Unhandled Rejection]:', reason);
});

// Helper to resolve files unpacked from app.asar in production builds
function getUnpackedPath(...segments) {
    if (app.isPackaged) {
        const unpacked = path.join(process.resourcesPath, 'app.asar.unpacked', ...segments);
        if (fs.existsSync(unpacked)) {
            return unpacked;
        }
    }
    return path.join(__dirname, ...segments);
}

// Helper to robustly locate a working Python executable on Windows
function getPythonCommand() {
    const candidates = [];
    const seen = new Set();

    const addCandidate = (p) => {
        if (!p || !fs.existsSync(p)) return;
        const key = p.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            candidates.push(p);
        }
    };

    const addFromPythonDir = (baseDir) => {
        if (!baseDir || !fs.existsSync(baseDir)) return;
        try {
            const entries = fs.readdirSync(baseDir).sort().reverse();
            for (const entry of entries) {
                addCandidate(path.join(baseDir, entry, 'python.exe'));
            }
        } catch (_) { }
    };

    const canRun = (cmd, args) => {
        try {
            execFileSync(cmd, args, { stdio: 'ignore', timeout: 3000 });
            return true;
        } catch (_) {
            return false;
        }
    };

    // 1. Check 'where.exe python' in PATH first (ignoring WindowsApps store alias)
    try {
        const out = execSync('where.exe python', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const lines = out.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (const line of lines) {
            if (!line.toLowerCase().includes('windowsapps')) {
                addCandidate(line);
            }
        }
    } catch (_) { }

    // 2. Check standard user and system Python directories
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
        addFromPythonDir(path.join(localAppData, 'Programs', 'Python'));
    }
    const programFiles = process.env.ProgramFiles;
    if (programFiles) {
        addFromPythonDir(path.join(programFiles, 'Python'));
    }

    // 3. Common root C:\PythonXX installations
    for (const ver of ['313', '312', '311', '310', '39']) {
        addCandidate(`C:\\Python${ver}\\python.exe`);
    }

    // 4. py.exe launchers last (may exist without any registered Python runtime)
    if (localAppData) {
        addCandidate(path.join(localAppData, 'Programs', 'Python', 'Launcher', 'py.exe'));
    }
    const winDir = process.env.SYSTEMROOT || 'C:\\Windows';
    addCandidate(path.join(winDir, 'py.exe'));

    // Prefer an interpreter that already has the virtual camera dependencies installed
    for (const cmd of candidates) {
        if (canRun(cmd, ['-c', 'import pyvirtualcam, websockets, numpy, PIL'])) {
            return cmd;
        }
    }

    // Otherwise return the first runnable Python interpreter
    for (const cmd of candidates) {
        if (canRun(cmd, ['-V'])) {
            return cmd;
        }
    }

    return 'python';
}

function getAppIconPath() {
    const icoPath = path.join(__dirname, 'icon.ico');
    if (process.platform === 'win32' && fs.existsSync(icoPath)) {
        return icoPath;
    }
    return path.join(__dirname, 'icon.png');
}

function createWindow() {
    const appIconPath = getAppIconPath();
    mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 1024,
        minHeight: 680,
        title: 'EdmaCam Pro 3.5.0 - Next-Gen Broadcast & Camera Suite',
        icon: appIconPath,
        backgroundColor: '#07090e',
        show: true,
        frame: false, // Frameless native window for professional standalone desktop suite
        titleBarStyle: 'hidden',
        autoHideMenuBar: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            webSecurity: false,
            backgroundThrottling: false,
            preload: path.join(__dirname, 'preload.js')
        }
    });
    try { mainWindow.setIcon(appIconPath); } catch (_) { }

    mainWindow.once('ready-to-show', () => {
        if (pendingWindowFocus) {
            pendingWindowFocus = false;
            focusMainWindow();
        }
    });

    // Automatically authorize camera, microphone, and screen-sharing permissions
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        const allowedPermissions = [
            'media',
            'mediaKeySystem',
            'geolocation',
            'notifications',
            'midi',
            'screen',
            'pointerLock'
        ];
        if (allowedPermissions.includes(permission)) {
            return callback(true);
        }
        callback(false);
    });

    session.defaultSession.setPermissionCheckHandler(() => true);

    // Screen sharing & system loopback audio handler for navigator.mediaDevices.getDisplayMedia()
    if (session.defaultSession.setDisplayMediaRequestHandler) {
        session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
            desktopCapturer.getSources({ types: ['screen', 'window'] })
                .then((sources) => {
                    if (sources && sources.length > 0) {
                        const screenSource = sources.find(s => s.id && s.id.startsWith('screen:')) || sources[0];
                        callback({ video: screenSource, audio: 'loopback' });
                    } else {
                        callback({});
                    }
                })
                .catch((err) => {
                    console.error('Error getting screen sources:', err);
                    callback({});
                });
        });
    }

    // Open external links in default OS browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('http:') || url.startsWith('https:')) {
            shell.openExternal(url);
            return { action: 'deny' };
        }
        return { action: 'allow' };
    });

    mainWindow.loadFile(path.join(__dirname, 'index.html')).then(() => {
        console.log('index.html loaded successfully');
    }).catch((err) => {
        console.error('Failed to load index.html:', err);
    });

    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
        console.error('WebContents did-fail-load:', errorCode, errorDescription);
    });

    mainWindow.on('close', (event) => {
        if (!isQuitting) {
            event.preventDefault();
            mainWindow.hide();
            return false;
        }
    });

    mainWindow.on('minimize', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', true);
        }
        schedulePipVisibilityUpdate(0);
    });

    mainWindow.on('hide', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', true);
        }
        schedulePipVisibilityUpdate(0);
    });

    mainWindow.on('show', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', false);
        }
        schedulePipVisibilityUpdate(0);
    });

    mainWindow.on('restore', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', false);
        }
        schedulePipVisibilityUpdate(0);
    });

    mainWindow.on('blur', () => {
        schedulePipVisibilityUpdate(80);
    });

    mainWindow.on('focus', () => {
        schedulePipVisibilityUpdate(0);
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
        if (pipWindow && !pipWindow.isDestroyed()) {
            try { pipWindow.destroy(); } catch (_) { }
            pipWindow = null;
        }
    });

    createTray();
    setupPhoneAutoDiscovery(mainWindow);
}

// ==================== FLOATING DESKTOP PIP WINDOW (ALWAYS-ON-TOP OVERLAY) ====================
function getPipReferenceDisplay() {
    if (pipWindow && !pipWindow.isDestroyed()) {
        return screen.getDisplayMatching(pipWindow.getBounds());
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
        return screen.getDisplayMatching(mainWindow.getBounds());
    }
    return screen.getPrimaryDisplay();
}

function getPipAspectRatio(shape) {
    if (shape === 'square' || shape === 'circle') return 1;
    if (shape === 'vertical') return 16 / 9;
    return 9 / 16;
}

function computePipBounds(cfg) {
    const display = getPipReferenceDisplay();
    const dBounds = display.bounds;
    const workArea = display.workArea || dBounds;
    const pipScale = Math.max(PIP_MIN_PCT, Math.min(PIP_MAX_PCT, Number(cfg.pipSize) || 28)) / 100;
    const contentW = Math.max(120, Math.round(dBounds.width * pipScale));
    const contentH = Math.round(contentW * getPipAspectRatio(cfg.pipShape));

    const pad = PIP_SHADOW_PAD;
    const width = contentW + pad * 2;
    const height = contentH + pad * 2;
    const margin = 20;

    let x = workArea.x + workArea.width - width - margin;
    let y = workArea.y + workArea.height - height - margin;

    if (cfg.pipPosition === 'custom' && typeof cfg.normX === 'number' && typeof cfg.normY === 'number') {
        const usableW = Math.max(0, dBounds.width - width);
        const usableH = Math.max(0, dBounds.height - height);
        x = dBounds.x + Math.round(Math.max(0, Math.min(1, cfg.normX)) * usableW);
        y = dBounds.y + Math.round(Math.max(0, Math.min(1, cfg.normY)) * usableH);
    } else {
        switch (cfg.pipPosition) {
            case 'top-left':
                x = workArea.x + margin;
                y = workArea.y + margin;
                break;
            case 'top-right':
                x = workArea.x + workArea.width - width - margin;
                y = workArea.y + margin;
                break;
            case 'bottom-left':
                x = workArea.x + margin;
                y = workArea.y + workArea.height - height - margin;
                break;
            case 'center':
                x = workArea.x + Math.round((workArea.width - width) / 2);
                y = workArea.y + Math.round((workArea.height - height) / 2);
                break;
            case 'bottom-right':
            default:
                x = workArea.x + workArea.width - width - margin;
                y = workArea.y + workArea.height - height - margin;
                break;
        }
    }

    return { x, y, width, height };
}

function notifyPipVisibility(visible) {
    if (lastNotifiedPipVisible === visible) return;
    lastNotifiedPipVisible = visible;
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pip:visibilityChanged', visible);
    }
}

function syncPipBoundsAndConfig() {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    if (!pipDragSession && !pipResizeSession) {
        const targetBounds = computePipBounds(pipState);
        const cur = pipWindow.getBounds();
        if (
            cur.x !== targetBounds.x ||
            cur.y !== targetBounds.y ||
            cur.width !== targetBounds.width ||
            cur.height !== targetBounds.height
        ) {
            pipWindow.setBounds(targetBounds);
        }
    }
    if (pipWindowReady) {
        pipWindow.webContents.send('pip:config', pipState);
    }
}

function ensurePipWindow() {
    if (pipWindow && !pipWindow.isDestroyed()) return pipWindow;

    const bounds = computePipBounds(pipState);
    pipWindowReady = false;
    pipWindow = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        icon: getAppIconPath(),
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        show: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            backgroundThrottling: false,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    try { pipWindow.setContentProtection(true); } catch (_) { }
    try { pipWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { pipWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }

    pipWindow.loadFile(path.join(__dirname, 'pip.html')).catch((err) => {
        console.error('Failed to load pip.html:', err);
    });

    pipWindow.on('closed', () => {
        pipWindow = null;
        pipWindowReady = false;
        pipDragSession = null;
        pipResizeSession = null;
        notifyPipVisibility(false);
    });

    return pipWindow;
}

function updateFloatingPipVisibility() {
    const mainIsInForeground = Boolean(
        mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.isVisible() &&
        !mainWindow.isMinimized() &&
        mainWindow.isFocused()
    );
    const shouldShow = Boolean(!isQuitting && pipState.active && !mainIsInForeground);

    if (shouldShow) {
        const win = ensurePipWindow();
        syncPipBoundsAndConfig();
        if (!win.isVisible()) {
            win.showInactive();
            try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
        }
        try { win.setContentProtection(true); } catch (_) { }
        notifyPipVisibility(true);
    } else {
        if (pipWindow && !pipWindow.isDestroyed() && pipWindow.isVisible()) {
            pipWindow.hide();
        }
        notifyPipVisibility(false);
    }
}

function schedulePipVisibilityUpdate(delayMs = 70) {
    if (pipVisibilityTimer) {
        clearTimeout(pipVisibilityTimer);
        pipVisibilityTimer = null;
    }
    if (delayMs <= 0) {
        updateFloatingPipVisibility();
    } else {
        pipVisibilityTimer = setTimeout(() => {
            pipVisibilityTimer = null;
            updateFloatingPipVisibility();
        }, delayMs);
    }
}

ipcMain.on('pip:ready', () => {
    pipWindowReady = true;
    if (pipWindow && !pipWindow.isDestroyed()) {
        try { pipWindow.setContentProtection(true); } catch (_) { }
    }
    syncPipBoundsAndConfig();
});

ipcMain.on('pip:updateState', (event, nextState) => {
    if (!nextState || typeof nextState !== 'object') return;
    pipState = { ...pipState, ...nextState };
    if (!pipState.active) {
        schedulePipVisibilityUpdate(0);
        return;
    }
    if (pipWindow && !pipWindow.isDestroyed()) {
        syncPipBoundsAndConfig();
    }
    schedulePipVisibilityUpdate(0);
});

ipcMain.on('pip:frame', (event, buffer) => {
    if (pipWindow && !pipWindow.isDestroyed() && pipWindowReady && pipWindow.isVisible()) {
        pipWindow.webContents.send('pip:frame', buffer);
    }
});

ipcMain.on('pip:dragStart', () => {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = pipWindow.getBounds();
    pipDragSession = {
        startCursorX: cursor.x,
        startCursorY: cursor.y,
        startWinX: bounds.x,
        startWinY: bounds.y,
        width: bounds.width,
        height: bounds.height
    };
});

ipcMain.on('pip:dragMove', () => {
    if (!pipDragSession || !pipWindow || pipWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const targetX = pipDragSession.startWinX + (cursor.x - pipDragSession.startCursorX);
    const targetY = pipDragSession.startWinY + (cursor.y - pipDragSession.startCursorY);
    const display = screen.getDisplayNearestPoint({ x: cursor.x, y: cursor.y });
    const dBounds = display.bounds;

    const clampedX = Math.max(dBounds.x, Math.min(dBounds.x + dBounds.width - pipDragSession.width, targetX));
    const clampedY = Math.max(dBounds.y, Math.min(dBounds.y + dBounds.height - pipDragSession.height, targetY));

    pipWindow.setBounds({
        x: clampedX,
        y: clampedY,
        width: pipDragSession.width,
        height: pipDragSession.height
    });

    const normX = (clampedX - dBounds.x) / Math.max(1, dBounds.width - pipDragSession.width);
    const normY = (clampedY - dBounds.y) / Math.max(1, dBounds.height - pipDragSession.height);

    pipState.pipPosition = 'custom';
    pipState.normX = normX;
    pipState.normY = normY;

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pip:positionChanged', { normX, normY });
    }
});

ipcMain.on('pip:dragEnd', () => {
    pipDragSession = null;
});

ipcMain.on('pip:resizeStart', (event, corner = 'se') => {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    const pad = PIP_SHADOW_PAD;
    const cursor = screen.getCursorScreenPoint();
    const bounds = pipWindow.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const aspect = getPipAspectRatio(pipState.pipShape);
    const signX = (corner === 'ne' || corner === 'se') ? 1 : -1;
    const signY = (corner === 'sw' || corner === 'se') ? 1 : -1;

    pipResizeSession = {
        corner,
        signX,
        signY,
        aspect,
        startCursorX: cursor.x,
        startCursorY: cursor.y,
        startContentW: Math.max(120, bounds.width - pad * 2),
        startContentH: Math.max(120, bounds.height - pad * 2),
        anchorX: signX > 0 ? bounds.x : (bounds.x + bounds.width),
        anchorY: signY > 0 ? bounds.y : (bounds.y + bounds.height),
        displayBounds: display.bounds
    };
});

ipcMain.on('pip:resizeMove', () => {
    if (!pipResizeSession || !pipWindow || pipWindow.isDestroyed()) return;
    const pad = PIP_SHADOW_PAD;
    const s = pipResizeSession;
    const cursor = screen.getCursorScreenPoint();
    const dx = cursor.x - s.startCursorX;
    const dy = cursor.y - s.startCursorY;

    const candWFromX = s.startContentW + s.signX * dx;
    const candWFromY = (s.startContentH + s.signY * dy) / s.aspect;
    const candW = Math.abs(dx) >= Math.abs(dy / s.aspect) ? candWFromX : candWFromY;

    const dBounds = s.displayBounds;
    const maxW_X = s.signX > 0
        ? (dBounds.x + dBounds.width) - s.anchorX - pad * 2
        : s.anchorX - dBounds.x - pad * 2;
    const maxH_Y = s.signY > 0
        ? (dBounds.y + dBounds.height) - s.anchorY - pad * 2
        : s.anchorY - dBounds.y - pad * 2;
    const maxW_Y = maxH_Y / s.aspect;

    const minAllowedW = Math.max(120, Math.round(dBounds.width * (PIP_MIN_PCT / 100)));
    const maxAllowedW = Math.max(
        minAllowedW,
        Math.min(Math.round(dBounds.width * (PIP_MAX_PCT / 100)), maxW_X, maxW_Y)
    );

    const contentW = Math.max(minAllowedW, Math.min(maxAllowedW, Math.round(candW)));
    const contentH = Math.round(contentW * s.aspect);
    const newWidth = contentW + pad * 2;
    const newHeight = contentH + pad * 2;
    const newX = s.signX > 0 ? s.anchorX : (s.anchorX - newWidth);
    const newY = s.signY > 0 ? s.anchorY : (s.anchorY - newHeight);

    pipWindow.setBounds({
        x: newX,
        y: newY,
        width: newWidth,
        height: newHeight
    });

    const newPipSize = Math.max(PIP_MIN_PCT, Math.min(PIP_MAX_PCT, Math.round((contentW / dBounds.width) * 100)));
    const normX = (newX - dBounds.x) / Math.max(1, dBounds.width - newWidth);
    const normY = (newY - dBounds.y) / Math.max(1, dBounds.height - newHeight);

    pipState.pipSize = newPipSize;
    pipState.pipPosition = 'custom';
    pipState.normX = normX;
    pipState.normY = normY;

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pip:sizeAndPosChanged', { pipSize: newPipSize, normX, normY });
    }
});

ipcMain.on('pip:resizeEnd', () => {
    pipResizeSession = null;
});

ipcMain.on('pip:focusMain', () => {
    focusMainWindow();
});

ipcMain.on('pip:stopRecording', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pip:stopRecording');
    }
});

ipcMain.on('pip:togglePauseRecording', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pip:togglePauseRecording');
    }
});

// ==================== SYSTEM TRAY (MINIMIZE-TO-TRAY) ====================
function createTray() {
    if (appTray) return;
    try {
        const trayIconPath = path.join(__dirname, 'icon.ico');
        const trayIcon = fs.existsSync(trayIconPath)
            ? nativeImage.createFromPath(trayIconPath)
            : nativeImage.createFromPath(path.join(__dirname, 'icon.png'));

        appTray = new Tray(trayIcon);

        function updateTrayMenu() {
            const contextMenu = Menu.buildFromTemplate([
                {
                    label: 'Abrir EdmaCam Pro',
                    click: () => {
                        focusMainWindow();
                    }
                },
                {
                    label: '🎥 Filmora DirectShow: 60 FPS (En Vivo)',
                    enabled: false
                },
                { type: 'separator' },
                {
                    label: 'Minimizar en la bandeja del sistema',
                    click: () => {
                        if (mainWindow) mainWindow.hide();
                    }
                },
                {
                    label: 'Salir de EdmaCam Pro',
                    click: () => {
                        isQuitting = true;
                        app.quit();
                    }
                }
            ]);
            appTray.setContextMenu(contextMenu);
        }

        updateTrayMenu();
        appTray.setToolTip('EdmaCam Pro 3.5.0 - Cámara Virtual (En Vivo 60 FPS)');

        appTray.on('click', () => {
            focusMainWindow();
        });

        appTray.on('double-click', () => {
            focusMainWindow();
        });
    } catch (err) {
        console.error('Tray creation error:', err);
    }
}

// ==================== NATIVE WINDOW CONTROLS (STANDALONE DESKTOP) ====================
ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.minimize();
    }
    return true;
});

ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        return false;
    } else {
        mainWindow.maximize();
        return true;
    }
});

ipcMain.handle('window:close', () => {
    if (mainWindow) {
        mainWindow.hide();
    }
    return true;
});

ipcMain.handle('window:isMaximized', () => {
    return mainWindow ? mainWindow.isMaximized() : false;
});

// ==================== NATIVE IPC HANDLERS FOR FILE STORAGE ====================
ipcMain.handle('dialog:selectDirectory', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Seleccionar Carpeta para Guardar Fotos y Videos de EdmaCam Pro',
        properties: ['openDirectory', 'createDirectory']
    });
    if (!result.canceled && result.filePaths && result.filePaths.length > 0) {
        return result.filePaths[0];
    }
    return null;
});

ipcMain.handle('dialog:showSave', async (event, { defaultFilename, type }) => {
    const isVideo = type === 'video';
    const ext = isVideo ? 'mp4' : 'png';
    const filters = isVideo
        ? [{ name: 'Video MP4 (*.mp4)', extensions: ['mp4', 'webm'] }]
        : [{ name: 'Imágenes (*.png, *.jpg)', extensions: ['png', 'jpg'] }];

    const result = await dialog.showSaveDialog(mainWindow, {
        title: isVideo ? 'Guardar Grabación de EdmaCam Pro (MP4)' : 'Guardar Captura de EdmaCam Pro',
        defaultPath: defaultFilename || `EdmaCamPro_${Date.now()}.${ext}`,
        filters
    });
    if (!result.canceled && result.filePath) {
        return result.filePath;
    }
    return null;
});

ipcMain.handle('file:saveMedia', async (event, { filename, buffer, targetPath, customFolder }) => {
    try {
        let savePath = targetPath;
        if (!savePath) {
            const folder = customFolder || path.join(app.getPath('videos'), 'EdmaCam Pro');
            if (!fs.existsSync(folder)) {
                fs.mkdirSync(folder, { recursive: true });
            }
            savePath = path.join(folder, filename);
        }
        await fs.promises.writeFile(savePath, Buffer.from(buffer));
        return { success: true, filePath: savePath };
    } catch (err) {
        console.error('Error saving file:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('shell:openFolder', async (event, folderPath) => {
    if (folderPath && fs.existsSync(folderPath)) {
        await shell.openPath(folderPath);
        return true;
    }
    return false;
});

ipcMain.handle('shell:showItemInFolder', async (event, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
        return true;
    }
    return false;
});

ipcMain.handle('path:getDefaultStorage', () => {
    const defaultFolder = path.join(app.getPath('videos'), 'EdmaCam Pro');
    if (!fs.existsSync(defaultFolder)) {
        try { fs.mkdirSync(defaultFolder, { recursive: true }); } catch (_) { }
    }
    return defaultFolder;
});

ipcMain.handle('shell:openExternal', async (event, url) => {
    try {
        if (url) await shell.openExternal(url);
        return true;
    } catch (err) {
        console.error('Error opening external URL:', err);
        return false;
    }
});

// ==================== ANDROID ADB & MOBILE CAMERA BRIDGE ====================
function getAdbPath() {
    const sdkAdb = 'D:\\ANDROID_INSTALL\\sdk\\platform-tools\\adb.exe';
    if (fs.existsSync(sdkAdb)) return sdkAdb;
    const toolsAdb = getUnpackedPath('tools', 'adb', 'adb.exe');
    if (fs.existsSync(toolsAdb)) return toolsAdb;
    return 'adb';
}

ipcMain.handle('adb:checkDevices', async () => {
    return new Promise((resolve) => {
        const adbPath = getAdbPath();
        if (!fs.existsSync(adbPath)) {
            resolve({ devices: [] });
            return;
        }
        exec(`"${adbPath}" devices`, (err, stdout) => {
            if (err || !stdout) {
                resolve({ devices: [] });
                return;
            }
            const lines = stdout.split('\n').map(l => l.trim()).filter(Boolean);
            const devices = [];
            for (let i = 1; i < lines.length; i++) {
                const parts = lines[i].split(/\s+/);
                if (parts.length >= 2 && parts[1] === 'device') {
                    devices.push(parts[0]);
                }
            }
            resolve({ devices });
        });
    });
});

ipcMain.handle('mobile:setupUsbBridge', async () => {
    const adbPath = getAdbPath();
    if (!fs.existsSync(adbPath)) {
        return { success: false, error: 'adb.exe no encontrado', step: 'adb_missing' };
    }

    // Step 1: Check if any device is connected via USB
    const devices = await new Promise((resolve) => {
        exec(`"${adbPath}" devices`, { timeout: 8000 }, (err, stdout) => {
            if (err || !stdout) {
                resolve([]);
                return;
            }
            const lines = stdout.split('\n').map(l => l.trim()).filter(Boolean);
            const devs = [];
            for (let i = 1; i < lines.length; i++) {
                const parts = lines[i].split(/\s+/);
                if (parts.length >= 2) {
                    devs.push({ id: parts[0], state: parts[1] });
                }
            }
            resolve(devs);
        });
    });

    if (devices.length === 0) {
        return { success: false, error: 'No se detectó ningún teléfono por USB. Conecta el cable y activa Depuración USB.', step: 'no_device' };
    }

    const connectedDevice = devices.find(d => d.state === 'device');
    if (!connectedDevice) {
        const unauthorized = devices.find(d => d.state === 'unauthorized');
        if (unauthorized) {
            return { success: false, error: 'Teléfono detectado pero NO autorizado. Acepta el permiso de Depuración USB en la pantalla de tu celular.', step: 'unauthorized' };
        }
        return { success: false, error: 'Teléfono detectado pero en estado: ' + devices[0].state + '. Reconecta el cable USB.', step: 'bad_state' };
    }

    // Step 2: Remove any stale forward and create fresh ADB port-forwarding
    await new Promise((resolve) => {
        exec(`"${adbPath}" forward --remove tcp:8080`, { timeout: 4000 }, () => resolve());
    });

    const forwardResult = await new Promise((resolve) => {
        exec(`"${adbPath}" forward tcp:8080 tcp:8080`, { timeout: 6000 }, (err) => {
            if (err) {
                resolve({ success: false, error: err.message });
            } else {
                resolve({ success: true });
            }
        });
    });

    if (!forwardResult.success) {
        return { success: false, error: 'Error creando puente USB: ' + forwardResult.error, step: 'forward_failed' };
    }

    // Step 3: Try to launch EdmaCam Mobile on the phone if not already running
    await new Promise((resolve) => {
        exec(`"${adbPath}" shell am start -n com.edmacam.camera/.MainActivity`, { timeout: 6000 }, () => resolve());
    });

    // Step 4: Verify the APK HTTP server is responding through the USB tunnel
    const http = require('http');
    const apkAlive = await new Promise((resolve) => {
        const req = http.get('http://127.0.0.1:8080/status', { timeout: 3000 }, (res) => {
            let body = '';
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    resolve({ alive: true, info: json });
                } catch (_) {
                    resolve({ alive: true, info: null });
                }
            });
        });
        req.on('error', () => resolve({ alive: false }));
        req.on('timeout', () => { req.destroy(); resolve({ alive: false }); });
    });

    if (!apkAlive.alive) {
        // Give the app a moment to start then retry
        await new Promise(r => setTimeout(r, 2000));
        const retry = await new Promise((resolve) => {
            const req = http.get('http://127.0.0.1:8080/status', { timeout: 3000 }, (res) => {
                let body = '';
                res.on('data', (chunk) => { body += chunk; });
                res.on('end', () => resolve({ alive: true }));
            });
            req.on('error', () => resolve({ alive: false }));
            req.on('timeout', () => { req.destroy(); resolve({ alive: false }); });
        });

        if (!retry.alive) {
            return {
                success: false,
                error: 'Puente USB creado pero la app EdmaCam Mobile no responde. Abre la app en tu teléfono primero.',
                step: 'apk_not_responding',
                deviceConnected: true
            };
        }
    }

    return {
        success: true,
        url: 'http://localhost:8080/video',
        deviceId: connectedDevice.id,
        apkInfo: apkAlive.info,
        step: 'connected'
    };
});

ipcMain.handle('mobile:installApk', async () => {
    return new Promise((resolve) => {
        const adbPath = getAdbPath();
        const apkPath = getUnpackedPath('EdmaCamMobile.apk');
        if (!fs.existsSync(adbPath)) {
            resolve({ success: false, error: 'adb.exe no encontrado' });
            return;
        }
        if (!fs.existsSync(apkPath)) {
            resolve({ success: false, error: 'EdmaCamMobile.apk no encontrado' });
            return;
        }
        exec(`"${adbPath}" install -r "${apkPath}"`, (err, stdout) => {
            if (err) {
                resolve({ success: false, error: err.message });
                return;
            }
            // Auto start the app on phone
            exec(`"${adbPath}" shell am start -n com.edmacam.camera/.MainActivity`, () => {
                resolve({ success: true });
            });
        });
    });
});

ipcMain.handle('mobile:openApkFolder', async () => {
    const apkPath = getUnpackedPath('EdmaCamMobile.apk');
    if (fs.existsSync(apkPath)) {
        shell.showItemInFolder(apkPath);
        return { success: true };
    }
    return { success: false, error: 'Archivo no encontrado' };
});

// ==================== VIRTUAL CAMERA OUTPUT INTEGRATION (FOR FILMORA / ZOOM / MEET) ====================
let virtualCamProcess = null;

ipcMain.handle('virtualcam:installDriver', async () => {
    return new Promise((resolve) => {
        const batPath = getUnpackedPath('virtualcam', 'install_virtual_camera.bat');
        const dir = path.dirname(batPath);

        if (!fs.existsSync(batPath)) {
            resolve({ success: false, error: 'install_virtual_camera.bat no encontrado' });
            return;
        }

        const psCommand = `Start-Process -FilePath "${batPath}" -WorkingDirectory "${dir}" -Verb RunAs`;
        exec(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${psCommand}"`, (error) => {
            if (error) {
                console.error('VirtualCam install error:', error);
                resolve({ success: false, error: error.message });
            } else {
                resolve({ success: true });
            }
        });
    });
});

function startVirtualCamBridgeInternal() {
    if (virtualCamProcess) return Promise.resolve({ success: true, running: true });

    return new Promise((resolve) => {
        const scriptPath = getUnpackedPath('virtualcam_bridge.py');
        if (!fs.existsSync(scriptPath)) {
            resolve({ success: false, error: 'virtualcam_bridge.py no encontrado' });
            return;
        }

        const pythonCmd = getPythonCommand();
        console.log(`[VirtualCam Auto-Start] Iniciando puente con Python: ${pythonCmd}`);

        let resolved = false;

        try {
            virtualCamProcess = spawn(pythonCmd, ['-u', scriptPath], {
                cwd: path.dirname(scriptPath),
                stdio: ['ignore', 'pipe', 'pipe']
            });

            virtualCamProcess.on('error', (err) => {
                console.error('[VirtualCam Process Error]:', err);
                virtualCamProcess = null;
                if (!resolved) {
                    resolved = true;
                    resolve({
                        success: false,
                        error: `No se pudo iniciar Python (${pythonCmd}): ${err.message}.`
                    });
                }
            });

            virtualCamProcess.stdout.on('data', (data) => {
                console.log(`[VirtualCam stdout]: ${data}`);
            });

            virtualCamProcess.stderr.on('data', (data) => {
                console.error(`[VirtualCam stderr]: ${data}`);
            });

            virtualCamProcess.on('exit', (code) => {
                console.log(`[VirtualCam exited with code ${code}]`);
                virtualCamProcess = null;
            });

            setTimeout(() => {
                if (!resolved) {
                    resolved = true;
                    resolve({ success: true, running: true });
                }
            }, 500);

        } catch (err) {
            console.error('[VirtualCam Exception]:', err);
            virtualCamProcess = null;
            if (!resolved) {
                resolved = true;
                resolve({ success: false, error: err.message });
            }
        }
    });
}

ipcMain.handle('virtualcam:startBridge', async () => {
    return startVirtualCamBridgeInternal();
});

ipcMain.handle('virtualcam:stopBridge', async () => {
    if (virtualCamProcess) {
        try {
            virtualCamProcess.kill();
        } catch (_) { }
        virtualCamProcess = null;
    }
    return { success: true };
});

ipcMain.handle('virtualcam:status', async () => {
    return { running: Boolean(virtualCamProcess) };
});

// ==================== AUTO-DISCOVERY UDP ENGINE FOR MOBILE PHONE ====================
let discoverySocket = null;
let discoveryInterval = null;

function setupPhoneAutoDiscovery(win) {
    if (discoverySocket) return;
    try {
        discoverySocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

        discoverySocket.on('error', (err) => {
            console.warn('[UDP Auto-Discovery error]:', err.message);
        });

        discoverySocket.on('message', (msg, rinfo) => {
            try {
                const text = msg.toString();
                if (text.startsWith('EDMACAM_BEACON')) {
                    const parts = text.split('|');
                    const port = parts[1] || '8080';
                    const name = parts[2] || 'EdmaCam Celular';
                    const phoneIp = rinfo.address;
                    const streamUrl = `http://${phoneIp}:${port}/video`;

                    if (win && !win.isDestroyed()) {
                        win.webContents.send('mobile:phoneAutoDiscovered', {
                            ip: phoneIp,
                            port: port,
                            name: name,
                            url: streamUrl
                        });
                    }
                }
            } catch (_) {}
        });

        discoverySocket.bind(8889, () => {
            try { discoverySocket.setBroadcast(true); } catch (_) {}
            console.log('[Auto-Discovery] Escuchando beacons de EdmaCam Mobile en puerto UDP 8889...');
        });

        discoveryInterval = setInterval(() => {
            try {
                if (discoverySocket) {
                    const ping = Buffer.from('EDMACAM_PING');
                    discoverySocket.send(ping, 0, ping.length, 8889, '255.255.255.255');
                }
            } catch (_) {}
        }, 2000);
    } catch (e) {
        console.warn('[UDP Discovery Init Error]:', e);
    }
}

app.whenReady().then(() => {
    if (process.platform === 'win32') {
        try { app.setAppUserModelId('com.edma91a.edmacampro'); } catch (_) { }
    }
    try {
        powerSaveBlocker.start('prevent-app-suspension');
    } catch (_) { }

    createWindow();
    if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.setBackgroundThrottling(false);
    }
    // Auto-start virtual camera bridge seamlessly in the background for Filmora
    startVirtualCamBridgeInternal();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        } else {
            focusMainWindow();
        }
    });
});

app.on('before-quit', () => {
    isQuitting = true;
    if (pipVisibilityTimer) {
        clearTimeout(pipVisibilityTimer);
        pipVisibilityTimer = null;
    }
    if (pipWindow && !pipWindow.isDestroyed()) {
        try { pipWindow.destroy(); } catch (_) { }
        pipWindow = null;
    }
    if (appTray) {
        try { appTray.destroy(); } catch (_) { }
        appTray = null;
    }
    if (discoveryInterval) clearInterval(discoveryInterval);
    if (discoverySocket) {
        try { discoverySocket.close(); } catch (_) { }
        discoverySocket = null;
    }
    if (virtualCamProcess) {
        try { virtualCamProcess.kill(); } catch (_) { }
        virtualCamProcess = null;
    }
});

app.on('window-all-closed', () => {
    if (isQuitting && process.platform !== 'darwin') {
        app.quit();
    }
});
