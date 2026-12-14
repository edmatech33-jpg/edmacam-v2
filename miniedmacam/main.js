// @ts-nocheck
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

const {
    app,
    BrowserWindow,
    session,
    ipcMain,
    shell,
    powerSaveBlocker,
    Tray,
    Menu,
    nativeImage,
    screen
} = electron;

const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const dgram = require('dgram');
const { spawn, exec, execFile, execSync, execFileSync } = require('child_process');

let mainWindow = null;
let appTray = null;
let isQuitting = false;
let isWindowHidden = false;
let pendingWindowFocus = false;
let streamBridgeProcess = null;
let discoverySocket = null;
let discoveryInterval = null;
let pipWindow = null;
let pipWindowReady = false;
let pipDragSession = null;
let pipResizeSession = null;

const PIP_PAD = 10;
const pipState = {
    active: false,
    shape: 'rounded',
    borderColor: '#6366f1',
    borderEnabled: true,
    sizePct: 24,
    normX: null,
    normY: null,
    rotationDeg: 0,
    mirrorH: false,
    fitMode: 'cover'
};

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    app.quit();
    return;
}

function focusMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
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

// Keep renderer active when minimized or occluded by Filmora, CapCut, OBS, etc.
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-media-suspend');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch(
    'disable-features',
    'CalculateNativeWinOcclusion,MediaFoundationD3D11VideoCapture,ZeroCopyVideoCapture'
);

process.on('uncaughtException', (err) => {
    console.error('[Uncaught Exception]:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('[Unhandled Rejection]:', reason);
});

function getUnpackedPath(...segments) {
    if (app.isPackaged) {
        const unpacked = path.join(process.resourcesPath, 'app.asar.unpacked', ...segments);
        if (fs.existsSync(unpacked)) {
            return unpacked;
        }
    }
    return path.join(__dirname, ...segments);
}

function getAppIconPath() {
    const icoPath = path.join(__dirname, 'icon.ico');
    if (process.platform === 'win32' && fs.existsSync(icoPath)) {
        return icoPath;
    }
    return path.join(__dirname, 'icon.png');
}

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

function getAdbPath() {
    const toolsAdb = getUnpackedPath('tools', 'adb', 'adb.exe');
    if (fs.existsSync(toolsAdb)) return toolsAdb;
    const sdkAdb = 'D:\\ANDROID_INSTALL\\sdk\\platform-tools\\adb.exe';
    if (fs.existsSync(sdkAdb)) return sdkAdb;
    return 'adb';
}

function createTray() {
    if (appTray) return;
    try {
        const iconPath = getAppIconPath();
        const icon = nativeImage.createFromPath(iconPath);
        appTray = new Tray(icon);
        appTray.setToolTip('EdmaCam Lite - Transmisión de Cámara Virtual');

        const contextMenu = Menu.buildFromTemplate([
            {
                label: 'Mostrar EdmaCam Lite',
                click: () => focusMainWindow()
            },
            { type: 'separator' },
            {
                label: 'Salir',
                click: () => {
                    isQuitting = true;
                    app.quit();
                }
            }
        ]);

        appTray.setContextMenu(contextMenu);
        appTray.on('double-click', () => focusMainWindow());
    } catch (err) {
        console.warn('[Tray Init Warning]:', err.message);
    }
}

function createWindow() {
    const appIconPath = getAppIconPath();
    mainWindow = new BrowserWindow({
        width: 1040,
        height: 680,
        minWidth: 860,
        minHeight: 580,
        title: 'EdmaCam Lite - Receptor Móvil & USB',
        icon: appIconPath,
        backgroundColor: '#07090e',
        show: true,
        frame: false,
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

    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        const allowed = ['media', 'mediaKeySystem', 'notifications'];
        callback(allowed.includes(permission));
    });

    mainWindow.on('hide', () => {
        isWindowHidden = true;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', true);
        }
    });

    mainWindow.on('show', () => {
        isWindowHidden = false;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', false);
        }
    });

    mainWindow.on('minimize', () => {
        isWindowHidden = true;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', true);
        }
    });

    mainWindow.on('restore', () => {
        isWindowHidden = false;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window:hiddenChanged', false);
        }
    });

    mainWindow.on('close', () => {
        isQuitting = true;
    });

    mainWindow.loadFile('index.html');
    setupPhoneAutoDiscovery(mainWindow);
}

