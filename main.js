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

const { app, BaseWindow, BrowserWindow, session, desktopCapturer, ipcMain, shell, dialog, powerSaveBlocker, Tray, Menu, nativeImage, screen } = electron;
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { URL, fileURLToPath } = require('url');
const { spawn, execFile, execSync, execFileSync } = require('child_process');
const dgram = require('dgram');
const { finalizeRecordedVideoFile, mergeAndFinalizeMp4Segments } = require('./mp4Remuxer');

const bridgeAuthToken = crypto.randomBytes(24).toString('hex');
const ALLOWED_MEDIA_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.png', '.jpg', '.jpeg', '.webp']);
const approvedMediaDirs = new Set();
const approvedSaveTargets = new Set();

function getDefaultMediaDir() {
    return path.resolve(path.join(app.getPath('videos'), 'EdmaCam Pro'));
}

function isBlockedSystemDir(dirPath) {
    if (!dirPath || typeof dirPath !== 'string') return true;
    const resolved = path.resolve(dirPath).toLowerCase();
    const parsed = path.parse(resolved);
    if (resolved === parsed.root.toLowerCase()) return true;
    const blockedPrefixes = [
        process.env.SystemRoot,
        process.env.WINDIR,
        process.env.ProgramFiles,
        process.env['ProgramFiles(x86)'],
        process.env.ProgramData,
        __dirname
    ].filter(Boolean).map(p => path.resolve(p).toLowerCase());
    return blockedPrefixes.some(bp => resolved === bp || resolved.startsWith(bp + path.sep));
}

function registerApprovedMediaDir(dirPath) {
    if (!dirPath || typeof dirPath !== 'string') return null;
    const resolved = path.resolve(dirPath);
    if (isBlockedSystemDir(resolved)) return null;
    approvedMediaDirs.add(resolved);
    return resolved;
}

function isPathInsideDir(targetPath, baseDir) {
    if (!targetPath || !baseDir) return false;
    const resolvedTarget = path.resolve(targetPath);
    const resolvedBase = path.resolve(baseDir);
    const rel = path.relative(resolvedBase, resolvedTarget);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function sanitizeMediaFilename(name, fallbackExt = '.mp4') {
    const base = path.basename(String(name || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
    if (!base || base === '.' || base === '..') {
        return `EdmaCamPro_${Date.now()}${fallbackExt}`;
    }
    return base;
}

function isAllowedMediaFilePath(targetPath, extraDir = null) {
    if (!targetPath || typeof targetPath !== 'string') return false;
    const resolved = path.resolve(targetPath);
    const ext = path.extname(resolved).toLowerCase();
    if (!ALLOWED_MEDIA_EXTS.has(ext)) return false;
    if (approvedSaveTargets.has(resolved)) return true;
    approvedMediaDirs.add(getDefaultMediaDir());
    if (extraDir) registerApprovedMediaDir(extraDir);
    for (const dir of approvedMediaDirs) {
        if (isPathInsideDir(resolved, dir)) return true;
    }
    return false;
}

function isTrustedAppUrl(urlStr) {
    if (!urlStr || typeof urlStr !== 'string' || !urlStr.startsWith('file://')) return false;
    try {
        const localPath = path.resolve(fileURLToPath(urlStr));
        const appRoot = path.resolve(__dirname);
        const rel = path.relative(appRoot, localPath);
        return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
    } catch (_) {
        return false;
    }
}

function isAuthorizedIpcSender(event) {
    const frameUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
    return isTrustedAppUrl(frameUrl);
}

function isAllowedExternalUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
        const parsed = new URL(rawUrl);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (_) {
        return false;
    }
}

function sanitizeStreamUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        if (parsed.username || parsed.password) return null;
        return parsed.toString();
    } catch (_) {
        return null;
    }
}

let mainWindow = null;
let pipWindow = null;
let pipWindowReady = false;
let pipVisibilityTimer = null;
let lastNotifiedPipVisible = false;
let pipDragSession = null;
let pipResizeSession = null;
const extraPipWindows = new Map();
let extraPipDragSession = null;
let sceneMenuWindow = null;
let sceneMenuReady = false;
let sceneMenuDragSession = null;
let sceneMenuCustomPos = null; // { x, y }
let prompterWindow = null;
let prompterWindowReady = false;
let prompterDragSession = null;
let prompterResizeSession = null;
let prompterCustomBounds = null; // { x, y, width, height }
let floatingPrompterState = {
    active: false,
    playing: false,
    speed: 4,
    fontSize: 22,
    mirrored: false,
    text: '',
    scrollTop: 0,
    resetSeq: 0
};
let screenCropWindow = null;
let lastCapturedDisplayId = null;
let ringLightWindow = null;
let ringLightReady = false;
let ringLightState = { enabled: false, color: '#ffffff', intensity: 75, size: 68 };
let screenDrawWindow = null;
let screenCropInitPayload = {
    crop: { enabled: false, x: 0, y: 0, w: 1, h: 1 },
    workAreaNorm: { x: 0, y: 0, w: 1, h: 0.955 },
    displayBounds: null
};
let floatingSceneMenuState = {
    enabled: false,
    collapsed: false,
    scenes: [],
    activeSceneId: '',
    isRecording: false,
    isRecordingPaused: false,
    recordingElapsedMs: 0
};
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
    pipVoiceReactive: false,
    pipVoiceStyle: 'border',
    normX: null,
    normY: null,
    extraPips: []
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

