// @ts-nocheck
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('liteAPI', {
    minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
    maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
    isWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    hideToTray: () => ipcRenderer.invoke('window:hideToTray'),
    closeWindow: () => ipcRenderer.invoke('window:close'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

    checkAdbDevices: () => ipcRenderer.invoke('adb:checkDevices'),
    setupUsbBridge: () => ipcRenderer.invoke('mobile:setupUsbBridge'),
    installMobileApk: () => ipcRenderer.invoke('mobile:installApk'),
    openApkFolder: () => ipcRenderer.invoke('mobile:openApkFolder'),
    onPhoneDiscovered: (callback) => ipcRenderer.on('mobile:phoneAutoDiscovered', (_, data) => callback(data)),
    onWindowHiddenChanged: (callback) => ipcRenderer.on('window:hiddenChanged', (_, hidden) => callback(hidden)),

    startMobileStream: (url) => ipcRenderer.invoke('mobile:startStream', url),
    stopMobileStream: (sendStandby = true) => ipcRenderer.invoke('mobile:stopStream', sendStandby),
    setMobileTransform: (cfg) => ipcRenderer.send('mobile:setTransform', cfg),
    ackMobilePreviewFrame: () => ipcRenderer.send('mobile:previewAck'),
    onMobileFrame: (callback) => ipcRenderer.on('mobile:frame', (_, buf) => callback(buf)),
    onMobileStats: (callback) => ipcRenderer.on('mobile:stats', (_, stats) => callback(stats)),

    updatePipState: (pipState) => ipcRenderer.send('pip:updateState', pipState),
    sendPipFrame: (payload) => ipcRenderer.send('pip:frame', payload),
    clearPipFrame: () => ipcRenderer.send('pip:clear'),
    onPipClosed: (callback) => ipcRenderer.on('pip:closed', () => callback()),

    installOutputDriver: () => ipcRenderer.invoke('edmacamOutput:installDriver'),
    getOutputDriverName: () => ipcRenderer.invoke('edmacamOutput:getDriverName'),
    startOutputStreamBridge: () => ipcRenderer.invoke('edmacamOutput:startBridge'),
    stopOutputStreamBridge: () => ipcRenderer.invoke('edmacamOutput:stopBridge'),
    getOutputStreamStatus: () => ipcRenderer.invoke('edmacamOutput:status')
});

contextBridge.exposeInMainWorld('pipAPI', {
    onConfig: (callback) => ipcRenderer.on('pip:config', (_, cfg) => callback(cfg)),
    onFrame: (callback) => ipcRenderer.on('pip:frame', (_, payload) => callback(payload)),
    onClear: (callback) => ipcRenderer.on('pip:clear', () => callback()),
    startDrag: () => ipcRenderer.send('pip:dragStart'),
    moveDrag: () => ipcRenderer.send('pip:dragMove'),
    endDrag: () => ipcRenderer.send('pip:dragEnd'),
    startResize: (corner) => ipcRenderer.send('pip:resizeStart', corner),
    moveResize: () => ipcRenderer.send('pip:resizeMove'),
    endResize: () => ipcRenderer.send('pip:resizeEnd'),
    focusMain: () => ipcRenderer.send('pip:focusMain'),
    closePip: () => ipcRenderer.send('pip:close'),
    notifyReady: () => ipcRenderer.send('pip:ready')
});