// ==================== WINDOW CONTROLS ====================
ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        return false;
    }
    mainWindow.maximize();
    return true;
});

ipcMain.handle('window:isMaximized', () => {
    return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized());
});

ipcMain.handle('window:hideToTray', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        createTray();
        mainWindow.hide();
        return true;
    }
    return false;
});

ipcMain.handle('window:close', () => {
    isQuitting = true;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.handle('shell:openExternal', async (_, url) => {
    try {
        if (url) await shell.openExternal(url);
        return true;
    } catch (_) {
        return false;
    }
});

// ==================== ANDROID ADB & MOBILE BRIDGE ====================
ipcMain.handle('adb:checkDevices', async () => {
    return new Promise((resolve) => {
        const adbPath = getAdbPath();
        if (adbPath !== 'adb' && !fs.existsSync(adbPath)) {
            resolve({ devices: [] });
            return;
        }
        exec(`"${adbPath}" devices`, { timeout: 5000 }, (err, stdout) => {
            if (err || !stdout) {
                resolve({ devices: [] });
                return;
            }
            const lines = stdout.split('\n').map(l => l.trim()).filter(Boolean);
            const devices = [];
            for (let i = 1; i < lines.length; i++) {
                const parts = lines[i].split(/\s+/);
                if (parts.length >= 2) {
                    devices.push({ id: parts[0], state: parts[1] });
                }
            }
            resolve({ devices });
        });
    });
});

function probeLocalApkStatus(timeoutMs = 3000) {
    return new Promise((resolve) => {
        const req = http.get('http://127.0.0.1:8080/status', { timeout: timeoutMs }, (res) => {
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
        req.on('timeout', () => {
            req.destroy();
            resolve({ alive: false });
        });
    });
}

ipcMain.handle('mobile:setupUsbBridge', async () => {
    const adbPath = getAdbPath();
    if (adbPath !== 'adb' && !fs.existsSync(adbPath)) {
        return { success: false, error: 'adb.exe no encontrado', step: 'adb_missing' };
    }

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
        return {
            success: false,
            error: 'No se detectó ningún teléfono por USB. Conecta el cable y activa Depuración USB.',
            step: 'no_device'
        };
    }

    const connectedDevice = devices.find(d => d.state === 'device');
    if (!connectedDevice) {
        const unauthorized = devices.find(d => d.state === 'unauthorized');
        if (unauthorized) {
            return {
                success: false,
                error: 'Teléfono detectado pero NO autorizado. Acepta la Depuración USB en tu celular.',
                step: 'unauthorized'
            };
        }
        return {
            success: false,
            error: `Teléfono en estado "${devices[0].state}". Reconecta el cable USB.`,
            step: 'bad_state'
        };
    }

    await new Promise((resolve) => {
        exec(`"${adbPath}" -s "${connectedDevice.id}" forward --remove tcp:8080`, { timeout: 4000 }, () => resolve());
    });

    const forwardResult = await new Promise((resolve) => {
        exec(`"${adbPath}" -s "${connectedDevice.id}" forward tcp:8080 tcp:8080`, { timeout: 6000 }, (err) => {
            if (err) resolve({ success: false, error: err.message });
            else resolve({ success: true });
        });
    });

    if (!forwardResult.success) {
        return {
            success: false,
            error: 'Error creando túnel USB ADB: ' + forwardResult.error,
            step: 'forward_failed'
        };
    }

    await new Promise((resolve) => {
        exec(`"${adbPath}" -s "${connectedDevice.id}" shell am start -n com.edmacam.camera/.MainActivity`, { timeout: 6000 }, () => resolve());
    });

    let apkAlive = await probeLocalApkStatus(3000);
    if (!apkAlive.alive) {
        await new Promise(r => setTimeout(r, 1800));
        apkAlive = await probeLocalApkStatus(3000);
    }

    if (!apkAlive.alive) {
        return {
            success: false,
            error: 'Túnel USB creado, pero EdmaCam Mobile no responde. Abre la app en tu teléfono.',
            step: 'apk_not_responding',
            deviceConnected: true
        };
    }

    return {
        success: true,
        url: 'http://127.0.0.1:8080/video',
        deviceId: connectedDevice.id,
        apkInfo: apkAlive.info,
        step: 'connected'
    };
});

ipcMain.handle('mobile:installApk', async () => {
    return new Promise((resolve) => {
        const adbPath = getAdbPath();
        const apkPath = getUnpackedPath('EdmaCamMobile.apk');
        if (adbPath !== 'adb' && !fs.existsSync(adbPath)) {
            resolve({ success: false, error: 'adb.exe no encontrado' });
            return;
        }
        if (!fs.existsSync(apkPath)) {
            resolve({ success: false, error: 'EdmaCamMobile.apk no encontrado' });
            return;
        }
        exec(`"${adbPath}" install -r "${apkPath}"`, { timeout: 45000 }, (err) => {
            if (err) {
                resolve({ success: false, error: err.message });
                return;
            }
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
    return { success: false, error: 'Archivo EdmaCamMobile.apk no encontrado' };
});

// ==================== VIRTUAL CAMERA OUTPUT BRIDGE ====================
ipcMain.handle('edmacamOutput:getDriverName', async () => {
    return new Promise((resolve) => {
        if (process.platform !== 'win32') {
            resolve({ friendlyName: '', directShowInstalled: false, mfInstalled: false, universalReady: false });
            return;
        }
        const dsKey = 'HKLM\\SOFTWARE\\Classes\\CLSID\\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\\Instance\\{5C2CD55C-92AD-4999-8666-912BD3E70010}';
        const mfKey = 'HKLM\\SOFTWARE\\Classes\\CLSID\\{ED8A0001-5C2C-4999-8666-912BD3E70011}\\InprocServer32';
        exec(`reg query "${dsKey}" /v FriendlyName`, (dsErr, dsOut) => {
            const m = (!dsErr && dsOut) ? dsOut.match(/FriendlyName\s+REG_SZ\s+(.+)/i) : null;
            const friendlyName = m ? m[1].trim() : '';
            const directShowInstalled = friendlyName === 'edmacam PRO';
            exec(`reg query "${mfKey}"`, (mfErr, mfOut) => {
                const mfInstalled = Boolean(!mfErr && mfOut && /EdmaCamMFSource\.dll/i.test(mfOut));
                resolve({
                    friendlyName,
                    directShowInstalled,
                    mfInstalled,
                    universalReady: Boolean(directShowInstalled && mfInstalled)
                });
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
        }, 600);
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

function startStreamBridgeInternal() {
    if (streamBridgeProcess) return Promise.resolve({ success: true, running: true });

    return new Promise((resolve) => {
        const scriptPath = getUnpackedPath('edmacam_stream_bridge.py');
        if (!fs.existsSync(scriptPath)) {
            resolve({ success: false, error: 'edmacam_stream_bridge.py no encontrado' });
            return;
        }

        const pythonCmd = getPythonCommand();
        console.log(`[EdmaCam Lite Output] Iniciando bridge con Python: ${pythonCmd}`);

        let resolved = false;
        try {
            streamBridgeProcess = spawn(pythonCmd, ['-u', scriptPath], {
                cwd: path.dirname(scriptPath),
                stdio: ['pipe', 'pipe', 'pipe']
            });

            streamBridgeProcess.on('error', (err) => {
                console.error('[EdmaCam Lite Output Error]:', err);
                streamBridgeProcess = null;
                if (!resolved) {
                    resolved = true;
                    resolve({
                        success: false,
                        error: `No se pudo iniciar Python (${pythonCmd}): ${err.message}`
                    });
                }
            });

            streamBridgeProcess.stdout.on('data', (data) => {
                const text = data.toString().trim();
                if (text) console.log(`[EdmaCam Lite Output]: ${text}`);
            });

            streamBridgeProcess.stderr.on('data', (data) => {
                const text = data.toString().trim();
                if (text) console.error(`[EdmaCam Lite Output stderr]: ${text}`);
            });

            streamBridgeProcess.on('exit', (code) => {
                console.log(`[EdmaCam Lite Output exited with code ${code}]`);
                streamBridgeProcess = null;
            });

            setTimeout(() => {
                if (!resolved) {
                    resolved = true;
                    resolve({ success: Boolean(streamBridgeProcess), running: Boolean(streamBridgeProcess) });
                }
            }, 500);
        } catch (err) {
            streamBridgeProcess = null;
            if (!resolved) {
                resolved = true;
                resolve({ success: false, error: err.message });
            }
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
                resolve({ success: false, error: error.message });
            } else {
                await stopStreamBridgeInternal();
                await startStreamBridgeInternal();
                resolve({ success: true });
            }
        });
    });
});

ipcMain.handle('edmacamOutput:startBridge', async () => startStreamBridgeInternal());
ipcMain.handle('edmacamOutput:stopBridge', async () => {
    await stopStreamBridgeInternal();
    return { success: true };
});
ipcMain.handle('edmacamOutput:status', async () => ({
    running: Boolean(streamBridgeProcess)
}));

// ==================== DIRECT ZERO-LAG MJPEG & TCP BRIDGE ====================
let bridgeTcpSocket = null;
let bridgeTcpConnecting = false;
let bridgeTcpReconnectTimer = null;

let mjpegRequest = null;
let mjpegResponse = null;
let mjpegActiveUrl = '';
let mjpegStreamToken = 0;
let mjpegReconnectTimer = null;
let previewBusy = false;
let previewBusySince = 0;

const streamTransform = {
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
    // Drop frame immediately if socket buffer has > 384 KB pending -> zero backlog lag
    if (bridgeTcpSocket.writableLength > 393216) return;

    const hdr = Buffer.allocUnsafe(8);
    hdr.writeUInt32LE(payload ? payload.length : 0, 0);
    hdr.writeUInt8(fmt, 4);
    hdr.writeUInt8(streamTransform.rotSteps & 3, 5);
    hdr.writeUInt8(streamTransform.mirror ? 1 : 0, 6);
    hdr.writeUInt8(streamTransform.fitCover ? 1 : 0, 7);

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
    if (mjpegResponse) {
        try { mjpegResponse.destroy(); } catch (_) { }
        mjpegResponse = null;
    }
    if (mjpegRequest) {
        try { mjpegRequest.destroy(); } catch (_) { }
        mjpegRequest = null;
    }
    previewBusy = false;
    if (sendStandby) {
        sendPacketToBridgeTcp(null, 255);
    }
}

function dispatchParsedMjpegFrame(jpegBuf, fpsState) {
    if (streamTransform.outputEnabled) {
        sendPacketToBridgeTcp(jpegBuf, 0);
    }

    fpsState.count++;
    const now = Date.now();
    if (now - fpsState.lastTick >= 1000) {
        const fps = Math.round((fpsState.count * 1000) / (now - fpsState.lastTick));
        fpsState.count = 0;
        fpsState.lastTick = now;
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('mobile:stats', { fps });
        }
    }

    if (!isWindowHidden && mainWindow && !mainWindow.isDestroyed()) {
        if (previewBusy && (now - previewBusySince > 250)) {
            previewBusy = false;
        }
        if (!previewBusy) {
            previewBusy = true;
            previewBusySince = now;
            mainWindow.webContents.send('mobile:frame', jpegBuf);
        }
    }

    if (pipWindow && !pipWindow.isDestroyed() && pipWindowReady && pipWindow.isVisible()) {
        pipWindow.webContents.send('pip:frame', { buffer: jpegBuf, mime: 'image/jpeg' });
    }
}

function startMobileMjpegStream(videoUrl) {
    stopMobileMjpegStream(false);
    const token = mjpegStreamToken;
    mjpegActiveUrl = videoUrl;
    ensureBridgeTcpSocket();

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

            const req = http.get(videoUrl, { timeout: 6000 }, (res) => {
                if (token !== mjpegStreamToken) {
                    res.destroy();
                    return;
                }
                if (res.statusCode && res.statusCode >= 400) {
                    res.destroy();
                    finish({ success: false, error: `HTTP ${res.statusCode}` });
                    return;
                }

                mjpegResponse = res;
                if (res.socket) {
                    try { res.socket.setNoDelay(true); } catch (_) { }
                }

                let acc = Buffer.alloc(0);
                let expectedLen = -1;
                const fpsState = { count: 0, lastTick: Date.now() };
                const soiMarker = Buffer.from([0xff, 0xd8]);
                const eoiMarker = Buffer.from([0xff, 0xd9]);

                res.on('data', (chunk) => {
                    if (token !== mjpegStreamToken) return;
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
                                // Fallback for streams without multipart headers: raw SOI/EOI scan
                                const soi = acc.indexOf(soiMarker);
                                if (soi === -1) {
                                    if (acc.length > 4096) acc = acc.subarray(acc.length - 64);
                                    break;
                                }
                                const eoi = acc.indexOf(eoiMarker, soi + 2);
                                if (eoi === -1) break;
                                const frame = Buffer.from(acc.subarray(soi, eoi + 2));
                                acc = acc.subarray(eoi + 2);
                                if (!settled) finish({ success: true });
                                dispatchParsedMjpegFrame(frame, fpsState);
                                continue;
                            }

                            const headerText = acc.subarray(0, hdrEnd).toString('latin1');
                            const match = headerText.match(/Content-Length:\s*(\d+)/i);
                            if (match) {
                                expectedLen = parseInt(match[1], 10);
                                acc = acc.subarray(hdrEnd + 4);
                            } else {
                                // Multipart without Content-Length: strip header and let SOI/EOI handle it
                                acc = acc.subarray(hdrEnd + 4);
                                continue;
                            }
                        }

                        if (expectedLen >= 0) {
                            if (acc.length < expectedLen) break;
                            const frame = Buffer.from(acc.subarray(0, expectedLen));
                            acc = acc.subarray(expectedLen);
                            expectedLen = -1;
                            if (!settled) finish({ success: true });
                            dispatchParsedMjpegFrame(frame, fpsState);
                        }
                    }
                });

                const scheduleReconnect = () => {
                    if (token !== mjpegStreamToken || isQuitting) return;
                    if (!settled) {
                        finish({ success: false, error: 'El teléfono cerró el flujo de video' });
                        return;
                    }
                    if (!mjpegReconnectTimer) {
                        mjpegReconnectTimer = setTimeout(() => {
                            mjpegReconnectTimer = null;
                            connectAttempt();
                        }, 650);
                    }
                };

                res.on('end', scheduleReconnect);
                res.on('error', scheduleReconnect);
            });

            mjpegRequest = req;
            req.on('timeout', () => {
                req.destroy();
                if (!settled) finish({ success: false, error: 'Tiempo de espera agotado conectando al teléfono' });
            });
            req.on('error', (err) => {
                if (!settled) {
                    finish({ success: false, error: err.message });
                } else if (token === mjpegStreamToken && !isQuitting && !mjpegReconnectTimer) {
                    mjpegReconnectTimer = setTimeout(() => {
                        mjpegReconnectTimer = null;
                        connectAttempt();
                    }, 800);
                }
            });
        };

        connectAttempt();
    });
}

ipcMain.handle('mobile:startStream', async (_, url) => startMobileMjpegStream(url));
ipcMain.handle('mobile:stopStream', async (_, sendStandby = true) => {
    stopMobileMjpegStream(Boolean(sendStandby));
    return { success: true };
});
ipcMain.on('mobile:setTransform', (_, cfg) => {
    if (!cfg) return;
    if (typeof cfg.rotationDeg === 'number') {
        streamTransform.rotSteps = Math.round(cfg.rotationDeg / 90) & 3;
        pipState.rotationDeg = cfg.rotationDeg;
    }
    if (typeof cfg.mirrorH === 'boolean') {
        streamTransform.mirror = cfg.mirrorH ? 1 : 0;
        pipState.mirrorH = cfg.mirrorH;
    }
    if (typeof cfg.fitMode === 'string') {
        streamTransform.fitCover = cfg.fitMode === 'cover' ? 1 : 0;
        pipState.fitMode = cfg.fitMode;
    }
    if (typeof cfg.outputEnabled === 'boolean') {
        streamTransform.outputEnabled = cfg.outputEnabled;
        if (!cfg.outputEnabled) sendPacketToBridgeTcp(null, 255);
    }
    if (pipWindow && !pipWindow.isDestroyed() && pipWindowReady) {
        pipWindow.webContents.send('pip:config', pipState);
    }
});
ipcMain.on('mobile:previewAck', () => {
    previewBusy = false;
});

// ==================== FLOATING MINIATURA (PIP) ====================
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

function computePipBounds() {
    const display = getPipReferenceDisplay();
    const dBounds = display.bounds;
    const workArea = display.workArea || dBounds;
    const scale = Math.max(12, Math.min(55, Number(pipState.sizePct) || 24)) / 100;
    const contentW = Math.max(140, Math.round(dBounds.width * scale));
    const contentH = Math.round(contentW * getPipAspectRatio(pipState.shape));

    const width = contentW + PIP_PAD * 2;
    const height = contentH + PIP_PAD * 2;
    const margin = 20;

    let x = workArea.x + workArea.width - width - margin;
    let y = workArea.y + workArea.height - height - margin;

    if (typeof pipState.normX === 'number' && typeof pipState.normY === 'number') {
        const usableW = Math.max(0, dBounds.width - width);
        const usableH = Math.max(0, dBounds.height - height);
        x = dBounds.x + Math.round(Math.max(0, Math.min(1, pipState.normX)) * usableW);
        y = dBounds.y + Math.round(Math.max(0, Math.min(1, pipState.normY)) * usableH);
    }

    return { x, y, width, height };
}

function syncPipBoundsAndConfig() {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    if (!pipDragSession && !pipResizeSession) {
        const target = computePipBounds();
        const cur = pipWindow.getBounds();
        if (
            cur.x !== target.x ||
            cur.y !== target.y ||
            cur.width !== target.width ||
            cur.height !== target.height
        ) {
            pipWindow.setBounds(target);
        }
    }
    if (pipWindowReady) {
        pipWindow.webContents.send('pip:config', pipState);
    }
}

function ensurePipWindow() {
    if (pipWindow && !pipWindow.isDestroyed()) return pipWindow;

    const bounds = computePipBounds();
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
    });

    return pipWindow;
}

ipcMain.on('pip:ready', () => {
    pipWindowReady = true;
    syncPipBoundsAndConfig();
});

ipcMain.on('pip:updateState', (_, next) => {
    if (!next || typeof next !== 'object') return;
    Object.assign(pipState, next);

    if (pipState.active && !isQuitting) {
        const win = ensurePipWindow();
        syncPipBoundsAndConfig();
        if (!win.isVisible()) {
            win.showInactive();
            try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) { }
        }
    } else if (pipWindow && !pipWindow.isDestroyed() && pipWindow.isVisible()) {
        pipWindow.hide();
    }
});