// Helper to locate Python runtime for EdmaCam Pro output bridge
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
            execFileSync(cmd, args, {
                stdio: 'ignore',
                timeout: 4000,
                windowsHide: true,
                env: { ...process.env, PYTHONNOUSERSITE: '1' }
            });
            return true;
        } catch (_) {
            return false;
        }
    };

    // Prioritize self-contained bundled Python runtime (works on any PC with zero Python setup)
    const bundledPython = getUnpackedPath('tools', 'python_bridge', 'python.exe');
    if (app.isPackaged) {
        if (fs.existsSync(bundledPython)) return bundledPython;
        return bundledPython;
    }

    addCandidate(bundledPython);

    try {
        const out = execSync('where.exe python', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const lines = out.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (const line of lines) {
            if (!line.toLowerCase().includes('windowsapps')) {
                addCandidate(line);
            }
        }
    } catch (_) { }

    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
        addFromPythonDir(path.join(localAppData, 'Programs', 'Python'));
    }
    const programFiles = process.env.ProgramFiles;
    if (programFiles) {
        addFromPythonDir(path.join(programFiles, 'Python'));
    }

    addFromPythonDir('D:\\Dependencias');
    addCandidate('D:\\Dependencias\\Python312\\python.exe');

    for (const ver of ['313', '312', '311', '310', '39']) {
        addCandidate(`C:\\Python${ver}\\python.exe`);
    }

    if (localAppData) {
        addCandidate(path.join(localAppData, 'Programs', 'Python', 'Launcher', 'py.exe'));
    }
    const winDir = process.env.SYSTEMROOT || 'C:\\Windows';
    addCandidate(path.join(winDir, 'py.exe'));

    for (const cmd of candidates) {
        if (canRun(cmd, ['-c', 'import pyvirtualcam, websockets, numpy, PIL'])) {
            return cmd;
        }
    }

    for (const cmd of candidates) {
        if (canRun(cmd, ['-c', 'import websockets, numpy, PIL'])) {
            return cmd;
        }
    }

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
        title: 'EdmaCam Pro 3.7.6 - Next-Gen Broadcast & Camera Suite',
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

    // Automatically authorize camera, microphone, and screen-sharing permissions only for local app origin
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        if (!isTrustedAppUrl(webContents?.getURL?.() || '')) {
            return callback(false);
        }
        const allowedPermissions = [
            'media',
            'mediaKeySystem',
            'notifications',
            'midi',
            'screen',
            'pointerLock',
            'fullscreen'
        ];
        if (allowedPermissions.includes(permission)) {
            return callback(true);
        }
        callback(false);
    });

    session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
        const originUrl = requestingOrigin && requestingOrigin !== 'null'
            ? requestingOrigin
            : (webContents?.getURL?.() || '');
        if (!isTrustedAppUrl(originUrl)) return false;
        const allowed = new Set(['media', 'mediaKeySystem', 'notifications', 'midi', 'screen', 'pointerLock', 'fullscreen', 'clipboard-sanitized-write']);
        return allowed.has(permission);
    });

    // Screen sharing & system loopback audio handler for navigator.mediaDevices.getDisplayMedia()
    if (session.defaultSession.setDisplayMediaRequestHandler) {
        session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
            try {
                // Request only screen sources with zero-size thumbnails so Windows skips
                // enumerating & snapshotting every open desktop window (cuts ~2-4s latency).
                let sources = await desktopCapturer.getSources({
                    types: ['screen'],
                    thumbnailSize: { width: 0, height: 0 }
                });
                if (!sources || sources.length === 0) {
                    sources = await desktopCapturer.getSources({
                        types: ['window'],
                        thumbnailSize: { width: 0, height: 0 }
                    });
                }
                if (sources && sources.length > 0) {
                    const screenSource = sources.find(s => s.id && s.id.startsWith('screen:')) || sources[0];
                    lastCapturedDisplayId = screenSource.display_id || null;
                    callback({ video: screenSource, audio: 'loopback' });
                } else {
                    callback({});
                }
            } catch (err) {
                console.error('Error getting screen sources:', err);
                callback({});
            }
        });
    }

    // Open external links in default OS browser (HTTP/HTTPS only); deny all other popup windows
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (isAllowedExternalUrl(url)) {
            shell.openExternal(url);
        }
        return { action: 'deny' };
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
        syncFloatingSceneMenuWindow();
    });

    mainWindow.on('hide', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', true);
        }
        schedulePipVisibilityUpdate(0);
        syncFloatingSceneMenuWindow();
    });

    mainWindow.on('show', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', false);
        }
        syncMainWindowContentProtection();
        schedulePipVisibilityUpdate(0);
        syncFloatingSceneMenuWindow();
    });

    mainWindow.on('restore', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', false);
        }
        syncMainWindowContentProtection();
        schedulePipVisibilityUpdate(0);
        syncFloatingSceneMenuWindow();
    });

    mainWindow.on('blur', () => {
        schedulePipVisibilityUpdate(80);
    });

    mainWindow.on('focus', () => {
        syncMainWindowContentProtection();
        schedulePipVisibilityUpdate(0);
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
        lastMainContentProtection = null;
        if (pipWindow && !pipWindow.isDestroyed()) {
            try { pipWindow.destroy(); } catch (_) { }
            pipWindow = null;
        }
        for (const [id, entry] of extraPipWindows.entries()) {
            try { if (entry.win && !entry.win.isDestroyed()) entry.win.destroy(); } catch (_) { }
            extraPipWindows.delete(id);
        }
        if (prompterWindow && !prompterWindow.isDestroyed()) {
            try { prompterWindow.destroy(); } catch (_) { }
            prompterWindow = null;
        }
        if (ringLightWindow && !ringLightWindow.isDestroyed()) {
            try { ringLightWindow.destroy(); } catch (_) { }
            ringLightWindow = null;
        }
        if (screenDrawWindow && !screenDrawWindow.isDestroyed()) {
            try { screenDrawWindow.destroy(); } catch (_) { }
            screenDrawWindow = null;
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

function getPipShadowPad(cfg) {
    if (cfg && cfg.pipVoiceReactive && cfg.pipVoiceStyle && cfg.pipVoiceStyle !== 'border') {
        return 34;
    }
    return PIP_SHADOW_PAD;
}

function computePipBounds(cfg) {
    const display = getPipReferenceDisplay();
    const dBounds = display.bounds;
    const workArea = display.workArea || dBounds;
    const pipScale = Math.max(PIP_MIN_PCT, Math.min(PIP_MAX_PCT, Number(cfg.pipSize) || 28)) / 100;
    const contentW = Math.max(120, Math.round(dBounds.width * pipScale));
    const contentH = Math.round(contentW * getPipAspectRatio(cfg.pipShape));

    const pad = getPipShadowPad(cfg);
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

function ensureExtraPipWindow(cfg) {
    const id = cfg.id;
    let entry = extraPipWindows.get(id);
    if (entry && entry.win && !entry.win.isDestroyed()) {
        entry.cfg = { ...cfg };
        return entry;
    }

    const bounds = computePipBounds(cfg);
    const win = new BrowserWindow({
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

    try { win.setContentProtection(true); } catch (_) { }
    try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }

    win.loadFile(path.join(__dirname, 'pip.html'), { query: { id } }).catch((err) => {
        console.error('Failed to load extra pip.html:', err);
    });

    entry = { win, ready: false, cfg: { ...cfg }, customPos: null };
    extraPipWindows.set(id, entry);

    win.on('closed', () => {
        extraPipWindows.delete(id);
    });

    return entry;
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
    } else {
        if (pipWindow && !pipWindow.isDestroyed() && pipWindow.isVisible()) {
            pipWindow.hide();
        }
    }

    const extraList = Array.isArray(pipState.extraPips) ? pipState.extraPips : [];
    const activeExtraIds = new Set(extraList.map(ep => ep.id));
    for (const [id, entry] of extraPipWindows.entries()) {
        if (!activeExtraIds.has(id)) {
            try { if (entry.win && !entry.win.isDestroyed()) entry.win.destroy(); } catch (_) { }
            extraPipWindows.delete(id);
        }
    }

    const canShowExtras = Boolean(!isQuitting && !mainIsInForeground && (pipState.isScreenSharing || pipState.isRecording) && extraList.length > 0);
    let anyExtraShown = false;
    if (canShowExtras) {
        for (const ep of extraList) {
            const mergedCfg = {
                ...ep,
                isExtra: true,
                isRecording: Boolean(pipState.isRecording),
                isRecordingPaused: Boolean(pipState.isRecordingPaused)
            };
            if (mergedCfg.pipPosition === 'custom' && entryHasCustomPos(ep.id, mergedCfg)) {
                const stored = extraPipWindows.get(ep.id)?.customPos;
                if (stored) {
                    mergedCfg.normX = stored.normX;
                    mergedCfg.normY = stored.normY;
                }
            }
            const entry = ensureExtraPipWindow(mergedCfg);
            entry.cfg = mergedCfg;
            if (!extraPipDragSession || extraPipDragSession.id !== ep.id) {
                const targetBounds = computePipBounds(mergedCfg);
                const cur = entry.win.getBounds();
                if (
                    cur.x !== targetBounds.x ||
                    cur.y !== targetBounds.y ||
                    cur.width !== targetBounds.width ||
                    cur.height !== targetBounds.height
                ) {
                    entry.win.setBounds(targetBounds);
                }
            }
            if (!entry.win.isVisible()) {
                entry.win.showInactive();
                try { entry.win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
            }
            try { entry.win.setContentProtection(true); } catch (_) { }
            if (entry.ready) {
                entry.win.webContents.send('pip:config', mergedCfg);
            }
            anyExtraShown = true;
        }
    } else {
        for (const entry of extraPipWindows.values()) {
            if (entry.win && !entry.win.isDestroyed() && entry.win.isVisible()) {
                entry.win.hide();
            }
        }
    }

    notifyPipVisibility(shouldShow || anyExtraShown);
    syncFloatingPrompterWindow();
}

function entryHasCustomPos(id, cfg) {
    if (typeof cfg.normX === 'number' && typeof cfg.normY === 'number') return true;
    const entry = extraPipWindows.get(id);
    return Boolean(entry && entry.customPos);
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

ipcMain.on('pip:ready', (event, pipId = '') => {
    if (pipId) {
        const entry = extraPipWindows.get(pipId);
        if (entry && entry.win && !entry.win.isDestroyed()) {
            entry.ready = true;
            try { entry.win.setContentProtection(true); } catch (_) { }
            entry.win.webContents.send('pip:config', entry.cfg);
        }
        return;
    }
    pipWindowReady = true;
    if (pipWindow && !pipWindow.isDestroyed()) {
        try { pipWindow.setContentProtection(true); } catch (_) { }
    }
    syncPipBoundsAndConfig();
});

let lastMainContentProtection = null;
function syncMainWindowContentProtection() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    // Only exclude EdmaCam's main window from DWM capture while desktop/screen sharing is active;
    // setting WDA_EXCLUDEFROMCAPTURE during normal camera-only recording disables Windows 11 hardware flip/MPO!
    const hideMainFromCapture = Boolean(pipState.isScreenSharing);
    if (lastMainContentProtection === hideMainFromCapture) return;
    lastMainContentProtection = hideMainFromCapture;
    try {
        mainWindow.setContentProtection(hideMainFromCapture);
    } catch (_) { }
}

ipcMain.on('pip:updateState', (event, nextState) => {
    if (!nextState || typeof nextState !== 'object') return;
    pipState = { ...pipState, ...nextState };
    syncMainWindowContentProtection();
    if (!pipState.active && (!Array.isArray(pipState.extraPips) || pipState.extraPips.length === 0)) {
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

ipcMain.on('pip:extraFrame', (event, payload) => {
    if (!payload || !payload.id || !payload.buffer) return;
    const entry = extraPipWindows.get(payload.id);
    if (entry && entry.win && !entry.win.isDestroyed() && entry.ready && entry.win.isVisible()) {
        entry.win.webContents.send('pip:frame', payload.buffer);
    }
});

ipcMain.on('pip:voiceData', (event, voiceData) => {
    if (pipWindow && !pipWindow.isDestroyed() && pipWindowReady && pipWindow.isVisible()) {
        pipWindow.webContents.send('pip:voiceData', voiceData);
    }
    for (const entry of extraPipWindows.values()) {
        if (entry.win && !entry.win.isDestroyed() && entry.ready && entry.win.isVisible()) {
            entry.win.webContents.send('pip:voiceData', voiceData);
        }
    }
});

ipcMain.on('pip:dragStart', (event, pipId = '') => {
    if (pipId) {
        const entry = extraPipWindows.get(pipId);
        if (!entry || !entry.win || entry.win.isDestroyed()) return;
        const cursor = screen.getCursorScreenPoint();
        const bounds = entry.win.getBounds();
        extraPipDragSession = {
            id: pipId,
            startCursorX: cursor.x,
            startCursorY: cursor.y,
            startWinX: bounds.x,
            startWinY: bounds.y,
            width: bounds.width,
            height: bounds.height
        };
        return;
    }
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

ipcMain.on('pip:dragMove', (event, pipId = '') => {
    if (pipId) {
        if (!extraPipDragSession || extraPipDragSession.id !== pipId) return;
        const entry = extraPipWindows.get(pipId);
        if (!entry || !entry.win || entry.win.isDestroyed()) return;
        const cursor = screen.getCursorScreenPoint();
        const targetX = extraPipDragSession.startWinX + (cursor.x - extraPipDragSession.startCursorX);
        const targetY = extraPipDragSession.startWinY + (cursor.y - extraPipDragSession.startCursorY);
        const display = screen.getDisplayNearestPoint({ x: cursor.x, y: cursor.y });
        const dBounds = display.bounds;

        const clampedX = Math.max(dBounds.x, Math.min(dBounds.x + dBounds.width - extraPipDragSession.width, targetX));
        const clampedY = Math.max(dBounds.y, Math.min(dBounds.y + dBounds.height - extraPipDragSession.height, targetY));

        entry.win.setBounds({
            x: clampedX,
            y: clampedY,
            width: extraPipDragSession.width,
            height: extraPipDragSession.height
        });

        const normX = (clampedX - dBounds.x) / Math.max(1, dBounds.width - extraPipDragSession.width);
        const normY = (clampedY - dBounds.y) / Math.max(1, dBounds.height - extraPipDragSession.height);
        entry.customPos = { normX, normY };
        entry.cfg.pipPosition = 'custom';
        entry.cfg.normX = normX;
        entry.cfg.normY = normY;

        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('pip:extraPositionChanged', { id: pipId, normX, normY });
        }
        return;
    }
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

ipcMain.on('pip:dragEnd', (event, pipId = '') => {
    if (pipId) {
        if (extraPipDragSession && extraPipDragSession.id === pipId) {
            extraPipDragSession = null;
        }
        return;
    }
    pipDragSession = null;
});

ipcMain.on('pip:resizeStart', (event, corner = 'se') => {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    const pad = getPipShadowPad(pipState);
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
    const pad = getPipShadowPad(pipState);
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

ipcMain.on('sceneMenu:startRecording', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sceneMenu:startRecording');
    }
});

// ==================== FLOATING SCENE MENU WINDOW (HIDDEN FROM RECORDING) ====================
function computeSceneMenuBounds() {
    const display = (mainWindow && !mainWindow.isDestroyed())
        ? screen.getDisplayMatching(mainWindow.getBounds())
        : screen.getPrimaryDisplay();
    const workArea = display.workArea || display.bounds;
    const isCollapsed = Boolean(floatingSceneMenuState.collapsed);
    const count = Math.max(1, (floatingSceneMenuState.scenes || []).length);
    const width = isCollapsed
        ? Math.min(545, workArea.width - 32)
        : Math.min(Math.max(820, Math.min(960, count * 145 + 340)), workArea.width - 32);
    const height = isCollapsed ? 52 : (count > 4 ? 124 : 96);

    let x = workArea.x + Math.round((workArea.width - width) / 2);
    let y = workArea.y + 14;
    if (sceneMenuCustomPos) {
        x = Math.max(workArea.x, Math.min(workArea.x + workArea.width - width, sceneMenuCustomPos.x));
        y = Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, sceneMenuCustomPos.y));
    }
    return { x, y, width, height };
}

function ensureSceneMenuWindow() {
    if (sceneMenuWindow && !sceneMenuWindow.isDestroyed()) return sceneMenuWindow;
    const bounds = computeSceneMenuBounds();
    sceneMenuReady = false;
    sceneMenuWindow = new BrowserWindow({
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

    try { sceneMenuWindow.setContentProtection(true); } catch (_) { }
    try { sceneMenuWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { sceneMenuWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }

    sceneMenuWindow.loadFile(path.join(__dirname, 'scene_menu.html')).catch((err) => {
        console.error('Failed to load scene_menu.html:', err);
    });

    sceneMenuWindow.on('closed', () => {
        sceneMenuWindow = null;
        sceneMenuReady = false;
        sceneMenuDragSession = null;
    });

    return sceneMenuWindow;
}

function syncFloatingSceneMenuWindow() {
    const mainIsMinimizedOrHidden = Boolean(
        mainWindow &&
        !mainWindow.isDestroyed() &&
        (!mainWindow.isVisible() || mainWindow.isMinimized())
    );
    if (isQuitting || !floatingSceneMenuState.enabled || !mainIsMinimizedOrHidden) {
        if (sceneMenuWindow && !sceneMenuWindow.isDestroyed() && sceneMenuWindow.isVisible()) {
            sceneMenuWindow.hide();
        }
        return;
    }

    const win = ensureSceneMenuWindow();
    if (!sceneMenuDragSession) {
        const bounds = computeSceneMenuBounds();
        const cur = win.getBounds();
        if (cur.width !== bounds.width || cur.height !== bounds.height || !sceneMenuCustomPos) {
            win.setBounds(bounds);
        }
    }
    if (!win.isVisible()) {
        win.showInactive();
        try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    }
    try { win.setContentProtection(true); } catch (_) { }
    if (sceneMenuReady) {
        win.webContents.send('sceneMenu:updateState', floatingSceneMenuState);
    }
}

let lastSceneMicPayload = { level: 0, muted: false, active: false };
let lastSceneSystemPayload = { status: 'off', level: 0, recording: false };
ipcMain.on('sceneMenu:ready', () => {
    sceneMenuReady = true;
    if (sceneMenuWindow && !sceneMenuWindow.isDestroyed()) {
        try { sceneMenuWindow.setContentProtection(true); } catch (_) { }
        sceneMenuWindow.webContents.send('sceneMenu:updateState', floatingSceneMenuState);
        sceneMenuWindow.webContents.send('sceneMenu:micLevel', lastSceneMicPayload);
        sceneMenuWindow.webContents.send('sceneMenu:systemLevel', lastSceneSystemPayload);
    }
});

ipcMain.on('sceneMenu:updateState', (event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    floatingSceneMenuState = { ...floatingSceneMenuState, ...payload };
    syncFloatingSceneMenuWindow();
});

ipcMain.on('sceneMenu:micLevel', (event, payload) => {
    if (payload && typeof payload === 'object') {
        lastSceneMicPayload = payload;
    }
    if (!floatingSceneMenuState.enabled || !sceneMenuReady || !sceneMenuWindow || sceneMenuWindow.isDestroyed() || !sceneMenuWindow.isVisible()) {
        return;
    }
    sceneMenuWindow.webContents.send('sceneMenu:micLevel', lastSceneMicPayload);
});

ipcMain.on('sceneMenu:systemLevel', (event, payload) => {
    if (payload && typeof payload === 'object') {
        lastSceneSystemPayload = payload;
    }
    if (!floatingSceneMenuState.enabled || !sceneMenuReady || !sceneMenuWindow || sceneMenuWindow.isDestroyed() || !sceneMenuWindow.isVisible()) {
        return;
    }
    sceneMenuWindow.webContents.send('sceneMenu:systemLevel', lastSceneSystemPayload);
});

ipcMain.on('sceneMenu:toggleMicMute', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sceneMenu:toggleMicMute');
    }
});

ipcMain.on('sceneMenu:toggleSystemAudio', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sceneMenu:toggleSystemAudio');
    }
});

ipcMain.on('sceneMenu:selectScene', (event, sceneId) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sceneMenu:selectScene', sceneId);
    }
});

ipcMain.on('sceneMenu:close', () => {
    floatingSceneMenuState.enabled = false;
    syncFloatingSceneMenuWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sceneMenu:closed');
    }
});

ipcMain.on('sceneMenu:toggleCollapse', (event, forceVal) => {
    floatingSceneMenuState.collapsed = typeof forceVal === 'boolean'
        ? forceVal
        : !Boolean(floatingSceneMenuState.collapsed);
    syncFloatingSceneMenuWindow();
});

ipcMain.on('sceneMenu:dragStart', () => {
    if (!sceneMenuWindow || sceneMenuWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = sceneMenuWindow.getBounds();
    sceneMenuDragSession = {
        startCursorX: cursor.x,
        startCursorY: cursor.y,
        startWinX: bounds.x,
        startWinY: bounds.y,
        width: bounds.width,
        height: bounds.height
    };
});

ipcMain.on('sceneMenu:dragMove', () => {
    if (!sceneMenuDragSession || !sceneMenuWindow || sceneMenuWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const targetX = sceneMenuDragSession.startWinX + (cursor.x - sceneMenuDragSession.startCursorX);
    const targetY = sceneMenuDragSession.startWinY + (cursor.y - sceneMenuDragSession.startCursorY);
    const display = screen.getDisplayNearestPoint({ x: cursor.x, y: cursor.y });
    const dBounds = display.bounds;

    const clampedX = Math.max(dBounds.x, Math.min(dBounds.x + dBounds.width - sceneMenuDragSession.width, targetX));
    const clampedY = Math.max(dBounds.y, Math.min(dBounds.y + dBounds.height - sceneMenuDragSession.height, targetY));

    sceneMenuCustomPos = { x: clampedX, y: clampedY };
    sceneMenuWindow.setBounds({
        x: clampedX,
        y: clampedY,
        width: sceneMenuDragSession.width,
        height: sceneMenuDragSession.height
    });
});

ipcMain.on('sceneMenu:dragEnd', () => {
    sceneMenuDragSession = null;
});

// ==================== FLOATING TELEPROMPTER WINDOW (HIDDEN FROM RECORDING) ====================
function computePrompterBounds() {
    const display = (mainWindow && !mainWindow.isDestroyed())
        ? screen.getDisplayMatching(mainWindow.getBounds())
        : screen.getPrimaryDisplay();
    const workArea = display.workArea || display.bounds;

    if (prompterCustomBounds) {
        const w = Math.max(320, Math.min(workArea.width - 24, Math.round(prompterCustomBounds.width || 560)));
        const h = Math.max(135, Math.min(workArea.height - 24, Math.round(prompterCustomBounds.height || 210)));
        const x = Math.max(workArea.x, Math.min(workArea.x + workArea.width - w, Math.round(prompterCustomBounds.x ?? workArea.x)));
        const y = Math.max(workArea.y, Math.min(workArea.y + workArea.height - h, Math.round(prompterCustomBounds.y ?? workArea.y)));
        return { x, y, width: w, height: h };
    }

    const width = Math.min(620, Math.max(360, workArea.width - 48));
    const height = Math.min(220, Math.max(150, Math.round(workArea.height * 0.24)));
    const x = workArea.x + Math.round((workArea.width - width) / 2);
    const y = workArea.y + 72;
    return { x, y, width, height };
}

function ensurePrompterWindow() {
    if (prompterWindow && !prompterWindow.isDestroyed()) return prompterWindow;
    const bounds = computePrompterBounds();
    prompterWindowReady = false;
    prompterWindow = new BrowserWindow({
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

    try { prompterWindow.setContentProtection(true); } catch (_) { }
    try { prompterWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { prompterWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }

    prompterWindow.loadFile(path.join(__dirname, 'prompter.html')).catch((err) => {
        console.error('Failed to load prompter.html:', err);
    });

    prompterWindow.on('closed', () => {
        prompterWindow = null;
        prompterWindowReady = false;
        prompterDragSession = null;
        prompterResizeSession = null;
    });

    return prompterWindow;
}

function syncFloatingPrompterWindow() {
    const mainIsInForeground = Boolean(
        mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.isVisible() &&
        !mainWindow.isMinimized() &&
        mainWindow.isFocused()
    );
    const shouldShow = Boolean(!isQuitting && floatingPrompterState.active && !mainIsInForeground);

    if (!shouldShow) {
        if (prompterWindow && !prompterWindow.isDestroyed() && prompterWindow.isVisible()) {
            prompterWindow.hide();
        }
        return;
    }

    const win = ensurePrompterWindow();
    if (!prompterDragSession && !prompterResizeSession && !prompterCustomBounds) {
        const bounds = computePrompterBounds();
        const cur = win.getBounds();
        if (cur.width !== bounds.width || cur.height !== bounds.height) {
            win.setBounds(bounds);
        }
    }
    if (!win.isVisible()) {
        win.showInactive();
        try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    }
    try { win.setContentProtection(true); } catch (_) { }
    if (prompterWindowReady) {
        win.webContents.send('prompter:state', floatingPrompterState);
    }
}

ipcMain.on('prompter:ready', () => {
    prompterWindowReady = true;
    if (prompterWindow && !prompterWindow.isDestroyed()) {
        try { prompterWindow.setContentProtection(true); } catch (_) { }
        prompterWindow.webContents.send('prompter:state', floatingPrompterState);
    }
});

ipcMain.on('prompter:updateState', (event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    floatingPrompterState = { ...floatingPrompterState, ...payload };
    syncFloatingPrompterWindow();
});

ipcMain.on('prompter:actionFromWindow', (event, action) => {
    if (!action || typeof action !== 'object') return;
    if (action.type === 'close') {
        floatingPrompterState.active = false;
        syncFloatingPrompterWindow();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('prompter:action', action);
    }
});

ipcMain.on('prompter:dragStart', () => {
    if (!prompterWindow || prompterWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = prompterWindow.getBounds();
    prompterDragSession = {
        startCursorX: cursor.x,
        startCursorY: cursor.y,
        startWinX: bounds.x,
        startWinY: bounds.y,
        width: bounds.width,
        height: bounds.height
    };
});

ipcMain.on('prompter:dragMove', () => {
    if (!prompterDragSession || !prompterWindow || prompterWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const targetX = prompterDragSession.startWinX + (cursor.x - prompterDragSession.startCursorX);
    const targetY = prompterDragSession.startWinY + (cursor.y - prompterDragSession.startCursorY);
    const display = screen.getDisplayNearestPoint({ x: cursor.x, y: cursor.y });
    const dBounds = display.bounds;

    const clampedX = Math.max(dBounds.x, Math.min(dBounds.x + dBounds.width - prompterDragSession.width, targetX));
    const clampedY = Math.max(dBounds.y, Math.min(dBounds.y + dBounds.height - prompterDragSession.height, targetY));

    prompterCustomBounds = {
        x: clampedX,
        y: clampedY,
        width: prompterDragSession.width,
        height: prompterDragSession.height
    };
    prompterWindow.setBounds(prompterCustomBounds);
});

ipcMain.on('prompter:dragEnd', () => {
    prompterDragSession = null;
});

ipcMain.on('prompter:resizeStart', () => {
    if (!prompterWindow || prompterWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = prompterWindow.getBounds();
    prompterResizeSession = {
        startCursorX: cursor.x,
        startCursorY: cursor.y,
        x: bounds.x,
        y: bounds.y,
        startWidth: bounds.width,
        startHeight: bounds.height
    };
});

ipcMain.on('prompter:resizeMove', () => {
    if (!prompterResizeSession || !prompterWindow || prompterWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint({ x: cursor.x, y: cursor.y });
    const dBounds = display.workArea || display.bounds;
    const maxW = Math.max(320, dBounds.x + dBounds.width - prompterResizeSession.x - 8);
    const maxH = Math.max(135, dBounds.y + dBounds.height - prompterResizeSession.y - 8);
    const nextW = Math.max(320, Math.min(maxW, prompterResizeSession.startWidth + (cursor.x - prompterResizeSession.startCursorX)));
    const nextH = Math.max(135, Math.min(maxH, prompterResizeSession.startHeight + (cursor.y - prompterResizeSession.startCursorY)));

    prompterCustomBounds = {
        x: prompterResizeSession.x,
        y: prompterResizeSession.y,
        width: nextW,
        height: nextH
    };
    prompterWindow.setBounds(prompterCustomBounds);
});

ipcMain.on('prompter:resizeEnd', () => {
    prompterResizeSession = null;
});

// ==================== SCREEN SAFE ZONE CROP OVERLAY ====================
function getScreenCropTargetDisplay() {
    if (lastCapturedDisplayId) {
        const matched = screen.getAllDisplays().find(d => String(d.id) === String(lastCapturedDisplayId));
        if (matched) return matched;
    }
    if (screen.getAllDisplays().length === 1) {
        return screen.getPrimaryDisplay();
    }
    return getPipReferenceDisplay();
}

function getScreenWorkAreaNormalized() {
    const display = getScreenCropTargetDisplay();
    const b = display.bounds;
    const wa = display.workArea || b;
    return {
        x: Number(((wa.x - b.x) / Math.max(1, b.width)).toFixed(4)),
        y: Number(((wa.y - b.y) / Math.max(1, b.height)).toFixed(4)),
        w: Number((wa.width / Math.max(1, b.width)).toFixed(4)),
        h: Number((wa.height / Math.max(1, b.height)).toFixed(4))
    };
}

function showAndAlignScreenCropWindow(b) {
    if (!screenCropWindow || screenCropWindow.isDestroyed()) return;
    try { screenCropWindow.setContentProtection(true); } catch (_) { }
    try { screenCropWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    screenCropWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
    screenCropWindow.show();
    // Re-apply full display bounds after show() so Windows 11 doesn't clamp height to taskbar workArea
    screenCropWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
    try { screenCropWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    screenCropWindow.focus();
}

function openScreenCropWindow(currentCrop) {
    const display = getScreenCropTargetDisplay();
    const b = display.bounds;
    screenCropInitPayload = {
        crop: currentCrop && typeof currentCrop === 'object'
            ? {
                enabled: Boolean(currentCrop.enabled),
                x: Number(currentCrop.x) || 0,
                y: Number(currentCrop.y) || 0,
                w: Number(currentCrop.w) || 1,
                h: Number(currentCrop.h) || 1
            }
            : { enabled: false, x: 0, y: 0, w: 1, h: 1 },
        workAreaNorm: getScreenWorkAreaNormalized(),
        displayBounds: { x: b.x, y: b.y, width: b.width, height: b.height }
    };

    if (screenCropWindow && !screenCropWindow.isDestroyed()) {
        showAndAlignScreenCropWindow(b);
        screenCropWindow.webContents.send('screenCrop:init', screenCropInitPayload);
        return;
    }

    screenCropWindow = new BrowserWindow({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        icon: getAppIconPath(),
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        enableLargerThanScreen: true,
        fullscreenable: true,
        show: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    try { screenCropWindow.setContentProtection(true); } catch (_) { }
    try { screenCropWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { screenCropWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }

    screenCropWindow.loadFile(path.join(__dirname, 'screen_crop.html')).catch((err) => {
        console.error('Failed to load screen_crop.html:', err);
    });

    syncCropDimWindows();

    screenCropWindow.on('closed', () => {
        screenCropWindow = null;
        syncCropDimWindows();
    });
}

ipcMain.handle('screenCrop:getWorkAreaNorm', () => {
    return getScreenWorkAreaNormalized();
});

ipcMain.on('screenCrop:open', (event, currentCrop) => {
    openScreenCropWindow(currentCrop);
});

ipcMain.on('screenCrop:requestOpenFromChild', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('screenCrop:openRequested');
    } else {
        openScreenCropWindow(screenCropInitPayload.crop);
    }
});

ipcMain.on('screenCrop:ready', () => {
    if (screenCropWindow && !screenCropWindow.isDestroyed()) {
        const display = getScreenCropTargetDisplay();
        const b = display.bounds;
        screenCropInitPayload.displayBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
        screenCropInitPayload.workAreaNorm = getScreenWorkAreaNormalized();
        showAndAlignScreenCropWindow(b);
        screenCropWindow.webContents.send('screenCrop:init', screenCropInitPayload);
    }
});

ipcMain.on('screenCrop:preview', (event, rect) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('screenCrop:updated', rect);
    }
});

ipcMain.on('screenCrop:apply', (event, rect) => {
    if (rect && typeof rect === 'object') {
        screenCropInitPayload.crop = rect;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('screenCrop:updated', rect);
    }
    if (screenCropWindow && !screenCropWindow.isDestroyed()) {
        screenCropWindow.close();
    }
});

ipcMain.on('screenCrop:close', () => {
    if (screenCropWindow && !screenCropWindow.isDestroyed()) {
        screenCropWindow.close();
    }
});

// ==================== UNRECORDED AREA DIM (CLICK-THROUGH, HIDDEN FROM RECORDING) ====================
// Plain BaseWindow strips cover only what the safe zone leaves out: no renderer process, no per-frame
// work, and nothing on top of the recorded area. The taskbar gets its own strips because Windows
// raises it above other topmost windows whenever it is clicked, so those are re-raised on a timer.
const CROP_DIM_OPACITY = 0.45;
const CROP_DIM_TASKBAR_RAISE_MS = 1500;
let cropDimState = { active: false, crop: null };
let cropDimTaskbarTimer = null;
const cropDimWindows = { desktop: [], taskbar: [] };

function subtractRect(area, hole) {
    const right = area.x + area.width;
    const bottom = area.y + area.height;
    const x1 = Math.min(right, Math.max(area.x, hole.x));
    const y1 = Math.min(bottom, Math.max(area.y, hole.y));
    const x2 = Math.min(right, Math.max(area.x, hole.x + hole.width));
    const y2 = Math.min(bottom, Math.max(area.y, hole.y + hole.height));
    if (x2 <= x1 || y2 <= y1) return area.width > 0 && area.height > 0 ? [{ ...area }] : [];
    return [
        { x: area.x, y: area.y, width: area.width, height: y1 - area.y },
        { x: area.x, y: y2, width: area.width, height: bottom - y2 },
        { x: area.x, y: y1, width: x1 - area.x, height: y2 - y1 },
        { x: x2, y: y1, width: right - x2, height: y2 - y1 }
    ].filter(r => r.width >= 4 && r.height >= 4); // thinner slivers are only crop rounding
}

function getCropDimRects(display, crop) {
    const b = display.bounds;
    const x = b.x + Math.round(crop.x * b.width);
    const y = b.y + Math.round(crop.y * b.height);
    const recorded = {
        x,
        y,
        width: b.x + Math.round((crop.x + crop.w) * b.width) - x,
        height: b.y + Math.round((crop.y + crop.h) * b.height) - y
    };
    const workArea = display.workArea || b;
    return {
        desktop: subtractRect(workArea, recorded),
        taskbar: subtractRect(b, workArea).flatMap(r => subtractRect(r, recorded))
    };
}

function createCropDimWindow(rect) {
    const win = new BaseWindow({
        ...rect,
        frame: false,
        thickFrame: false,
        hasShadow: false,
        backgroundColor: '#020617',
        opacity: CROP_DIM_OPACITY,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        focusable: false,
        enableLargerThanScreen: true,
        show: false
    });
    win.setIgnoreMouseEvents(true);
    win.setContentProtection(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    return win;
}

/** Returns true when a strip became visible, which puts it above the other topmost windows. */
function placeCropDimStrips(windows, rects) {
    let shown = false;
    rects.forEach((rect, i) => {
        if (!windows[i] || windows[i].isDestroyed()) windows[i] = createCropDimWindow(rect);
        const win = windows[i];
        win.setBounds(rect);
        if (!win.isVisible()) {
            win.showInactive();
            // Same as the other overlays: bounds and capture exclusion are re-applied after show()
            win.setBounds(rect);
            win.setContentProtection(true);
            shown = true;
        }
    });
    windows.slice(rects.length).forEach((win) => {
        if (!win.isDestroyed() && win.isVisible()) win.hide();
    });
    return shown;
}

function raiseCropDimTaskbarStrips() {
    cropDimWindows.taskbar.forEach((win) => {
        if (!win.isDestroyed() && win.isVisible()) win.moveTop();
    });
}

function syncCropDimWindows() {
    const editorOpen = Boolean(screenCropWindow && !screenCropWindow.isDestroyed());
    const visible = Boolean(!isQuitting && cropDimState.active && cropDimState.crop && !editorOpen);
    const rects = visible
        ? getCropDimRects(getScreenCropTargetDisplay(), cropDimState.crop)
        : { desktop: [], taskbar: [] };

    const shownDesktop = placeCropDimStrips(cropDimWindows.desktop, rects.desktop);
    const shownTaskbar = placeCropDimStrips(cropDimWindows.taskbar, rects.taskbar);
    if (shownDesktop || shownTaskbar) {
        // Keep EdmaCam's own floating windows readable above the dim
        const floating = [pipWindow, sceneMenuWindow, prompterWindow, ...[...extraPipWindows.values()].map(e => e.win)];
        floating.forEach((win) => {
            if (win && !win.isDestroyed() && win.isVisible()) win.moveTop();
        });
    }

    if (rects.taskbar.length > 0 && !cropDimTaskbarTimer) {
        cropDimTaskbarTimer = setInterval(raiseCropDimTaskbarStrips, CROP_DIM_TASKBAR_RAISE_MS);
    } else if (rects.taskbar.length === 0 && cropDimTaskbarTimer) {
        clearInterval(cropDimTaskbarTimer);
        cropDimTaskbarTimer = null;
    }
}

function destroyCropDimWindows() {
    clearInterval(cropDimTaskbarTimer);
    cropDimTaskbarTimer = null;
    [...cropDimWindows.desktop, ...cropDimWindows.taskbar].forEach((win) => {
        if (!win.isDestroyed()) win.destroy();
    });
    cropDimWindows.desktop = [];
    cropDimWindows.taskbar = [];
}

ipcMain.on('cropDim:updateState', (event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const c = payload.crop;
    const validCrop = Boolean(c && [c.x, c.y, c.w, c.h].every(Number.isFinite));
    cropDimState = { active: Boolean(payload.active && validCrop), crop: validCrop ? c : null };
    syncCropDimWindows();
});

// ==================== SCREEN RING LIGHT OVERLAY (CLICK-THROUGH, HIDDEN FROM RECORDING) ====================
function ensureRingLightWindow() {
    if (ringLightWindow && !ringLightWindow.isDestroyed()) return ringLightWindow;
    const display = (mainWindow && !mainWindow.isDestroyed())
        ? screen.getDisplayMatching(mainWindow.getBounds())
        : screen.getPrimaryDisplay();
    const b = display.workArea || display.bounds;
    ringLightReady = false;
    ringLightWindow = new BrowserWindow({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        icon: getAppIconPath(),
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        focusable: false,
        enableLargerThanScreen: true,
        fullscreenable: true,
        show: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            preload: path.join(__dirname, 'preload.js')
        }
    });
    try { ringLightWindow.setIgnoreMouseEvents(true, { forward: true }); } catch (_) { }
    try { ringLightWindow.setContentProtection(true); } catch (_) { }
    try { ringLightWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { ringLightWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }
    ringLightWindow.loadFile(path.join(__dirname, 'ringlight.html')).catch((err) => {
        console.error('Failed to load ringlight.html:', err);
    });
    ringLightWindow.on('closed', () => {
        ringLightWindow = null;
        ringLightReady = false;
    });
    return ringLightWindow;
}

function syncRingLightWindow() {
    if (isQuitting || !ringLightState.enabled) {
        if (ringLightWindow && !ringLightWindow.isDestroyed() && ringLightWindow.isVisible()) {
            ringLightWindow.hide();
        }
        return;
    }
    const win = ensureRingLightWindow();
    const display = (mainWindow && !mainWindow.isDestroyed())
        ? screen.getDisplayMatching(mainWindow.getBounds())
        : screen.getPrimaryDisplay();
    const b = display.workArea || display.bounds;
    win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
    if (!win.isVisible()) {
        win.showInactive();
        win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    }
    try { win.setIgnoreMouseEvents(true, { forward: true }); } catch (_) { }
    try { win.setContentProtection(true); } catch (_) { }
    if (ringLightReady) {
        win.webContents.send('ringLight:updateState', ringLightState);
    }
}

ipcMain.on('ringLight:ready', () => {
    ringLightReady = true;
    if (ringLightWindow && !ringLightWindow.isDestroyed()) {
        try { ringLightWindow.setContentProtection(true); } catch (_) { }
        ringLightWindow.webContents.send('ringLight:updateState', ringLightState);
    }
});

ipcMain.on('ringLight:updateState', (event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    ringLightState = { ...ringLightState, ...payload };
    syncRingLightWindow();
});

// ==================== SCREEN ANNOTATION / WHITEBOARD OVERLAY (VISIBLE IN RECORDING) ====================
function openScreenDrawWindow() {
    const display = getScreenCropTargetDisplay();
    const b = display.bounds;
    if (screenDrawWindow && !screenDrawWindow.isDestroyed()) {
        screenDrawWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        screenDrawWindow.show();
        screenDrawWindow.focus();
        return;
    }
    screenDrawWindow = new BrowserWindow({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        icon: getAppIconPath(),
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        enableLargerThanScreen: true,
        fullscreenable: true,
        show: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            preload: path.join(__dirname, 'preload.js')
        }
    });
    // Explicitly keep content protection OFF so drawn arrows/highlights ARE recorded
    try { screenDrawWindow.setContentProtection(false); } catch (_) { }
    try { screenDrawWindow.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
    try { screenDrawWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) { }
    screenDrawWindow.loadFile(path.join(__dirname, 'screen_draw.html')).catch((err) => {
        console.error('Failed to load screen_draw.html:', err);
    });
    screenDrawWindow.on('closed', () => {
        screenDrawWindow = null;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('screenDraw:closed');
        }
    });
}

ipcMain.on('screenDraw:ready', () => {
    if (screenDrawWindow && !screenDrawWindow.isDestroyed()) {
        const display = getScreenCropTargetDisplay();
        const b = display.bounds;
        screenDrawWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        screenDrawWindow.show();
        screenDrawWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        screenDrawWindow.focus();
    }
});

ipcMain.on('screenDraw:toggle', (event, active) => {
    if (active) {
        openScreenDrawWindow();
    } else if (screenDrawWindow && !screenDrawWindow.isDestroyed()) {
        screenDrawWindow.close();
    }
});

ipcMain.on('screenDraw:close', () => {
    if (screenDrawWindow && !screenDrawWindow.isDestroyed()) {
        screenDrawWindow.close();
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
                    label: '🎥 Salida edmacam PRO: 60 FPS (En Vivo)',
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
        appTray.setToolTip('EdmaCam Pro 3.7.6 - Salida edmacam PRO (30 FPS)');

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
ipcMain.handle('dialog:selectDirectory', async (event) => {
    if (!isAuthorizedIpcSender(event)) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Seleccionar Carpeta para Guardar Fotos y Videos de EdmaCam Pro',
        properties: ['openDirectory', 'createDirectory']
    });
    if (!result.canceled && result.filePaths && result.filePaths.length > 0) {
        registerApprovedMediaDir(result.filePaths[0]);
        return result.filePaths[0];
    }
    return null;
});

ipcMain.handle('dialog:showSave', async (event, { defaultFilename, type }) => {
    if (!isAuthorizedIpcSender(event)) return null;
    const isVideo = type === 'video';
    const ext = isVideo ? 'mp4' : 'png';
    const filters = isVideo
        ? [{ name: 'Video MP4 (*.mp4)', extensions: ['mp4', 'webm'] }]
        : [{ name: 'Imágenes (*.png, *.jpg)', extensions: ['png', 'jpg'] }];

    const result = await dialog.showSaveDialog(mainWindow, {
        title: isVideo ? 'Guardar Grabación de EdmaCam Pro (MP4)' : 'Guardar Captura de EdmaCam Pro',
        defaultPath: sanitizeMediaFilename(defaultFilename, `.${ext}`),
        filters
    });
    if (!result.canceled && result.filePath) {
        approvedSaveTargets.add(path.resolve(result.filePath));
        return result.filePath;
    }
    return null;
});

const activeRecordingStreams = new Map();

function closeAllRecordingStreamsSync() {
    for (const [streamId, entry] of activeRecordingStreams.entries()) {
        try {
            entry.stream.end();
        } catch (_) { }
        activeRecordingStreams.delete(streamId);
    }
}

ipcMain.handle('recording:startStream', async (event, { filename, customFolder }) => {
    if (!isAuthorizedIpcSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
    }
    try {
        const folder = registerApprovedMediaDir(customFolder) || getDefaultMediaDir();
        approvedMediaDirs.add(folder);
        if (!fs.existsSync(folder)) {
            fs.mkdirSync(folder, { recursive: true });
        }
        const safeName = sanitizeMediaFilename(filename, '.mp4');
        const savePath = path.join(folder, safeName);
        const stream = fs.createWriteStream(savePath, { highWaterMark: 1024 * 1024 });

        await new Promise((resolve, reject) => {
            stream.once('open', resolve);
            stream.once('error', reject);
        });

        const streamId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        activeRecordingStreams.set(streamId, {
            stream,
            filePath: savePath,
            bytesWritten: 0
        });
        return { success: true, streamId, filePath: savePath };
    } catch (err) {
        console.error('Error starting recording stream:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('recording:writeChunk', async (event, { streamId, chunk }) => {
    const entry = activeRecordingStreams.get(streamId);
    if (!entry || !entry.stream || entry.stream.destroyed) {
        return { success: false, error: 'Recording stream is not active' };
    }
    try {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (buf.length === 0) {
            return { success: true, bytesWritten: entry.bytesWritten };
        }
        const canContinue = entry.stream.write(buf);
        entry.bytesWritten += buf.length;
        if (!canContinue) {
            await new Promise((resolve, reject) => {
                const onDrain = () => {
                    entry.stream.off('error', onErr);
                    resolve();
                };
                const onErr = (err) => {
                    entry.stream.off('drain', onDrain);
                    reject(err);
                };
                entry.stream.once('drain', onDrain);
                entry.stream.once('error', onErr);
            });
        }
        return { success: true, bytesWritten: entry.bytesWritten };
    } catch (err) {
        console.error('Error writing recording chunk:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('recording:finishStream', async (event, { streamId, targetPath, skipFinalize = false }) => {
    if (!isAuthorizedIpcSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
    }
    const entry = activeRecordingStreams.get(streamId);
    if (!entry) {
        return { success: false, error: 'Recording stream not found' };
    }
    activeRecordingStreams.delete(streamId);
    try {
        if (entry.stream && !entry.stream.closed && !entry.stream.destroyed) {
            await new Promise((resolve, reject) => {
                entry.stream.once('finish', resolve);
                entry.stream.once('error', reject);
                entry.stream.end();
            });
        }
        let finalPath = entry.filePath;
        if (targetPath && targetPath !== entry.filePath) {
            if (!isAllowedMediaFilePath(targetPath)) {
                throw new Error('Ruta de destino no autorizada');
            }
            const targetDir = path.dirname(targetPath);
            if (!fs.existsSync(targetDir)) {
                fs.mkdirSync(targetDir, { recursive: true });
            }
            try {
                await fs.promises.rename(entry.filePath, targetPath);
            } catch (renameErr) {
                if (renameErr.code === 'EXDEV') {
                    await fs.promises.copyFile(entry.filePath, targetPath);
                    await fs.promises.unlink(entry.filePath);
                } else {
                    throw renameErr;
                }
            }
            finalPath = targetPath;
        }
        if (skipFinalize) {
            return {
                success: true,
                filePath: finalPath,
                bytesWritten: entry.bytesWritten,
                remuxed: false,
                durationSec: 0
            };
        }
        let remuxInfo = null;
        try {
            remuxInfo = await finalizeRecordedVideoFile(finalPath);
            if (remuxInfo?.filePath && remuxInfo.filePath !== finalPath) {
                finalPath = remuxInfo.filePath;
            }
        } catch (remuxErr) {
            console.warn('Video timeline finalization fallback (keeping raw stream):', remuxErr);
        }
        return {
            success: true,
            filePath: finalPath,
            bytesWritten: entry.bytesWritten,
            remuxed: Boolean(remuxInfo?.remuxed),
            durationSec: remuxInfo?.durationSec || 0
        };
    } catch (err) {
        console.error('Error finishing recording stream:', err);
        return { success: false, filePath: entry.filePath, error: err.message };
    }
});

ipcMain.handle('recording:mergeSegments', async (event, { segmentPaths, filename, customFolder, targetPath }) => {
    if (!isAuthorizedIpcSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
    }
    try {
        const folder = registerApprovedMediaDir(customFolder) || getDefaultMediaDir();
        approvedMediaDirs.add(folder);
        const pathsList = (Array.isArray(segmentPaths) ? segmentPaths : [])
            .filter(p => p && isAllowedMediaFilePath(p, folder) && fs.existsSync(p));
        if (pathsList.length === 0) {
            return { success: false, error: 'No hay segmentos grabados para combinar' };
        }

        let outputPath = targetPath;
        if (outputPath) {
            if (!isAllowedMediaFilePath(outputPath, folder)) {
                return { success: false, error: 'Ruta de destino no autorizada' };
            }
        } else {
            if (!fs.existsSync(folder)) {
                fs.mkdirSync(folder, { recursive: true });
            }
            outputPath = path.join(folder, sanitizeMediaFilename(filename, '.mp4'));
        }

        const result = await mergeAndFinalizeMp4Segments(pathsList, outputPath);

        if (result?.processed) {
            for (const segPath of pathsList) {
                if (path.resolve(segPath) !== path.resolve(outputPath)) {
                    try { await fs.promises.unlink(segPath); } catch (_) { }
                }
            }
            return {
                success: true,
                filePath: outputPath,
                remuxed: Boolean(result.remuxed),
                durationSec: result.durationSec || 0,
                mergedSegments: result.mergedSegments || pathsList.length
            };
        }

        // Fallback if single non-MP4 (e.g. WebM) segment
        if (pathsList.length === 1) {
            const single = await finalizeRecordedVideoFile(pathsList[0]);
            let finalSinglePath = single?.filePath || pathsList[0];
            if (targetPath && path.resolve(finalSinglePath) !== path.resolve(targetPath)) {
                await fs.promises.rename(finalSinglePath, targetPath);
                finalSinglePath = targetPath;
            }
            return {
                success: true,
                filePath: finalSinglePath,
                remuxed: Boolean(single?.remuxed),
                durationSec: single?.durationSec || 0
            };
        }

        return { success: false, error: result?.reason || 'No se pudieron unir los segmentos MP4' };
    } catch (err) {
        console.error('Error merging recording segments:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('recording:abortStream', async (event, { streamId }) => {
    const entry = activeRecordingStreams.get(streamId);
    if (!entry) return { success: true };
    activeRecordingStreams.delete(streamId);
    try {
        entry.stream.destroy();
    } catch (_) { }
    return { success: true };
});

ipcMain.handle('file:copyFile', async (event, { sourcePath, targetPath }) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
    try {
        if (!sourcePath || !targetPath || !fs.existsSync(sourcePath) || !isAllowedMediaFilePath(sourcePath) || !isAllowedMediaFilePath(targetPath)) {
            return { success: false, error: 'Source file not found or unauthorized path' };
        }
        await fs.promises.copyFile(sourcePath, targetPath);
        return { success: true, filePath: targetPath };
    } catch (err) {
        console.error('Error copying file:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('file:saveMedia', async (event, { filename, buffer, targetPath, customFolder }) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
    try {
        const folder = registerApprovedMediaDir(customFolder) || getDefaultMediaDir();
        approvedMediaDirs.add(folder);
        let savePath = targetPath;
        if (savePath) {
            if (!isAllowedMediaFilePath(savePath, folder)) {
                return { success: false, error: 'Ruta de destino no autorizada' };
            }
        } else {
            if (!fs.existsSync(folder)) {
                fs.mkdirSync(folder, { recursive: true });
            }
            savePath = path.join(folder, sanitizeMediaFilename(filename, '.png'));
        }
        await fs.promises.writeFile(savePath, Buffer.from(buffer));
        const ext = path.extname(savePath).toLowerCase();
        if (ext === '.mp4' || ext === '.webm') {
            try {
                const remuxInfo = await finalizeRecordedVideoFile(savePath);
                if (remuxInfo?.filePath && remuxInfo.filePath !== savePath) {
                    savePath = remuxInfo.filePath;
                }
            } catch (remuxErr) {
                console.warn('Video saveMedia finalization fallback:', remuxErr);
            }
        }
        return { success: true, filePath: savePath };
    } catch (err) {
        console.error('Error saving file:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('shell:openFolder', async (event, folderPath) => {
    if (!isAuthorizedIpcSender(event)) return false;
    const resolved = folderPath ? path.resolve(folderPath) : '';
    approvedMediaDirs.add(getDefaultMediaDir());
    const allowed = Boolean(resolved && fs.existsSync(resolved) && [...approvedMediaDirs].some(d => resolved === d || isPathInsideDir(resolved, d)));
    if (allowed) {
        await shell.openPath(resolved);
        return true;
    }
    return false;
});

ipcMain.handle('shell:showItemInFolder', async (event, filePath) => {
    if (!isAuthorizedIpcSender(event)) return false;
    if (filePath && isAllowedMediaFilePath(filePath) && fs.existsSync(filePath)) {
        shell.showItemInFolder(path.resolve(filePath));
        return true;
    }
    return false;
});

function detectMp4NeedsRepair(filePath) {
    let fd = null;
    try {
        fd = fs.openSync(filePath, 'r');
        const buf = Buffer.allocUnsafe(8192);
        const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
        if (bytesRead < 32 || buf.toString('ascii', 4, 8) !== 'ftyp') return false;
        let pos = 0;
        while (pos + 8 <= bytesRead) {
            const boxSz = buf.readUInt32BE(pos);
            const boxType = buf.toString('ascii', pos + 4, pos + 8);
            if (boxSz < 8) break;
            if (boxType === 'moov') {
                const moovEnd = Math.min(bytesRead, pos + boxSz);
                let cPos = pos + 8;
                while (cPos + 8 <= moovEnd) {
                    const cSz = buf.readUInt32BE(cPos);
                    const cType = buf.toString('ascii', cPos + 4, cPos + 8);
                    if (cSz < 8) break;
                    if (cType === 'mvex') return true;
                    if (cType === 'mvhd' && cPos + 28 <= moovEnd) {
                        const ver = buf[cPos + 8];
                        if (ver === 0 && cPos + 28 <= moovEnd) {
                            if (buf.readUInt32BE(cPos + 24) === 0) return true;
                        } else if (ver === 1 && cPos + 40 <= moovEnd) {
                            if (buf.readBigUInt64BE(cPos + 32) === 0n) return true;
                        }
                    }
                    cPos += cSz;
                }
                return false;
            }
            pos += boxSz;
        }
        return false;
    } catch (_) {
        return false;
    } finally {
        if (fd !== null) {
            try { fs.closeSync(fd); } catch (_) { }
        }
    }
}

ipcMain.handle('file:listMedia', async (event, customFolder) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, items: [], error: 'Unauthorized IPC sender' };
    try {
        const folder = registerApprovedMediaDir(customFolder) || getDefaultMediaDir();
        approvedMediaDirs.add(folder);
        if (!fs.existsSync(folder)) {
            return { success: true, folder, items: [] };
        }
        const entries = await fs.promises.readdir(folder, { withFileTypes: true });
        const videoExts = new Set(['.mp4', '.webm', '.mkv', '.mov']);
        const imageExts = new Set(['.png', '.jpg', '.jpeg', '.webp']);
        const items = [];
        for (const entry of entries) {
            if (!entry.isFile()) continue;
            if (entry.name.endsWith('.remux.tmp') || /\.part\d+\.mp4$/i.test(entry.name)) continue;
            const ext = path.extname(entry.name).toLowerCase();
            const isVideo = videoExts.has(ext);
            const isImage = imageExts.has(ext);
            if (!isVideo && !isImage) continue;
            const fullPath = path.join(folder, entry.name);
            try {
                const st = await fs.promises.stat(fullPath);
                if (st.size <= 0) continue;
                items.push({
                    name: entry.name,
                    filePath: fullPath,
                    type: isVideo ? 'video' : 'image',
                    ext,
                    size: st.size,
                    mtimeMs: st.mtimeMs,
                    needsRepair: isVideo && ext === '.mp4' ? detectMp4NeedsRepair(fullPath) : false
                });
            } catch (_) { }
        }
        items.sort((a, b) => b.mtimeMs - a.mtimeMs);
        return { success: true, folder, items };
    } catch (err) {
        console.error('Error listing media folder:', err);
        return { success: false, items: [], error: err.message };
    }
});

ipcMain.handle('file:trashMedia', async (event, paths) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, trashedPaths: [], failedPaths: [] };
    const list = Array.isArray(paths) ? paths : (paths ? [paths] : []);
    const trashedPaths = [];
    const failedPaths = [];
    for (const target of list) {
        if (!target || typeof target !== 'string') continue;
        if (!isAllowedMediaFilePath(target)) {
            failedPaths.push({ path: target, error: 'Ruta no autorizada' });
            continue;
        }
        const resolvedTarget = path.resolve(target);
        if (!fs.existsSync(resolvedTarget)) {
            trashedPaths.push(target);
            continue;
        }
        try {
            await shell.trashItem(resolvedTarget);
            trashedPaths.push(target);
        } catch (trashErr) {
            try {
                await fs.promises.unlink(resolvedTarget);
                trashedPaths.push(target);
            } catch (unlinkErr) {
                failedPaths.push({ path: target, error: unlinkErr.message || trashErr.message });
            }
        }
    }
    return { success: failedPaths.length === 0, trashedPaths, failedPaths };
});

ipcMain.handle('file:openFile', async (event, filePath) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
    try {
        if (!filePath || !isAllowedMediaFilePath(filePath) || !fs.existsSync(filePath)) {
            return { success: false, error: 'Archivo no encontrado o no autorizado' };
        }
        const errMsg = await shell.openPath(path.resolve(filePath));
        if (errMsg) {
            return { success: false, error: errMsg };
        }
        return { success: true };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('file:repairVideoTimeline', async (event, filePath) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
    try {
        if (!filePath || !isAllowedMediaFilePath(filePath) || !fs.existsSync(filePath)) {
            return { success: false, error: 'Archivo no encontrado o no autorizado' };
        }
        const res = await finalizeRecordedVideoFile(path.resolve(filePath));
        return { success: true, ...res };
    } catch (err) {
        console.error('Error repairing video timeline:', err);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('path:getDefaultStorage', (event) => {
    if (!isAuthorizedIpcSender(event)) return '';
    const defaultFolder = getDefaultMediaDir();
    approvedMediaDirs.add(defaultFolder);
    if (!fs.existsSync(defaultFolder)) {
        try { fs.mkdirSync(defaultFolder, { recursive: true }); } catch (_) { }
    }
    return defaultFolder;
});

ipcMain.handle('shell:openExternal', async (event, url) => {
    if (!isAuthorizedIpcSender(event)) return false;
    try {
        if (isAllowedExternalUrl(url)) {
            await shell.openExternal(url);
            return true;
        }
        return false;
    } catch (err) {
        console.error('Error opening external URL:', err);
        return false;
    }
});

// ==================== ANDROID ADB & MOBILE CAMERA BRIDGE ====================
function getAdbPath() {
    const toolsAdb = getUnpackedPath('tools', 'adb', 'adb.exe');
    if (fs.existsSync(toolsAdb)) return toolsAdb;
    if (!app.isPackaged) {
        const sdkAdb = 'D:\\ANDROID_INSTALL\\sdk\\platform-tools\\adb.exe';
        if (fs.existsSync(sdkAdb)) return sdkAdb;
    }
    return 'adb';
}

ipcMain.handle('adb:checkDevices', async (event) => {
    if (!isAuthorizedIpcSender(event)) return { devices: [] };
    return new Promise((resolve) => {
        const adbPath = getAdbPath();
        if (!fs.existsSync(adbPath)) {
            resolve({ devices: [] });
            return;
        }
        execFile(adbPath, ['devices'], { windowsHide: true }, (err, stdout) => {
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

ipcMain.handle('mobile:setupUsbBridge', async (event) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
    const adbPath = getAdbPath();
    if (!fs.existsSync(adbPath)) {
        return { success: false, error: 'adb.exe no encontrado', step: 'adb_missing' };
    }

    // Step 1: Check if any device is connected via USB
    const devices = await new Promise((resolve) => {
        execFile(adbPath, ['devices'], { timeout: 8000, windowsHide: true }, (err, stdout) => {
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

    const readyDevices = devices.filter(d => d.state === 'device');
    const isWirelessAdb = (id) => id.includes(':') || id.includes('_adb-tls-connect');
    const connectedDevice = readyDevices.find(d => !isWirelessAdb(d.id));
    if (!connectedDevice) {
        if (readyDevices.length > 0) {
            return {
                success: false,
                error: 'Solo se detectó ADB inalámbrico (' + readyDevices[0].id + '). Conecta el teléfono por cable USB para usar el túnel USB.',
                step: 'no_device'
            };
        }
        const unauthorized = devices.find(d => d.state === 'unauthorized');
        if (unauthorized) {
            return { success: false, error: 'Teléfono detectado pero NO autorizado. Acepta el permiso de Depuración USB en la pantalla de tu celular.', step: 'unauthorized' };
        }
        return { success: false, error: 'Teléfono detectado pero en estado: ' + devices[0].state + '. Reconecta el cable USB.', step: 'bad_state' };
    }

    // Step 2: Remove any stale forward and create fresh ADB port-forwarding on the physical USB device
    await new Promise((resolve) => {
        execFile(adbPath, ['-s', connectedDevice.id, 'forward', '--remove', 'tcp:8080'], { timeout: 4000, windowsHide: true }, () => resolve());
    });

    const forwardResult = await new Promise((resolve) => {
        execFile(adbPath, ['-s', connectedDevice.id, 'forward', 'tcp:8080', 'tcp:8080'], { timeout: 6000, windowsHide: true }, (err) => {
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
        execFile(adbPath, ['-s', connectedDevice.id, 'shell', 'am', 'start', '-n', 'com.edmacam.camera/.MainActivity'], { timeout: 6000, windowsHide: true }, () => resolve());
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

    let finalApkInfo = apkAlive.info || null;
    if (!apkAlive.alive) {
        // Give the app a moment to start then retry
        await new Promise(r => setTimeout(r, 2000));
        const retry = await new Promise((resolve) => {
            const req = http.get('http://127.0.0.1:8080/status', { timeout: 3000 }, (res) => {
                let body = '';
                res.on('data', (chunk) => { body += chunk; });
                res.on('end', () => {
                    try {
                        resolve({ alive: true, info: JSON.parse(body) });
                    } catch (_) {
                        resolve({ alive: true, info: null });
                    }
                });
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
        finalApkInfo = retry.info || null;
    }

    return {
        success: true,
        url: 'http://localhost:8080/video',
        deviceId: connectedDevice.id,
        apkInfo: finalApkInfo,
        step: 'connected'
    };
});

ipcMain.handle('mobile:installApk', async (event) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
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
        execFile(adbPath, ['install', '-r', apkPath], { windowsHide: true }, (err) => {
            if (err) {
                resolve({ success: false, error: err.message });
                return;
            }
            // Auto start the app on phone
            execFile(adbPath, ['shell', 'am', 'start', '-n', 'com.edmacam.camera/.MainActivity'], { windowsHide: true }, () => {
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

// ==================== EDMACAM PRO OUTPUT DEVICE STREAM BRIDGE ====================
let streamBridgeProcess = null;

ipcMain.handle('edmacamOutput:getDriverName', async (event) => {
    if (!isAuthorizedIpcSender(event)) {
        return { friendlyName: '', directShowInstalled: false, mfInstalled: false, anyDriverReady: false, universalReady: false };
    }
    return new Promise((resolve) => {
        if (process.platform !== 'win32') {
            resolve({ friendlyName: '', directShowInstalled: false, mfInstalled: false, anyDriverReady: false, universalReady: false });
            return;
        }
        const dsKey = 'HKLM\\SOFTWARE\\Classes\\CLSID\\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\\Instance\\{5C2CD55C-92AD-4999-8666-912BD3E70010}';
        const dsWowKey = 'HKLM\\SOFTWARE\\WOW6432Node\\Classes\\CLSID\\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\\Instance\\{5C2CD55C-92AD-4999-8666-912BD3E70010}';
        const mfKey = 'HKLM\\SOFTWARE\\Classes\\CLSID\\{ED8A0001-5C2C-4999-8666-912BD3E70011}\\InprocServer32';

        const checkMfAndResolve = (friendlyName, directShowInstalled) => {
            execFile('reg.exe', ['query', mfKey], { windowsHide: true }, (mfErr, mfOut) => {
                const mfInstalled = Boolean(!mfErr && mfOut && /EdmaCamMFSource\.dll/i.test(mfOut));
                resolve({
                    friendlyName,
                    directShowInstalled,
                    mfInstalled,
                    anyDriverReady: Boolean(directShowInstalled || mfInstalled),
                    universalReady: Boolean(directShowInstalled && mfInstalled)
                });
            });
        };

        execFile('reg.exe', ['query', dsKey, '/v', 'FriendlyName'], { windowsHide: true }, (dsErr, dsOut) => {
            const m = (!dsErr && dsOut) ? dsOut.match(/FriendlyName\s+REG_SZ\s+(.+)/i) : null;
            const friendlyName = m ? m[1].trim() : '';
            if (friendlyName === 'edmacam PRO') {
                checkMfAndResolve(friendlyName, true);
                return;
            }
            execFile('reg.exe', ['query', dsWowKey, '/v', 'FriendlyName'], { windowsHide: true }, (wowErr, wowOut) => {
                const wm = (!wowErr && wowOut) ? wowOut.match(/FriendlyName\s+REG_SZ\s+(.+)/i) : null;
                const wowName = wm ? wm[1].trim() : '';
                checkMfAndResolve(wowName || friendlyName, wowName === 'edmacam PRO');
            });
        });
    });
});

function stopStreamBridgeInternal() {
    const proc = streamBridgeProcess;
    streamBridgeProcess = null;
    if (!proc) return Promise.resolve();
    return new Promise((resolve) => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            resolve();
        };
        const timer = setTimeout(() => {
            try { proc.kill(); } catch (_) { }
            finish();
        }, 450);
        proc.once('exit', () => {
            clearTimeout(timer);
            finish();
        });
        try {
            if (proc.stdin && proc.stdin.writable) {
                proc.stdin.write('QUIT\n');
            } else {
                proc.kill();
            }
        } catch (_) {
            try { proc.kill(); } catch (__) { }
        }
    });
}

ipcMain.handle('edmacamOutput:installDriver', async () => {
    return new Promise((resolve) => {
        const batPath = getUnpackedPath('driver', 'install_edmacam_driver.bat');
        const dir = path.dirname(batPath);

        if (!fs.existsSync(batPath)) {
            resolve({ success: false, error: 'install_edmacam_driver.bat no encontrado' });
            return;
        }

        const psBat = batPath.replace(/'/g, "''");
        const psDir = dir.replace(/'/g, "''");
        const psCommand = `Start-Process -FilePath '${psBat}' -WorkingDirectory '${psDir}' -Verb RunAs -Wait`;
        execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand], async (error) => {
            if (error) {
                console.error('Driver install error:', error);
                resolve({ success: false, error: error.message });
            } else {
                await stopStreamBridgeInternal();
                await startStreamBridgeInternal();
                resolve({ success: true });
            }
        });
    });
});

function startStreamBridgeInternal() {
    if (streamBridgeProcess) return Promise.resolve({ success: true, running: true });

    return new Promise((resolve) => {
        const scriptPath = getUnpackedPath('edmacam_stream_bridge.py');
        if (!fs.existsSync(scriptPath)) {
            resolve({ success: false, error: 'edmacam_stream_bridge.py no encontrado' });
            return;
        }

        const pythonCmd = getPythonCommand();
        console.log(`[EdmaCam Output] Iniciando puente de transmisión con Python: ${pythonCmd}`);

        let resolved = false;
        let lastStderr = '';

        try {
            streamBridgeProcess = spawn(pythonCmd, ['-u', scriptPath], {
                cwd: path.dirname(scriptPath),
                windowsHide: true,
                env: {
                    ...process.env,
                    PYTHONNOUSERSITE: '1',
                    PYTHONIOENCODING: 'utf-8',
                    EDMACAM_BRIDGE_TOKEN: bridgeAuthToken
                },
                stdio: ['pipe', 'pipe', 'pipe']
            });

            streamBridgeProcess.on('error', (err) => {
                console.error('[EdmaCam Output Process Error]:', err);
                streamBridgeProcess = null;
                if (!resolved) {
                    resolved = true;
                    resolve({
                        success: false,
                        error: `No se pudo iniciar el puente de salida (${pythonCmd}): ${err.message}.`
                    });
                }
            });

            streamBridgeProcess.stdout.on('data', (data) => {
                console.log(`[EdmaCam Output]: ${data}`);
            });

            streamBridgeProcess.stderr.on('data', (data) => {
                lastStderr = String(data || '').slice(0, 300);
                console.error(`[EdmaCam Output stderr]: ${data}`);
            });

            streamBridgeProcess.on('exit', (code) => {
                console.log(`[EdmaCam Output exited with code ${code}]`);
                streamBridgeProcess = null;
                if (!resolved && code !== 0) {
                    resolved = true;
                    resolve({
                        success: false,
                        error: lastStderr || `El puente de salida cerró con código ${code}`
                    });
                }
            });

            setTimeout(() => {
                if (!resolved) {
                    resolved = true;
                    resolve({ success: true, running: true });
                }
            }, 500);

        } catch (err) {
            console.error('[EdmaCam Output Exception]:', err);
            streamBridgeProcess = null;
            if (!resolved) {
                resolved = true;
                resolve({ success: false, error: err.message });
            }
        }
    });
}

ipcMain.handle('edmacamOutput:getBridgeToken', async (event) => {
    if (!isAuthorizedIpcSender(event)) return '';
    return bridgeAuthToken;
});

ipcMain.handle('edmacamOutput:startBridge', async (event) => {
    if (!isAuthorizedIpcSender(event)) return { success: false, error: 'Unauthorized IPC sender' };
    return startStreamBridgeInternal();
});

ipcMain.handle('edmacamOutput:stopBridge', async (event) => {
    if (!isAuthorizedIpcSender(event)) return { success: false };
    await stopStreamBridgeInternal();
    return { success: true };
});

ipcMain.handle('edmacamOutput:status', async () => {
    return { running: Boolean(streamBridgeProcess) };
});

// ==================== DIRECT ZERO-LAG MJPEG & TCP BRIDGE ====================
let bridgeTcpSocket = null;
let bridgeTcpConnecting = false;
let bridgeTcpReconnectTimer = null;

let mjpegRequest = null;
let mjpegResponse = null;
let mjpegActiveUrl = '';
let mjpegStreamToken = 0;
let mjpegReconnectTimer = null;
let mjpegWatchdogTimer = null;
let previewBusy = false;
let previewBusySince = 0;
let pendingPreviewFrame = null; // newest frame received while the window was still drawing the previous one

// Phone clock (elapsedRealtime, µs) minus PC clock (Date.now), used to turn capture times into PC time
let phoneClockOffsetUs = null;
let phoneClockSamples = [];
let phoneClockTimer = null;

const mobileBridgeState = {
    directOutput: false,
    rotSteps: 0,
    mirror: 0,
    fitCover: 1,
    outputEnabled: true
};

function ensureBridgeTcpSocket() {
    if (isQuitting) return;
    if (bridgeTcpSocket && !bridgeTcpSocket.destroyed) return;
    if (bridgeTcpConnecting) return;

    bridgeTcpConnecting = true;
    const sock = net.createConnection({ host: '127.0.0.1', port: 9877 }, () => {
        bridgeTcpConnecting = false;
        bridgeTcpSocket = sock;
        try { sock.setNoDelay(true); } catch (_) { }
    });

    sock.on('error', () => {
        bridgeTcpConnecting = false;
    });

    sock.on('close', () => {
        bridgeTcpConnecting = false;
        if (bridgeTcpSocket === sock) bridgeTcpSocket = null;
        if (!isQuitting && !bridgeTcpReconnectTimer && mjpegActiveUrl) {
            bridgeTcpReconnectTimer = setTimeout(() => {
                bridgeTcpReconnectTimer = null;
                ensureBridgeTcpSocket();
            }, 1000);
        }
    });
}

function sendPacketToBridgeTcp(payload, fmt) {
    ensureBridgeTcpSocket();
    if (!bridgeTcpSocket || bridgeTcpSocket.destroyed || !bridgeTcpSocket.writable) return;
    if (bridgeTcpSocket.writableLength > 393216) return;

    const hdr = Buffer.allocUnsafe(8);
    hdr.writeUInt32LE(payload ? payload.length : 0, 0);
    hdr.writeUInt8(fmt, 4);
    hdr.writeUInt8(mobileBridgeState.rotSteps & 3, 5);
    hdr.writeUInt8(mobileBridgeState.mirror ? 1 : 0, 6);
    hdr.writeUInt8(mobileBridgeState.fitCover ? 1 : 0, 7);

    if (payload && payload.length > 0) {
        bridgeTcpSocket.write(Buffer.concat([hdr, payload]));
    } else {
        bridgeTcpSocket.write(hdr);
    }
}

function stopMobileMjpegStream(sendStandby = false) {
    mjpegStreamToken++;
    mjpegActiveUrl = '';
    if (mjpegReconnectTimer) {
        clearTimeout(mjpegReconnectTimer);
        mjpegReconnectTimer = null;
    }
    if (mjpegWatchdogTimer) {
        clearInterval(mjpegWatchdogTimer);
        mjpegWatchdogTimer = null;
    }
    if (mjpegResponse) {
        try { mjpegResponse.destroy(); } catch (_) { }
        mjpegResponse = null;
    }
    if (mjpegRequest) {
        try { mjpegRequest.destroy(); } catch (_) { }
        mjpegRequest = null;
    }
    previewBusy = false;
    pendingPreviewFrame = null;
    stopPhoneClockSync();
    if (sendStandby) {
        sendPacketToBridgeTcp(null, 255);
    }
}

function countMobileFrame(fpsState) {
    fpsState.count++;
    const now = Date.now();
    if (now - fpsState.lastTick >= 900) {
        const fps = Math.round((fpsState.count * 1000) / (now - fpsState.lastTick));
        fpsState.count = 0;
        fpsState.lastTick = now;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('mobile:stats', { fps });
        }
    }
}

function sendPreviewFrame(frame) {
    previewBusy = true;
    previewBusySince = Date.now();
    pendingPreviewFrame = null;
    mainWindow.webContents.send('mobile:frame', frame.jpegBuf, {
        captureEpochMs: phoneTimeToEpochMs(frame.captureUs),
        streamToken: frame.token
    });
}

/** PC time (ms) at which the phone captured a frame, or null when it can't be known. */
function phoneTimeToEpochMs(captureUs) {
    if (!captureUs || phoneClockOffsetUs === null) return null;
    return (captureUs - phoneClockOffsetUs) / 1000;
}

function stopPhoneClockSync() {
    clearTimeout(phoneClockTimer);
    phoneClockTimer = null;
    phoneClockOffsetUs = null;
    phoneClockSamples = [];
}

/** Estimates the phone-to-PC clock offset, trusting the sample with the shortest round trip. */
function startPhoneClockSync(videoUrl, token) {
    stopPhoneClockSync();
    const clockUrl = new URL('/clock', videoUrl).toString();
    let taken = 0;
    const scheduleNext = () => {
        if (token !== mjpegStreamToken || isQuitting) return;
        phoneClockTimer = setTimeout(sample, taken < 8 ? 120 : 4000);
    };
    const sample = () => {
        let sentAt = Date.now();
        let finished = false;
        const done = () => { if (!finished) { finished = true; scheduleNext(); } };
        const req = http.get(clockUrl, { timeout: 2000 }, (res) => {
            const receivedAt = Date.now();
            let body = '';
            res.on('data', (chunk) => { if (body.length < 512) body += chunk; });
            res.on('end', () => {
                if (token !== mjpegStreamToken) return;
                const match = body.match(/"clockUs":(\d+)/);
                if (!match) return; // older phone app without /clock
                taken++;
                phoneClockSamples.push({
                    rtt: receivedAt - sentAt,
                    at: receivedAt,
                    offsetUs: Number(match[1]) - ((sentAt + receivedAt) / 2) * 1000
                });
                phoneClockSamples = phoneClockSamples.filter((s) => receivedAt - s.at < 60000);
                phoneClockOffsetUs = phoneClockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offsetUs;
                done();
            });
            res.on('error', done);
        });
        req.on('socket', (socket) => socket.once('connect', () => { sentAt = Date.now(); }));
        req.on('timeout', () => req.destroy());
        req.on('error', done);
    };
    sample();
}

function dispatchParsedMjpegFrame(jpegBuf, fpsState, captureUs = 0, token = mjpegStreamToken) {
    if (mobileBridgeState.directOutput && mobileBridgeState.outputEnabled) {
        sendPacketToBridgeTcp(jpegBuf, 0);
    }

    countMobileFrame(fpsState);

    if (mainWindow && !mainWindow.isDestroyed()) {
        const frame = { jpegBuf, captureUs, token };
        if (previewBusy && Date.now() - previewBusySince <= 250) {
            pendingPreviewFrame = frame;
        } else {
            sendPreviewFrame(frame);
        }
    }
}

const MJPEG_STALL_TIMEOUT_MS = 4500;

function startMobileMjpegStream(videoUrl) {
    const safeUrl = sanitizeStreamUrl(videoUrl);
    if (!safeUrl) {
        return Promise.resolve({ success: false, error: 'URL de cámara no válida (solo http/https)' });
    }
    stopMobileMjpegStream(false);
    const token = mjpegStreamToken;
    mjpegActiveUrl = safeUrl;
    ensureBridgeTcpSocket();
    startPhoneClockSync(safeUrl, token);

    return new Promise((resolve) => {
        let settled = false;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            resolve(result);
        };

        const connectAttempt = () => {
            if (token !== mjpegStreamToken || isQuitting) {
                finish({ success: false, error: 'Cancelado' });
                return;
            }

            let attemptEnded = false;
            let lastFrameAt = Date.now();
            let activeRes = null;
            if (mjpegWatchdogTimer) {
                clearInterval(mjpegWatchdogTimer);
                mjpegWatchdogTimer = null;
            }

            const scheduleReconnect = (errMsg = '') => {
                if (attemptEnded) return;
                attemptEnded = true;
                if (mjpegWatchdogTimer) {
                    clearInterval(mjpegWatchdogTimer);
                    mjpegWatchdogTimer = null;
                }
                if (activeRes) {
                    try { activeRes.destroy(); } catch (_) { }
                    activeRes = null;
                }
                try { req.destroy(); } catch (_) { }
                if (token !== mjpegStreamToken || isQuitting) return;
                if (!settled) {
                    finish({ success: false, error: errMsg || 'El teléfono cerró el flujo de video' });
                    return;
                }
                if (!mjpegReconnectTimer) {
                    mjpegReconnectTimer = setTimeout(() => {
                        mjpegReconnectTimer = null;
                        connectAttempt();
                    }, 650);
                }
            };

            const req = http.get(safeUrl, { timeout: 6000 }, (res) => {
                if (token !== mjpegStreamToken || attemptEnded) {
                    res.destroy();
                    return;
                }
                if (res.statusCode && res.statusCode >= 400) {
                    res.destroy();
                    scheduleReconnect(`HTTP ${res.statusCode}`);
                    return;
                }

                activeRes = res;
                mjpegResponse = res;
                lastFrameAt = Date.now();
                if (res.socket) {
                    try { res.socket.setNoDelay(true); } catch (_) { }
                }

                mjpegWatchdogTimer = setInterval(() => {
                    if (token !== mjpegStreamToken || attemptEnded || isQuitting) {
                        clearInterval(mjpegWatchdogTimer);
                        mjpegWatchdogTimer = null;
                        return;
                    }
                    if (Date.now() - lastFrameAt >= MJPEG_STALL_TIMEOUT_MS) {
                        console.warn('Flujo MJPEG detenido sin frames, reconectando...');
                        scheduleReconnect('Sin video MJPEG (congelado)');
                    }
                }, 1000);

                let acc = Buffer.alloc(0);
                let expectedLen = -1;
                let captureUs = 0;
                const fpsState = { count: 0, lastTick: Date.now() };
                const soiMarker = Buffer.from([0xff, 0xd8]);
                const eoiMarker = Buffer.from([0xff, 0xd9]);

                res.on('data', (chunk) => {
                    if (token !== mjpegStreamToken || attemptEnded) return;
                    acc = acc.length === 0 ? chunk : Buffer.concat([acc, chunk]);

                    if (acc.length > 8 * 1024 * 1024) {
                        acc = Buffer.alloc(0);
                        expectedLen = -1;
                        return;
                    }

                    while (acc.length > 0) {
                        if (expectedLen < 0) {
                            const hdrEnd = acc.indexOf('\r\n\r\n');
                            if (hdrEnd === -1) {
                                const soi = acc.indexOf(soiMarker);
                                if (soi === -1) {
                                    if (acc.length > 4096) acc = acc.subarray(acc.length - 64);
                                    break;
                                }
                                const eoi = acc.indexOf(eoiMarker, soi + 2);
                                if (eoi === -1) break;
                                const frame = Buffer.from(acc.subarray(soi, eoi + 2));
                                acc = acc.subarray(eoi + 2);
                                lastFrameAt = Date.now();
                                if (!settled) {
                                    if (mainWindow && !mainWindow.isDestroyed()) {
                                        mainWindow.webContents.send('mobile:codec', 'mjpeg', { streamToken: token });
                                    }
                                    finish({ success: true, streamToken: token });
                                }
                                dispatchParsedMjpegFrame(frame, fpsState, 0, token);
                                continue;
                            }

                            const headerText = acc.subarray(0, hdrEnd).toString('latin1');
                            const match = headerText.match(/Content-Length:\s*(\d+)/i);
                            const captureMatch = headerText.match(/X-Capture-Us:\s*(\d+)/i);
                            captureUs = captureMatch ? Number(captureMatch[1]) : 0;
                            if (match) {
                                expectedLen = parseInt(match[1], 10);
                                acc = acc.subarray(hdrEnd + 4);
                            } else {
                                acc = acc.subarray(hdrEnd + 4);
                                continue;
                            }
                        }

                        if (expectedLen >= 0) {
                            if (acc.length < expectedLen) break;
                            const frame = Buffer.from(acc.subarray(0, expectedLen));
                            acc = acc.subarray(expectedLen);
                            expectedLen = -1;
                            lastFrameAt = Date.now();
                            if (!settled) {
                                if (mainWindow && !mainWindow.isDestroyed()) {
                                    mainWindow.webContents.send('mobile:codec', 'mjpeg', { streamToken: token });
                                }
                                finish({ success: true, streamToken: token });
                            }
                            dispatchParsedMjpegFrame(frame, fpsState, captureUs, token);
                        }
                    }
                });

                res.on('end', () => scheduleReconnect('El teléfono cerró el flujo de video'));
                res.on('error', (err) => scheduleReconnect(err?.message));
            });

            mjpegRequest = req;
            req.on('timeout', () => scheduleReconnect('Tiempo de espera agotado'));
            req.on('error', (err) => scheduleReconnect(err?.message));
        };

        connectAttempt();
    });
}

// ==================== H.264 FROM THE PHONE (EdmaCam Mobile 1.7+) ====================
// Packet: 32-byte big-endian header (see StreamServer.java) + Annex B access unit.
const H264_CONTENT_TYPE = 'application/x-edmacam-h264';
const H264_HEADER_BYTES = 32;
const H264_MAGIC = 0x45483634;
const H264_KEY = 1;
const H264_HEARTBEAT = 3;
const H264_MAX_PACKET_BYTES = 8 * 1024 * 1024;
const H264_FIRST_FRAME_TIMEOUT_MS = 6000;
const H264_KEY_RETRY_MS = 2000;
const H264_STALL_TIMEOUT_MS = 4500;

function createH264PacketParser(onPacket) {
    let chunks = [];
    let buffered = 0;
    let header = null;

    const take = (size) => {
        const joined = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, buffered);
        const rest = joined.subarray(size);
        chunks = rest.length ? [rest] : [];
        buffered = rest.length;
        return joined.subarray(0, size);
    };

    return (chunk) => {
        chunks.push(chunk);
        buffered += chunk.length;
        for (;;) {
            if (!header) {
                if (buffered < H264_HEADER_BYTES) return;
                const h = take(H264_HEADER_BYTES);
                header = {
                    type: h.readUInt8(4),
                    mirror: (h.readUInt8(5) & 1) === 1,
                    rotation: h.readUInt16BE(6),
                    length: h.readUInt32BE(8),
                    width: h.readUInt16BE(12),
                    height: h.readUInt16BE(14),
                    captureUs: Number(h.readBigInt64BE(16))
                };
                if (h.readUInt32BE(0) !== H264_MAGIC || header.length > H264_MAX_PACKET_BYTES) {
                    throw new Error('Flujo H.264 no válido');
                }
            }
            if (buffered < header.length) return;
            const packet = header;
            header = null;
            packet.data = packet.length ? take(packet.length) : null;
            onPacket(packet);
        }
    };
}

/** Resolves with success only after the first key frame, so the caller can still choose JPEG. */
function startMobileH264Stream(videoUrl) {
    const safeUrl = sanitizeStreamUrl(videoUrl);
    if (!safeUrl) return Promise.resolve({ success: false, error: 'URL de cámara no válida (solo http/https)' });
    stopMobileMjpegStream(false);
    const token = mjpegStreamToken;
    mjpegActiveUrl = safeUrl;
    const h264Url = new URL('/h264', safeUrl).toString();
    const fpsState = { count: 0, lastTick: Date.now() };

    return new Promise((resolve) => {
        let settled = false;
        let activeReq = null;
        let reconnectFailures = 0;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            clearTimeout(firstFrameTimer);
            resolve(result);
        };
        const firstFrameTimer = setTimeout(() => {
            if (activeReq) {
                try { activeReq.destroy(); } catch (_) { }
            }
            finish({ success: false, error: 'Sin video H.264' });
        }, H264_FIRST_FRAME_TIMEOUT_MS);

        const connect = () => {
            if (token !== mjpegStreamToken || isQuitting) {
                finish({ success: false, error: 'Cancelado' });
                return;
            }
            let ended = false;
            let gotVideo = false;
            let lastVideoAt = Date.now();
            let requestedKeyForStall = false;
            let reconnectKeyTimer = null;
            if (mjpegWatchdogTimer) {
                clearInterval(mjpegWatchdogTimer);
                mjpegWatchdogTimer = null;
            }
            const clearTimers = () => {
                if (reconnectKeyTimer) {
                    clearTimeout(reconnectKeyTimer);
                    reconnectKeyTimer = null;
                }
                if (mjpegWatchdogTimer) {
                    clearInterval(mjpegWatchdogTimer);
                    mjpegWatchdogTimer = null;
                }
            };
            const onEnd = (reason, isStall = false) => {
                if (ended) return;
                ended = true;
                clearTimers();
                try { req.destroy(); } catch (_) { }
                if (token !== mjpegStreamToken || isQuitting) {
                    finish({ success: false, error: 'Cancelado' });
                } else if (!settled) {
                    finish({ success: false, error: reason });
                } else if (gotVideo && !isStall && reconnectFailures < 2) {
                    reconnectFailures++;
                    mjpegReconnectTimer = setTimeout(() => {
                        mjpegReconnectTimer = null;
                        connect();
                    }, 650);
                } else {
                    // H.264 stalled or stopped recovering: fall back cleanly to JPEG
                    console.warn('Flujo H.264 inestable/congelado, cambiando a MJPEG:', reason);
                    restartPhoneStream(safeUrl, token, false);
                }
            };
            if (settled) {
                reconnectKeyTimer = setTimeout(() => {
                    onEnd('Reconexión H.264 sin keyframe', true);
                }, H264_FIRST_FRAME_TIMEOUT_MS);
            }
            const req = http.get(h264Url, { timeout: 6000 }, (res) => {
                if (token !== mjpegStreamToken || ended) {
                    res.destroy();
                    return;
                }
                const type = String(res.headers['content-type'] || '');
                if (res.statusCode !== 200 || !type.startsWith(H264_CONTENT_TYPE)) {
                    onEnd('La app del teléfono no ofrece H.264');
                    return;
                }
                mjpegResponse = res;
                lastVideoAt = Date.now();
                try { res.socket.setNoDelay(true); } catch (_) { }
                mjpegWatchdogTimer = setInterval(() => {
                    if (token !== mjpegStreamToken || ended || isQuitting) {
                        clearTimers();
                        return;
                    }
                    const idleMs = Date.now() - lastVideoAt;
                    if (gotVideo && idleMs >= H264_KEY_RETRY_MS && !requestedKeyForStall) {
                        requestedKeyForStall = true;
                        requestPhoneKeyFrame();
                    }
                    if (idleMs >= H264_STALL_TIMEOUT_MS) {
                        onEnd('Sin frames H.264 (video congelado)', true);
                    }
                }, 1000);
                const parse = createH264PacketParser((packet) => {
                    if (packet.type === H264_HEARTBEAT) return;
                    const key = packet.type === H264_KEY;
                    lastVideoAt = Date.now();
                    requestedKeyForStall = false;
                    if (!gotVideo) {
                        if (!key) return;
                        gotVideo = true;
                        reconnectFailures = 0;
                        if (reconnectKeyTimer) {
                            clearTimeout(reconnectKeyTimer);
                            reconnectKeyTimer = null;
                        }
                        startPhoneClockSyncOnce();
                        if (mainWindow && !mainWindow.isDestroyed()) {
                            mainWindow.webContents.send('mobile:codec', 'h264', { streamToken: token });
                        }
                        finish({ success: true, codec: 'h264', streamToken: token });
                    }
                    countMobileFrame(fpsState);
                    if (!mainWindow || mainWindow.isDestroyed()) return;
                    mainWindow.webContents.send('mobile:h264', {
                        key,
                        data: packet.data,
                        width: packet.width,
                        height: packet.height,
                        rotation: packet.rotation,
                        mirror: packet.mirror,
                        captureEpochMs: phoneTimeToEpochMs(packet.captureUs),
                        streamToken: token
                    });
                });
                res.on('data', (chunk) => {
                    if (token !== mjpegStreamToken || ended) return;
                    try { parse(chunk); } catch (err) { onEnd(err.message); }
                });
                res.on('end', () => onEnd('El teléfono cerró el video H.264'));
                res.on('error', (err) => onEnd(err.message));
            });
            activeReq = req;
            mjpegRequest = req;
            req.on('timeout', () => onEnd('Tiempo de espera agotado'));
            req.on('error', (err) => onEnd(err.message));
        };

        let clockStarted = false;
        const startPhoneClockSyncOnce = () => {
            if (clockStarted) return;
            clockStarted = true;
            startPhoneClockSync(safeUrl, token);
        };

        connect();
    });
}

function restartPhoneStream(url, token, allowH264 = true) {
    const attempt = async () => {
        if (token !== mjpegStreamToken || isQuitting) return;
        const res = await startMobileStream(url, allowH264);
        if (res.success) {
            return;
        }
        token = mjpegStreamToken;
        if (mjpegActiveUrl === url) mjpegReconnectTimer = setTimeout(attempt, 1500);
    };
    mjpegReconnectTimer = setTimeout(attempt, 800);
}

async function startMobileStream(url, allowH264) {
    if (allowH264) {
        const token = mjpegStreamToken + 1; // the token startMobileH264Stream is about to take
        const res = await startMobileH264Stream(url);
        if (res.success || token !== mjpegStreamToken) return res;
        console.log('Teléfono sin H.264, se usa JPEG:', res.error);
    }
    const res = await startMobileMjpegStream(url);
    return res.success ? { ...res, codec: 'mjpeg', streamToken: res.streamToken } : res;
}

function requestPhoneKeyFrame() {
    if (!mjpegActiveUrl) return;
    const req = http.get(new URL('/control?action=keyframe', mjpegActiveUrl).toString(), { timeout: 2000 }, (res) => res.resume());
    req.on('timeout', () => req.destroy());
    req.on('error', () => { });
}

ipcMain.handle('mobile:startStream', async (_, url, options) => startMobileStream(url, Boolean(options?.h264)));
ipcMain.on('mobile:requestKeyFrame', requestPhoneKeyFrame);
ipcMain.handle('mobile:stopStream', async (_, sendStandby = false) => {
    stopMobileMjpegStream(Boolean(sendStandby));
    return { success: true };
});
ipcMain.on('mobile:setTransform', (_, cfg) => {
    if (!cfg) return;
    if (typeof cfg.directOutput === 'boolean') {
        mobileBridgeState.directOutput = cfg.directOutput;
    }
    if (typeof cfg.rotationDeg === 'number') {
        mobileBridgeState.rotSteps = Math.round(cfg.rotationDeg / 90) & 3;
    }
    if (typeof cfg.mirrorH === 'boolean') {
        mobileBridgeState.mirror = cfg.mirrorH ? 1 : 0;
    }
    if (typeof cfg.fitMode === 'string') {
        mobileBridgeState.fitCover = cfg.fitMode === 'cover' ? 1 : 0;
    }
    if (typeof cfg.outputEnabled === 'boolean') {
        mobileBridgeState.outputEnabled = cfg.outputEnabled;
        if (!cfg.outputEnabled) sendPacketToBridgeTcp(null, 255);
    }
});
ipcMain.on('mobile:previewAck', () => {
    previewBusy = false;
    if (pendingPreviewFrame && mainWindow && !mainWindow.isDestroyed()) {
        sendPreviewFrame(pendingPreviewFrame);
    }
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
                    const parsedPort = parseInt(parts[1] || '8080', 10);
                    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) return;
                    const port = String(parsedPort);
                    const name = String(parts[2] || 'EdmaCam Celular').replace(/[\r\n\x00-\x1f<>]/g, '').slice(0, 48) || 'EdmaCam Celular';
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

app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (navEvent, targetUrl) => {
        if (!isTrustedAppUrl(targetUrl)) {
            navEvent.preventDefault();
        }
    });
});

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
    startStreamBridgeInternal();

    ['display-metrics-changed', 'display-added', 'display-removed'].forEach((name) => {
        screen.on(name, syncCropDimWindows);
    });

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
    stopMobileMjpegStream(false);
    if (bridgeTcpReconnectTimer) {
        clearTimeout(bridgeTcpReconnectTimer);
        bridgeTcpReconnectTimer = null;
    }
    if (bridgeTcpSocket) {
        try { bridgeTcpSocket.destroy(); } catch (_) { }
        bridgeTcpSocket = null;
    }
    closeAllRecordingStreamsSync();
    if (pipVisibilityTimer) {
        clearTimeout(pipVisibilityTimer);
        pipVisibilityTimer = null;
    }
    if (pipWindow && !pipWindow.isDestroyed()) {
        try { pipWindow.destroy(); } catch (_) { }
        pipWindow = null;
    }
    for (const [id, entry] of extraPipWindows.entries()) {
        try { if (entry.win && !entry.win.isDestroyed()) entry.win.destroy(); } catch (_) { }
        extraPipWindows.delete(id);
    }
    if (sceneMenuWindow && !sceneMenuWindow.isDestroyed()) {
        try { sceneMenuWindow.destroy(); } catch (_) { }
        sceneMenuWindow = null;
    }
    if (prompterWindow && !prompterWindow.isDestroyed()) {
        try { prompterWindow.destroy(); } catch (_) { }
        prompterWindow = null;
    }
    if (screenCropWindow && !screenCropWindow.isDestroyed()) {
        try { screenCropWindow.destroy(); } catch (_) { }
        screenCropWindow = null;
    }
    destroyCropDimWindows();
    if (ringLightWindow && !ringLightWindow.isDestroyed()) {
        try { ringLightWindow.destroy(); } catch (_) { }
        ringLightWindow = null;
    }
    if (screenDrawWindow && !screenDrawWindow.isDestroyed()) {
        try { screenDrawWindow.destroy(); } catch (_) { }
        screenDrawWindow = null;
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
    if (streamBridgeProcess) {
        try {
            if (streamBridgeProcess.stdin && streamBridgeProcess.stdin.writable) {
                streamBridgeProcess.stdin.write('QUIT\n');
            }
            streamBridgeProcess.kill();
        } catch (_) { }
        streamBridgeProcess = null;
    }
});

app.on('window-all-closed', () => {
    if (isQuitting && process.platform !== 'darwin') {
        app.quit();
    }
});
