// @ts-nocheck
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    isElectron: true,
    minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
    maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
    closeWindow: () => ipcRenderer.invoke('window:close'),
    isWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
    showSaveDialog: (options) => ipcRenderer.invoke('dialog:showSave', options),
    saveMediaFile: (payload) => ipcRenderer.invoke('file:saveMedia', payload),
    openFolder: (folderPath) => ipcRenderer.invoke('shell:openFolder', folderPath),
    showItemInFolder: (filePath) => ipcRenderer.invoke('shell:showItemInFolder', filePath),
    getDefaultStoragePath: () => ipcRenderer.invoke('path:getDefaultStorage'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    checkAdbDevices: () => ipcRenderer.invoke('adb:checkDevices'),
    setupUsbBridge: () => ipcRenderer.invoke('mobile:setupUsbBridge'),
    installMobileApk: () => ipcRenderer.invoke('mobile:installApk'),
    openApkFolder: () => ipcRenderer.invoke('mobile:openApkFolder'),
    onPhoneDiscovered: (callback) => ipcRenderer.on('mobile:phoneAutoDiscovered', (_, data) => callback(data)),
    installVirtualCamDriver: () => ipcRenderer.invoke('virtualcam:installDriver'),
    startVirtualCamBridge: () => ipcRenderer.invoke('virtualcam:startBridge'),
    stopVirtualCamBridge: () => ipcRenderer.invoke('virtualcam:stopBridge'),
    getVirtualCamStatus: () => ipcRenderer.invoke('virtualcam:status'),
    updatePipState: (pipState) => ipcRenderer.send('pip:updateState', pipState),
    sendPipFrame: (buffer) => ipcRenderer.send('pip:frame', buffer),
    onPipPositionChanged: (callback) => ipcRenderer.on('pip:positionChanged', (_, pos) => callback(pos)),
    onPipSizeAndPosChanged: (callback) => ipcRenderer.on('pip:sizeAndPosChanged', (_, data) => callback(data)),
    onPipVisibilityChanged: (callback) => ipcRenderer.on('pip:visibilityChanged', (_, visible) => callback(visible)),
    onPipStopRecording: (callback) => ipcRenderer.on('pip:stopRecording', () => callback()),
    onPipTogglePauseRecording: (callback) => ipcRenderer.on('pip:togglePauseRecording', () => callback()),
    onWindowHiddenChanged: (callback) => ipcRenderer.on('window:hiddenChanged', (_, hidden) => callback(hidden))
});

contextBridge.exposeInMainWorld('pipAPI', {
    onFrame: (callback) => ipcRenderer.on('pip:frame', (_, buffer) => callback(buffer)),
    onConfig: (callback) => ipcRenderer.on('pip:config', (_, cfg) => callback(cfg)),
    startDrag: () => ipcRenderer.send('pip:dragStart'),
    moveDrag: () => ipcRenderer.send('pip:dragMove'),
    endDrag: () => ipcRenderer.send('pip:dragEnd'),
    startResize: (corner) => ipcRenderer.send('pip:resizeStart', corner),
    moveResize: () => ipcRenderer.send('pip:resizeMove'),
    endResize: () => ipcRenderer.send('pip:resizeEnd'),
    focusMain: () => ipcRenderer.send('pip:focusMain'),
    stopRecording: () => ipcRenderer.send('pip:stopRecording'),
    togglePauseRecording: () => ipcRenderer.send('pip:togglePauseRecording'),
    notifyReady: () => ipcRenderer.send('pip:ready')
});