ipcMain.on('pip:frame', (_, payload) => {
    if (pipWindow && !pipWindow.isDestroyed() && pipWindowReady && pipWindow.isVisible()) {
        pipWindow.webContents.send('pip:frame', payload);
    }
});

ipcMain.on('pip:clear', () => {
    if (pipWindow && !pipWindow.isDestroyed() && pipWindowReady) {
        pipWindow.webContents.send('pip:clear');
    }
});

ipcMain.on('pip:focusMain', () => {
    focusMainWindow();
});

ipcMain.on('pip:close', () => {
    pipState.active = false;
    if (pipWindow && !pipWindow.isDestroyed() && pipWindow.isVisible()) {
        pipWindow.hide();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pip:closed');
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

    pipState.normX = (clampedX - dBounds.x) / Math.max(1, dBounds.width - pipDragSession.width);
    pipState.normY = (clampedY - dBounds.y) / Math.max(1, dBounds.height - pipDragSession.height);
});

ipcMain.on('pip:dragEnd', () => {
    pipDragSession = null;
});

ipcMain.on('pip:resizeStart', (_, corner = 'se') => {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = pipWindow.getBounds();
    const display = screen.getDisplayMatching(bounds);
    pipResizeSession = {
        corner,
        startCursorX: cursor.x,
        startCursorY: cursor.y,
        startBounds: bounds,
        displayBounds: display.bounds,
        aspect: getPipAspectRatio(pipState.shape)
    };
});

ipcMain.on('pip:resizeMove', () => {
    if (!pipResizeSession || !pipWindow || pipWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const { corner, startCursorX, startCursorY, startBounds, displayBounds, aspect } = pipResizeSession;

    const dx = cursor.x - startCursorX;
    const dy = cursor.y - startCursorY;
    const startW = Math.max(100, startBounds.width - PIP_PAD * 2);
    const startH = Math.max(100, startBounds.height - PIP_PAD * 2);

    const deltaX = corner.includes('w') ? -dx : dx;
    const deltaY = corner.includes('n') ? -dy : dy;
    const projectedW = Math.abs(deltaX) >= Math.abs(deltaY / aspect)
        ? startW + deltaX
        : startW + (deltaY / aspect);

    const minW = Math.max(130, Math.round(displayBounds.width * 0.12));
    const maxW = Math.round(displayBounds.width * 0.55);
    const nextContentW = Math.max(minW, Math.min(maxW, Math.round(projectedW)));
    const nextContentH = Math.round(nextContentW * aspect);
    const nextW = nextContentW + PIP_PAD * 2;
    const nextH = nextContentH + PIP_PAD * 2;

    let nextX = corner.includes('w') ? (startBounds.x + startBounds.width - nextW) : startBounds.x;
    let nextY = corner.includes('n') ? (startBounds.y + startBounds.height - nextH) : startBounds.y;

    nextX = Math.max(displayBounds.x, Math.min(displayBounds.x + displayBounds.width - nextW, nextX));
    nextY = Math.max(displayBounds.y, Math.min(displayBounds.y + displayBounds.height - nextH, nextY));

    pipWindow.setBounds({ x: nextX, y: nextY, width: nextW, height: nextH });
    pipState.sizePct = Math.round((nextContentW / Math.max(1, displayBounds.width)) * 1000) / 10;
    pipState.normX = (nextX - displayBounds.x) / Math.max(1, displayBounds.width - nextW);
    pipState.normY = (nextY - displayBounds.y) / Math.max(1, displayBounds.height - nextH);
});

ipcMain.on('pip:resizeEnd', () => {
    pipResizeSession = null;
});

// ==================== AUTO-DISCOVERY UDP FOR EDMACAM MOBILE ====================
function setupPhoneAutoDiscovery(win) {
    if (discoverySocket) return;
    try {
        discoverySocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

        discoverySocket.on('error', (err) => {
            console.warn('[UDP Discovery error]:', err.message);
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
                            port,
                            name,
                            url: streamUrl
                        });
                    }
                }
            } catch (_) { }
        });

        discoverySocket.bind(8889, () => {
            try { discoverySocket.setBroadcast(true); } catch (_) { }
            console.log('[Auto-Discovery] Escuchando beacons UDP en puerto 8889...');
        });

        discoveryInterval = setInterval(() => {
            try {
                if (discoverySocket) {
                    const ping = Buffer.from('EDMACAM_PING');
                    discoverySocket.send(ping, 0, ping.length, 8889, '255.255.255.255');
                }
            } catch (_) { }
        }, 2000);
    } catch (err) {
        console.warn('[UDP Discovery Init Error]:', err);
    }
}

app.whenReady().then(() => {
    if (process.platform === 'win32') {
        try { app.setAppUserModelId('com.edma91a.edmacamlite'); } catch (_) { }
    }
    try {
        powerSaveBlocker.start('prevent-app-suspension');
    } catch (_) { }

    createTray();
    createWindow();
    if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.setBackgroundThrottling(false);
    }
    startStreamBridgeInternal();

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
    if (pipWindow && !pipWindow.isDestroyed()) {
        try { pipWindow.destroy(); } catch (_) { }
        pipWindow = null;
    }
    if (bridgeTcpReconnectTimer) {
        clearTimeout(bridgeTcpReconnectTimer);
        bridgeTcpReconnectTimer = null;
    }
    if (bridgeTcpSocket) {
        try { bridgeTcpSocket.destroy(); } catch (_) { }
        bridgeTcpSocket = null;
    }
    if (appTray) {
        try { appTray.destroy(); } catch (_) { }
        appTray = null;
    }
    if (discoveryInterval) {
        clearInterval(discoveryInterval);
        discoveryInterval = null;
    }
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
