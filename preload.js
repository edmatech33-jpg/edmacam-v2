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
    startRecordingStream: (payload) => ipcRenderer.invoke('recording:startStream', payload),
    writeRecordingChunk: (payload) => ipcRenderer.invoke('recording:writeChunk', payload),
    finishRecordingStream: (payload) => ipcRenderer.invoke('recording:finishStream', payload),
    mergeRecordingSegments: (payload) => ipcRenderer.invoke('recording:mergeSegments', payload),
    abortRecordingStream: (payload) => ipcRenderer.invoke('recording:abortStream', payload),
    copyMediaFile: (payload) => ipcRenderer.invoke('file:copyFile', payload),
    saveMediaFile: (payload) => ipcRenderer.invoke('file:saveMedia', payload),
    listMediaFiles: (customFolder) => ipcRenderer.invoke('file:listMedia', customFolder),
    trashMediaFiles: (paths) => ipcRenderer.invoke('file:trashMedia', paths),
    openMediaFile: (filePath) => ipcRenderer.invoke('file:openFile', filePath),
    repairVideoTimeline: (filePath) => ipcRenderer.invoke('file:repairVideoTimeline', filePath),
    openFolder: (folderPath) => ipcRenderer.invoke('shell:openFolder', folderPath),
    showItemInFolder: (filePath) => ipcRenderer.invoke('shell:showItemInFolder', filePath),
    getDefaultStoragePath: () => ipcRenderer.invoke('path:getDefaultStorage'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    checkAdbDevices: () => ipcRenderer.invoke('adb:checkDevices'),
    setupUsbBridge: () => ipcRenderer.invoke('mobile:setupUsbBridge'),
    installMobileApk: () => ipcRenderer.invoke('mobile:installApk'),
    openApkFolder: () => ipcRenderer.invoke('mobile:openApkFolder'),
    onPhoneDiscovered: (callback) => ipcRenderer.on('mobile:phoneAutoDiscovered', (_, data) => callback(data)),
    startMobileStream: (url, options) => ipcRenderer.invoke('mobile:startStream', url, options),
    stopMobileStream: (sendStandby = false) => ipcRenderer.invoke('mobile:stopStream', sendStandby),
    setMobileTransform: (cfg) => ipcRenderer.send('mobile:setTransform', cfg),
    ackMobilePreviewFrame: () => ipcRenderer.send('mobile:previewAck'),
    onMobileFrame: (callback) => ipcRenderer.on('mobile:frame', (_, buf, meta) => callback(buf, meta)),
    onMobileH264: (callback) => ipcRenderer.on('mobile:h264', (_, packet) => callback(packet)),
    onMobileCodec: (callback) => ipcRenderer.on('mobile:codec', (_, codec, meta) => callback(codec, meta)),
    requestMobileKeyFrame: () => ipcRenderer.send('mobile:requestKeyFrame'),
    onMobileStats: (callback) => ipcRenderer.on('mobile:stats', (_, stats) => callback(stats)),
    installOutputDriver: () => ipcRenderer.invoke('edmacamOutput:installDriver'),
    getOutputDriverName: () => ipcRenderer.invoke('edmacamOutput:getDriverName'),
    getBridgeAuthToken: () => ipcRenderer.invoke('edmacamOutput:getBridgeToken'),
    startOutputStreamBridge: () => ipcRenderer.invoke('edmacamOutput:startBridge'),
    stopOutputStreamBridge: () => ipcRenderer.invoke('edmacamOutput:stopBridge'),
    getOutputStreamStatus: () => ipcRenderer.invoke('edmacamOutput:status'),
    updatePipState: (pipState) => ipcRenderer.send('pip:updateState', pipState),
    sendPipFrame: (buffer) => ipcRenderer.send('pip:frame', buffer),
    sendExtraPipFrame: (payload) => ipcRenderer.send('pip:extraFrame', payload),
    sendPipVoiceData: (data) => ipcRenderer.send('pip:voiceData', data),
    onPipPositionChanged: (callback) => ipcRenderer.on('pip:positionChanged', (_, pos) => callback(pos)),
    onExtraPipPositionChanged: (callback) => ipcRenderer.on('pip:extraPositionChanged', (_, data) => callback(data)),
    onPipSizeAndPosChanged: (callback) => ipcRenderer.on('pip:sizeAndPosChanged', (_, data) => callback(data)),
    onPipVisibilityChanged: (callback) => ipcRenderer.on('pip:visibilityChanged', (_, visible) => callback(visible)),
    onPipStopRecording: (callback) => ipcRenderer.on('pip:stopRecording', () => callback()),
    onPipTogglePauseRecording: (callback) => ipcRenderer.on('pip:togglePauseRecording', () => callback()),
    onWindowHiddenChanged: (callback) => ipcRenderer.on('window:hiddenChanged', (_, hidden) => callback(hidden)),
    updateFloatingSceneMenu: (payload) => ipcRenderer.send('sceneMenu:updateState', payload),
    updateFloatingPrompter: (payload) => ipcRenderer.send('prompter:updateState', payload),
    onFloatingPrompterAction: (callback) => ipcRenderer.on('prompter:action', (_, action) => callback(action)),
    updateRingLight: (payload) => ipcRenderer.send('ringLight:updateState', payload),
    toggleScreenDraw: (active) => ipcRenderer.send('screenDraw:toggle', active),
    onScreenDrawClosed: (callback) => ipcRenderer.on('screenDraw:closed', () => callback()),
    onSceneMenuSelect: (callback) => ipcRenderer.on('sceneMenu:selectScene', (_, sceneId) => callback(sceneId)),
    onSceneMenuClosed: (callback) => ipcRenderer.on('sceneMenu:closed', () => callback()),
    onSceneMenuStartRecording: (callback) => ipcRenderer.on('sceneMenu:startRecording', () => callback()),
    sendFloatingSceneMicLevel: (payload) => ipcRenderer.send('sceneMenu:micLevel', payload),
    sendFloatingSceneSystemLevel: (payload) => ipcRenderer.send('sceneMenu:systemLevel', payload),
    onSceneMenuToggleMicMute: (callback) => ipcRenderer.on('sceneMenu:toggleMicMute', () => callback()),
    onSceneMenuToggleSystemAudio: (callback) => ipcRenderer.on('sceneMenu:toggleSystemAudio', () => callback()),
    openScreenCropOverlay: (currentCrop) => ipcRenderer.send('screenCrop:open', currentCrop),
    updateCropDim: (payload) => ipcRenderer.send('cropDim:updateState', payload),
    getScreenWorkAreaNorm: () => ipcRenderer.invoke('screenCrop:getWorkAreaNorm'),
    onScreenCropUpdated: (callback) => ipcRenderer.on('screenCrop:updated', (_, rect) => callback(rect)),
    onScreenCropOpenRequested: (callback) => ipcRenderer.on('screenCrop:openRequested', () => callback())
});

contextBridge.exposeInMainWorld('pipAPI', {
    onFrame: (callback) => ipcRenderer.on('pip:frame', (_, buffer) => callback(buffer)),
    onConfig: (callback) => ipcRenderer.on('pip:config', (_, cfg) => callback(cfg)),
    onVoiceData: (callback) => ipcRenderer.on('pip:voiceData', (_, data) => callback(data)),
    startDrag: (pipId) => ipcRenderer.send('pip:dragStart', pipId),
    moveDrag: (pipId) => ipcRenderer.send('pip:dragMove', pipId),
    endDrag: (pipId) => ipcRenderer.send('pip:dragEnd', pipId),
    startResize: (corner) => ipcRenderer.send('pip:resizeStart', corner),
    moveResize: () => ipcRenderer.send('pip:resizeMove'),
    endResize: () => ipcRenderer.send('pip:resizeEnd'),
    focusMain: () => ipcRenderer.send('pip:focusMain'),
    stopRecording: () => ipcRenderer.send('pip:stopRecording'),
    togglePauseRecording: () => ipcRenderer.send('pip:togglePauseRecording'),
    notifyReady: (pipId) => ipcRenderer.send('pip:ready', pipId)
});

contextBridge.exposeInMainWorld('sceneMenuAPI', {
    onUpdate: (callback) => ipcRenderer.on('sceneMenu:updateState', (_, data) => callback(data)),
    onMicLevel: (callback) => ipcRenderer.on('sceneMenu:micLevel', (_, data) => callback(data)),
    onSystemLevel: (callback) => ipcRenderer.on('sceneMenu:systemLevel', (_, data) => callback(data)),
    selectScene: (sceneId) => ipcRenderer.send('sceneMenu:selectScene', sceneId),
    startRecording: () => ipcRenderer.send('sceneMenu:startRecording'),
    toggleMicMute: () => ipcRenderer.send('sceneMenu:toggleMicMute'),
    toggleSystemAudio: () => ipcRenderer.send('sceneMenu:toggleSystemAudio'),
    openScreenCrop: () => ipcRenderer.send('screenCrop:requestOpenFromChild'),
    toggleCollapse: (collapsed) => ipcRenderer.send('sceneMenu:toggleCollapse', collapsed),
    closeMenu: () => ipcRenderer.send('sceneMenu:close'),
    startDrag: () => ipcRenderer.send('sceneMenu:dragStart'),
    moveDrag: () => ipcRenderer.send('sceneMenu:dragMove'),
    endDrag: () => ipcRenderer.send('sceneMenu:dragEnd'),
    notifyReady: () => ipcRenderer.send('sceneMenu:ready')
});

contextBridge.exposeInMainWorld('screenCropAPI', {
    onInit: (callback) => ipcRenderer.on('screenCrop:init', (_, payload) => callback(payload)),
    sendPreview: (rect) => ipcRenderer.send('screenCrop:preview', rect),
    apply: (rect) => ipcRenderer.send('screenCrop:apply', rect),
    close: () => ipcRenderer.send('screenCrop:close'),
    notifyReady: () => ipcRenderer.send('screenCrop:ready')
});

contextBridge.exposeInMainWorld('prompterAPI', {
    onState: (callback) => ipcRenderer.on('prompter:state', (_, data) => callback(data)),
    sendAction: (action) => ipcRenderer.send('prompter:actionFromWindow', action),
    startDrag: () => ipcRenderer.send('prompter:dragStart'),
    moveDrag: () => ipcRenderer.send('prompter:dragMove'),
    endDrag: () => ipcRenderer.send('prompter:dragEnd'),
    startResize: () => ipcRenderer.send('prompter:resizeStart'),
    moveResize: () => ipcRenderer.send('prompter:resizeMove'),
    endResize: () => ipcRenderer.send('prompter:resizeEnd'),
    notifyReady: () => ipcRenderer.send('prompter:ready')
});

contextBridge.exposeInMainWorld('ringLightAPI', {
    onUpdate: (callback) => ipcRenderer.on('ringLight:updateState', (_, data) => callback(data)),
    notifyReady: () => ipcRenderer.send('ringLight:ready')
});

contextBridge.exposeInMainWorld('screenDrawAPI', {
    close: () => ipcRenderer.send('screenDraw:close'),
    notifyReady: () => ipcRenderer.send('screenDraw:ready')
});
