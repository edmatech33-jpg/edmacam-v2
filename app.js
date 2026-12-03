// @ts-nocheck
/**
 * EDMACAM PRO 3.0 - NEXT-GEN BROADCAST & CAMERA SUITE
 * High-performance real-time video processor, virtual backgrounds,
 * audio engine, teleprompter, emoji face mask, and picture-in-picture.
 */

// Force Chromium & Windows to treat media streams as perpetually active & unthrottled
try {
    Object.defineProperty(document, 'hidden', { value: false, writable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', writable: true });
} catch (_) { }

// ==================== GLOBAL STATE & CONFIG ====================
const state = {
    // Media streams
    webcamStream: null,
    screenStream: null,
    micStream: null,
    audioStream: null,
    mediaRecorder: null,
    recordedChunks: [],
    cameraMediaRecorder: null,
    cameraRecordedChunks: [],
    recordingStartTime: null,
    recordingTimerInterval: null,
    recordingAccumulatedTime: 0,
    recordingSegmentStartTime: null,
    isRecording: false,
    isRecordingPaused: false,
    isCameraRunning: false,
    isScreenSharing: false,
    isMicMuted: false,

    // Audio & Soundboard Web Audio API
    audioCtx: null,
    micSourceNode: null,
    audioAnalyser: null,
    soundboardGain: null,
    recAudioDestination: null,
    silentDummyGain: null,
    vuMeterAnimFrame: null,

    // System / External Audio (PC, Videos, Redes Sociales)
    isSystemAudioActive: false,
    systemLoopbackDispStream: null,
    systemAudioStream: null,
    systemAudioSourceNode: null,
    systemAudioGain: null,
    systemAudioAnalyser: null,
    systemAudioVolume: 80,
    systemAudioSource: 'loopback',

    // AI Models (Segmentation & Face Tracking)
    selfieSegmentation: null,
    isMediaPipeReady: false,
    segmentationMask: null,
    smoothMaskCanvas: null,
    smoothMaskCtx: null,
    faceDetector: null,
    isFaceDetectorReady: false,
    isAIWorking: false,

    // Face Tracking for Emoji & Image Mask
    emojiMaskActive: false,
    emojiMaskType: 'emoji', // 'emoji' | 'image'
    selectedEmoji: '😎',
    selectedMaskImageSrc: '',
    emojiScale: 1.0,
    emojiWidthScale: 1.0,
    emojiOffsetY: 0,
    emojiAutoTrack: true,
    emojiLipSync: true,
    lipSyncLevel: 0,
    detectedFace: null, // target { x, y, width, height, angle, lastSeen }
    faceCurrent: null,  // smoothed { x, y, width, height, angle }

    // Canvas & Render Loop
    animFrameId: null,
    lastFrameTime: performance.now(),
    frameCount: 0,
    fps: 0,
    cameraFrameCount: 0,
    lastCameraFrameTime: performance.now(),
    cameraFps: 0,
    rvfcHandle: null,
    fpsFallbackInterval: null,
    currentRatio: '16:9', // '16:9', '9:16', '1:1', '4:3'
    targetWidth: 1280,
    targetHeight: 720,
    lastFilterString: '',

    // Video Transform & Controls
    zoom: 1.0,
    flipH: false,
    flipV: false,
    rotation: 0,

    // Background System
    bgMode: 'none', // Default 'none' for instantaneous 0-lag camera feed!
    blurAmount: 12,
    animatedBgType: 'cyberpunk', // 'cyberpunk', 'neon', 'bokeh', 'particles'
    activeBgPreset: 'office',
    chromaKeyColor: '#00ff00',
    chromaTolerance: 45,
    chromaSmoothness: 15,
    gradientColors: ['#6366f1', '#a855f7'],
    solidBgColor: '#0f172a',
    customBgImage: null,

    // Person Glow / Border
    glowEnabled: false,
    glowColor: '#06b6d4',
    glowWidth: 4,

    // Beauty & Filters
    beautyLevel: 0, // 0 to 100
    activeLUT: 'none',
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    vignette: 0,

    // Overlays & Camera PiP (Miniature)
    lowerThirdsActive: false,
    watermarkActive: false,
    watermarkOpacity: 0.85,
    watermarkImage: null,
    cameraPipActive: false, // In-Canvas Camera Miniature
    pipSize: 28,            // 15% to 55%
    pipShape: 'rounded',    // 'rounded', 'circle', 'rectangle', 'square', 'vertical'
    pipPosition: 'bottom-right', // 'bottom-right', 'bottom-left', 'top-right', 'top-left', 'center', 'custom'
    pipCustomPos: null,     // { normX, normY } in [0..1] when dragged
    pipBorderColor: '#6366f1',
    pipBorderMode: 'solid', // 'solid', 'argb', 'cyber', 'pulse', 'none'
    pipBorderWidth: 4,
    pipRainbowBorder: false,
    pipRecMode: localStorage.getItem('edmacam-pip-rec-mode') || 'full', // 'full' (Escritorio + Cám) | 'camera' (Solo cámara)
    isFloatingPipVisible: false,
    isMainWindowHidden: false,

    // Teleprompter
    prompterActive: false,
    prompterPlaying: false,
    prompterSpeed: 4,
    prompterFontSize: 22,
    prompterMirrored: false,
    prompterAnimId: null,

    // Theme
    theme: localStorage.getItem('edmacam-theme') || 'dark',

    // Storage Location (Custom folder for recordings & photos)
    customStorageFolder: localStorage.getItem('edmacam_custom_storage_folder') || '',
    alwaysPromptSave: localStorage.getItem('edmacam_always_prompt_save') === 'true',

    // Gallery
    mediaItems: [],

    // Virtual Camera Output (DirectShow for Filmora / Zoom / Meet)
    isVirtualCamRunning: false,
    vcamWs: null,
    vcamLastSent: 0,
    vcamSending: false,
    vcamSource: 'camera' // 'camera' (Solo cámara con fondos y filtros) | 'screen' (Lienzo completo / pantalla compartida)
};

// Offscreen canvas for high-accuracy, zero-lag AI inference
const aiInputCanvas = document.createElement('canvas');
aiInputCanvas.width = 480;
aiInputCanvas.height = 270;
const aiInputCtx = aiInputCanvas.getContext('2d', { willReadFrequently: true });

// Downscaled canvas for GPU-accelerated mask feathering & edge anti-aliasing (<0.1ms vs 25ms at 1080p)
const smoothMaskCanvas = document.createElement('canvas');
smoothMaskCanvas.width = 480;
smoothMaskCanvas.height = 270;
const smoothMaskCtx = smoothMaskCanvas.getContext('2d');
smoothMaskCtx.imageSmoothingEnabled = true;
smoothMaskCtx.imageSmoothingQuality = 'medium';

// Downscaled canvas for ultra-fast cinematic bokeh background blur
const fastBlurCanvas = document.createElement('canvas');
fastBlurCanvas.width = 480;
fastBlurCanvas.height = 270;
const fastBlurCtx = fastBlurCanvas.getContext('2d');
fastBlurCtx.imageSmoothingEnabled = true;
fastBlurCtx.imageSmoothingQuality = 'medium';

// Downscaled canvas for CPU-based chroma key (much less pixels = much faster)
const chromaCanvas = document.createElement('canvas');
chromaCanvas.width = 640;
chromaCanvas.height = 360;

// Dedicated 720p hardware-downscaled buffer for Filmora Virtual Camera WebSocket feed
let vcam720Canvas = null;
let vcam720Ctx = null;
const chromaCtx = chromaCanvas.getContext('2d', { willReadFrequently: true });

state.smoothMaskCanvas = smoothMaskCanvas;
state.smoothMaskCtx = smoothMaskCtx;

// ==================== DOM ELEMENTS CACHE ====================
const DOM = {};

function cacheDOMElements() {
    // Header & Status
    DOM.themeToggleBtn = document.getElementById('themeToggleBtn');
    DOM.liveDot = document.getElementById('liveDot');
    DOM.systemStatusText = document.getElementById('systemStatusText');
    DOM.recordingPill = document.getElementById('recordingPill');
    DOM.recordingTimer = document.getElementById('recordingTimer');
    DOM.fpsDisplay = document.getElementById('fpsDisplay');
    DOM.fpsDot = document.querySelector('.fps-dot');
    DOM.fpsPill = DOM.fpsDisplay?.closest('.status-pill');
    DOM.aspectRatioPill = document.getElementById('aspectRatioPill');
    DOM.aspectRatioDisplay = document.getElementById('aspectRatioDisplay');
    DOM.headerVuMeter = document.getElementById('headerVuMeter');
    DOM.micStatusIcon = document.getElementById('micStatusIcon');
    DOM.vuBarFill = document.getElementById('vuBarFill');
    DOM.tabVuBarFill = document.getElementById('tabVuBarFill');
    DOM.tabVuLevelText = document.getElementById('tabVuLevelText');
    DOM.toggleGridBtn = document.getElementById('toggleGridBtn');
    DOM.toggleGalleryBtn = document.getElementById('toggleGalleryBtn');
    DOM.shortcutsBtn = document.getElementById('shortcutsBtn');
    DOM.fullscreenBtn = document.getElementById('fullscreenBtn');

    // Theme Controls in Settings Tab
    DOM.themeDarkBtn = document.getElementById('themeDarkBtn');
    DOM.themeLightBtn = document.getElementById('themeLightBtn');

    // Tabs & Panels
    DOM.dockTabBtns = document.querySelectorAll('.dock-tab-btn');
    DOM.panelSections = document.querySelectorAll('.panel-section');

    // Background Controls
    DOM.bgModeSelect = document.getElementById('bgModeSelect');
    DOM.blurControls = document.getElementById('blurControls');
    DOM.blurSlider = document.getElementById('blurSlider');
    DOM.blurValBadge = document.getElementById('blurValBadge');
    DOM.animatedBgControls = document.getElementById('animatedBgControls');
    DOM.presetBgControls = document.getElementById('presetBgControls');
    DOM.chromaControls = document.getElementById('chromaControls');
    DOM.chromaKeyColor = document.getElementById('chromaKeyColor');
    DOM.chromaTolerance = document.getElementById('chromaTolerance');
    DOM.chromaTolBadge = document.getElementById('chromaTolBadge');
    DOM.chromaSmoothness = document.getElementById('chromaSmoothness');
    DOM.chromaSmoothBadge = document.getElementById('chromaSmoothBadge');
    DOM.gradientControls = document.getElementById('gradientControls');
    DOM.gradColor1 = document.getElementById('gradColor1');
    DOM.gradColor2 = document.getElementById('gradColor2');
    DOM.solidColorControls = document.getElementById('solidColorControls');
    DOM.solidBgColor = document.getElementById('solidBgColor');
    DOM.customBgUpload = document.getElementById('customBgUpload');
    DOM.customBgInput = document.getElementById('customBgInput');

    // Glow
    DOM.glowToggle = document.getElementById('glowToggle');
    DOM.glowOptions = document.getElementById('glowOptions');
    DOM.glowColor = document.getElementById('glowColor');
    DOM.glowWidth = document.getElementById('glowWidth');
    DOM.glowWidthBadge = document.getElementById('glowWidthBadge');

    // Filters & Beauty
    DOM.beautySlider = document.getElementById('beautySlider');
    DOM.beautyValBadge = document.getElementById('beautyValBadge');
    DOM.lutBtns = document.querySelectorAll('[data-lut]');
    DOM.brightSlider = document.getElementById('brightSlider');
    DOM.brightVal = document.getElementById('brightVal');
    DOM.contrastSlider = document.getElementById('contrastSlider');
    DOM.contrastVal = document.getElementById('contrastVal');
    DOM.satSlider = document.getElementById('satSlider');
    DOM.satVal = document.getElementById('satVal');
    DOM.tempSlider = document.getElementById('tempSlider');
    DOM.tempVal = document.getElementById('tempVal');
    DOM.vignetteSlider = document.getElementById('vignetteSlider');
    DOM.vignetteVal = document.getElementById('vignetteVal');
    DOM.resetAdjustmentsBtn = document.getElementById('resetAdjustmentsBtn');

    // Overlays
    DOM.lowerThirdsToggle = document.getElementById('lowerThirdsToggle');
    DOM.lowerThirdsInputs = document.getElementById('lowerThirdsInputs');
    DOM.ltNameInput = document.getElementById('ltNameInput');
    DOM.ltRoleInput = document.getElementById('ltRoleInput');
    DOM.ltSocialInput = document.getElementById('ltSocialInput');
    DOM.watermarkToggle = document.getElementById('watermarkToggle');
    DOM.watermarkInputs = document.getElementById('watermarkInputs');
    DOM.watermarkFileInput = document.getElementById('watermarkFileInput');
    DOM.wmOpacitySlider = document.getElementById('wmOpacitySlider');
    DOM.wmOpacityBadge = document.getElementById('wmOpacityBadge');

    // Camera Miniature (PiP) Controls
    DOM.pipToggle = document.getElementById('pipToggle');
    DOM.pipControls = document.getElementById('pipControls');
    DOM.pipSizeSlider = document.getElementById('pipSizeSlider');
    DOM.pipSizeBadge = document.getElementById('pipSizeBadge');
    DOM.pipShapeSelect = document.getElementById('pipShapeSelect');
    DOM.pipPositionSelect = document.getElementById('pipPositionSelect');
    DOM.pipBorderColor = document.getElementById('pipBorderColor');
    DOM.pipRainbowBorderBtn = document.getElementById('pipRainbowBorderBtn');
    DOM.pipBorderModeBtns = document.querySelectorAll('.pip-border-mode-btn');
    DOM.pipBorderWidthSlider = document.getElementById('pipBorderWidthSlider');
    DOM.pipBorderWidthBadge = document.getElementById('pipBorderWidthBadge');
    DOM.pipBorderWidthGroup = document.getElementById('pipBorderWidthGroup');
    DOM.pipRecModeFullBtn = document.getElementById('pipRecModeFullBtn');
    DOM.pipRecModeCameraBtn = document.getElementById('pipRecModeCameraBtn');
    DOM.pipRecModeSeparateBtn = document.getElementById('pipRecModeSeparateBtn');
    DOM.nativePipBtn = document.getElementById('nativePipBtn');

    // Face Emoji & Image Mask Controls
    DOM.emojiMaskToggle = document.getElementById('emojiMaskToggle');
    DOM.emojiControls = document.getElementById('emojiControls');
    DOM.emojiPickerGrid = document.getElementById('emojiPickerGrid');
    DOM.emojiBtns = document.querySelectorAll('#emojiPickerGrid .emoji-btn');
    DOM.customEmojiInput = document.getElementById('customEmojiInput');
    DOM.saveCustomEmojiBtn = document.getElementById('saveCustomEmojiBtn');
    DOM.imageMaskGrid = document.getElementById('imageMaskGrid');
    DOM.imageMaskBtns = document.querySelectorAll('#imageMaskGrid .image-mask-btn');
    DOM.maskImageFileInput = document.getElementById('maskImageFileInput');
    DOM.uploadMaskImageBtn = document.getElementById('uploadMaskImageBtn');
    DOM.emojiSizeSlider = document.getElementById('emojiSizeSlider');
    DOM.emojiSizeBadge = document.getElementById('emojiSizeBadge');
    DOM.emojiWidthSlider = document.getElementById('emojiWidthSlider');
    DOM.emojiWidthBadge = document.getElementById('emojiWidthBadge');
    DOM.emojiOffsetYSlider = document.getElementById('emojiOffsetYSlider');
    DOM.emojiOffsetYBadge = document.getElementById('emojiOffsetYBadge');
    DOM.emojiAutoTrackToggle = document.getElementById('emojiAutoTrackToggle');
    DOM.emojiLipSyncToggle = document.getElementById('emojiLipSyncToggle');

    // Teleprompter
    DOM.prompterToggle = document.getElementById('prompterToggle');
    DOM.prompterPlayBtn = document.getElementById('prompterPlayBtn');
    DOM.prompterRestartBtn = document.getElementById('prompterRestartBtn');
    DOM.prompterMirrorBtn = document.getElementById('prompterMirrorBtn');
    DOM.prompterSpeedSlider = document.getElementById('prompterSpeedSlider');
    DOM.prompterSpeedBadge = document.getElementById('prompterSpeedBadge');
    DOM.prompterFontSlider = document.getElementById('prompterFontSlider');
    DOM.prompterFontBadge = document.getElementById('prompterFontBadge');
    DOM.prompterTextArea = document.getElementById('prompterTextArea');
    DOM.prompterWindow = document.getElementById('prompterWindow');
    DOM.prompterStatusBadge = document.getElementById('prompterStatusBadge');
    DOM.prompterScroller = document.getElementById('prompterScroller');
    DOM.prompterTextDisplay = document.getElementById('prompterTextDisplay');

    // Audio & Soundboard
    DOM.audioDeviceSelect = document.getElementById('audioDeviceSelect');
    DOM.refreshAudioDevicesBtn = document.getElementById('refreshAudioDevicesBtn');
    DOM.noiseCancelToggle = document.getElementById('noiseCancelToggle');
    DOM.soundPads = document.querySelectorAll('.sound-pad');

    // System Audio / External PC Sound
    DOM.systemAudioToggle = document.getElementById('systemAudioToggle');
    DOM.systemAudioControls = document.getElementById('systemAudioControls');
    DOM.systemAudioSourceSelect = document.getElementById('systemAudioSourceSelect');
    DOM.systemAudioVolSlider = document.getElementById('systemAudioVolSlider');
    DOM.systemAudioVolBadge = document.getElementById('systemAudioVolBadge');
    DOM.systemVuBarFill = document.getElementById('systemVuBarFill');
    DOM.systemVuLevelText = document.getElementById('systemVuLevelText');

    // Camera Settings
    DOM.cameraDeviceSelect = document.getElementById('cameraDeviceSelect');
    DOM.refreshDevicesBtn = document.getElementById('refreshDevicesBtn');
    DOM.openPhoneCamModalBtn = document.getElementById('openPhoneCamModalBtn');
    DOM.phoneCamModal = document.getElementById('phoneCamModal');
    DOM.closePhoneCamBtn = document.getElementById('closePhoneCamBtn');
    DOM.openWin11SettingsBtn = document.getElementById('openWin11SettingsBtn');
    DOM.quickConnectUsbBtn = document.getElementById('quickConnectUsbBtn');
    DOM.modalConnectUsbBtn = document.getElementById('modalConnectUsbBtn');
    DOM.modalQuickWifiBtn = document.getElementById('modalQuickWifiBtn');
    DOM.modalInstallApkBtn = document.getElementById('modalInstallApkBtn');
    DOM.modalOpenApkFolderBtn = document.getElementById('modalOpenApkFolderBtn');
    DOM.edmaUsbStatusBadge = document.getElementById('edmaUsbStatusBadge');
    DOM.quickActivateIpCamBtn = document.getElementById('quickActivateIpCamBtn');
    DOM.adbStatusBadge = document.getElementById('adbStatusBadge');
    DOM.vcamTopBadge = document.getElementById('vcamTopBadge');
    DOM.vcamTopDot = document.getElementById('vcamTopDot');
    DOM.vcamTopText = document.getElementById('vcamTopText');
    DOM.vcamSourceCameraBtn = document.getElementById('vcamSourceCameraBtn');
    DOM.vcamSourceScreenBtn = document.getElementById('vcamSourceScreenBtn');
    DOM.ipCamControls = document.getElementById('ipCamControls');
    DOM.ipCamUrlInput = document.getElementById('ipCamUrlInput');
    DOM.connectIpCamBtn = document.getElementById('connectIpCamBtn');
    DOM.resQualitySelect = document.getElementById('resQualitySelect');
    DOM.hudResTag = document.getElementById('hudResTag');
    DOM.zoomSlider = document.getElementById('zoomSlider');
    DOM.zoomValBadge = document.getElementById('zoomValBadge');
    DOM.flipHBtn = document.getElementById('flipHBtn');
    DOM.flipVBtn = document.getElementById('flipVBtn');
    DOM.rotationSlider = document.getElementById('rotationSlider');
    DOM.rotValBadge = document.getElementById('rotValBadge');

    // Canvas Stage & Elements
    DOM.canvasContainer = document.getElementById('canvasContainer');
    DOM.outputCanvas = document.getElementById('outputCanvas');
    // Enable full GPU hardware acceleration and low-latency desynchronized pipeline
    DOM.outputCtx = DOM.outputCanvas.getContext('2d', {
        desynchronized: true
    });
    DOM.thirdsGrid = document.getElementById('thirdsGrid');
    DOM.lowerThirdsBanner = document.getElementById('lowerThirdsBanner');
    DOM.ltMainText = document.getElementById('ltMainText');
    DOM.ltSubText = document.getElementById('ltSubText');
    DOM.ltSocialText = document.getElementById('ltSocialText');
    DOM.watermarkImg = document.getElementById('watermarkImg');
    DOM.shutterFlash = document.getElementById('shutterFlash');

    // Hidden elements
    DOM.webcamVideo = document.getElementById('webcamVideo');
    DOM.screenShareVideo = document.getElementById('screenShareVideo');
    DOM.maskCanvas = document.getElementById('maskCanvas');
    DOM.maskCtx = DOM.maskCanvas.getContext('2d');
    DOM.bgCanvas = document.getElementById('bgCanvas');
    DOM.bgCtx = DOM.bgCanvas.getContext('2d');

    // Action Bar Controls
    DOM.toggleCameraBtn = document.getElementById('toggleCameraBtn');
    DOM.cameraBtnText = document.getElementById('cameraBtnText');
    DOM.toggleMicBtn = document.getElementById('toggleMicBtn');
    DOM.screenShareBtn = document.getElementById('screenShareBtn');
    DOM.takeSnapshotBtn = document.getElementById('takeSnapshotBtn');
    DOM.masterRecBtn = document.getElementById('masterRecBtn');
    DOM.recBtnLabel = document.getElementById('recBtnLabel');
    DOM.masterPauseRecBtn = document.getElementById('masterPauseRecBtn');
    DOM.masterPauseIcon = document.getElementById('masterPauseIcon');
    DOM.masterPauseLabel = document.getElementById('masterPauseLabel');
    DOM.cycleRatioBtn = document.getElementById('cycleRatioBtn');
    DOM.ratioBtnLabel = document.getElementById('ratioBtnLabel');
    DOM.quickPipBtn = document.getElementById('quickPipBtn');
    DOM.quickEmojiBtn = document.getElementById('quickEmojiBtn');
    DOM.quickPrompterBtn = document.getElementById('quickPrompterBtn');
    DOM.quickGalleryBtn = document.getElementById('quickGalleryBtn');

    // Gallery Drawer & Modals
    DOM.galleryDrawer = document.getElementById('galleryDrawer');
    DOM.galleryGrid = document.getElementById('galleryGrid');
    DOM.galleryEmptyState = document.getElementById('galleryEmptyState');
    DOM.clearGalleryBtn = document.getElementById('clearGalleryBtn');
    DOM.closeGalleryBtn = document.getElementById('closeGalleryBtn');
    DOM.shortcutsModal = document.getElementById('shortcutsModal');
    DOM.closeShortcutsBtn = document.getElementById('closeShortcutsBtn');
    DOM.studioToast = document.getElementById('studioToast');
    DOM.toastMessage = document.getElementById('toastMessage');

    // Storage Management Controls
    DOM.storagePathInput = document.getElementById('storagePathInput');
    DOM.selectStorageDirBtn = document.getElementById('selectStorageDirBtn');
    DOM.openStorageDirBtn = document.getElementById('openStorageDirBtn');
    DOM.alwaysPromptSaveToggle = document.getElementById('alwaysPromptSaveToggle');
    DOM.galleryOpenFolderBtn = document.getElementById('galleryOpenFolderBtn');
    DOM.galleryFolderBtnText = document.getElementById('galleryFolderBtnText');
}

// ==================== THEME SYSTEM (LIGHT / DARK) ====================
function setTheme(themeName, showNotification = true) {
    state.theme = themeName;
    try {
        localStorage.setItem('edmacam-theme', themeName);
    } catch (e) { }

    if (themeName === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
        if (DOM.themeToggleBtn) {
            DOM.themeToggleBtn.innerHTML = '<i class="fas fa-moon"></i>';
            DOM.themeToggleBtn.title = 'Cambiar a Modo Oscuro [Atajo: U]';
        }
        DOM.themeLightBtn?.classList.add('btn-active-primary');
        DOM.themeDarkBtn?.classList.remove('btn-active-primary');
        if (showNotification) showToast('Tema Claro activado', 'fa-sun');
    } else {
        document.documentElement.removeAttribute('data-theme');
        if (DOM.themeToggleBtn) {
            DOM.themeToggleBtn.innerHTML = '<i class="fas fa-sun"></i>';
            DOM.themeToggleBtn.title = 'Cambiar a Modo Claro [Atajo: U]';
        }
        DOM.themeDarkBtn?.classList.add('btn-active-primary');
        DOM.themeLightBtn?.classList.remove('btn-active-primary');
        if (showNotification) showToast('Tema Oscuro activado', 'fa-moon');
    }
}

// ==================== TOAST & STATUS SYSTEM ====================
let toastTimeout = null;
function showToast(message, icon = 'fa-circle-check') {
    if (!DOM.studioToast) return;
    DOM.toastMessage.textContent = message;
    const iconElem = DOM.studioToast.querySelector('i');
    if (iconElem) iconElem.className = `fas ${icon}`;

    DOM.studioToast.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        DOM.studioToast.classList.remove('show');
    }, 3000);
}

function updateSystemStatus(text, isLive = false) {
    if (!DOM.systemStatusText) return;
    DOM.systemStatusText.textContent = text;
    if (DOM.liveDot) {
        DOM.liveDot.style.backgroundColor = isLive ? 'var(--accent-emerald)' : 'var(--text-muted)';
        DOM.liveDot.style.boxShadow = isLive ? '0 0 8px var(--accent-emerald)' : 'none';
    }
}

// ==================== AUDIO ENGINE & SOUNDBOARD ====================
async function initAudioEngine() {
    try {
        if (!state.audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            state.audioCtx = new AudioContext();
        }
        if (state.audioCtx.state === 'suspended') {
            await state.audioCtx.resume();
        }

        if (!state.soundboardGain) {
            state.soundboardGain = state.audioCtx.createGain();
            state.soundboardGain.gain.value = 0.8;
        }

        if (!state.recAudioDestination) {
            state.recAudioDestination = state.audioCtx.createMediaStreamDestination();
            state.soundboardGain.connect(state.recAudioDestination);
            state.soundboardGain.connect(state.audioCtx.destination);
        }
    } catch (err) {
        console.warn('Audio Context warning:', err);
    }
}

async function connectMicToAudioEngine(stream) {
    if (!state.audioCtx) await initAudioEngine();
    if (state.audioCtx.state === 'suspended') {
        await state.audioCtx.resume();
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    try {
        // Disconnect previous mic source cleanly to prevent leaks or ghost audio
        if (state.micSourceNode) {
            try { state.micSourceNode.disconnect(); } catch (_) {}
            state.micSourceNode = null;
        }

        state.micSourceNode = state.audioCtx.createMediaStreamSource(stream);

        if (!state.audioAnalyser) {
            state.audioAnalyser = state.audioCtx.createAnalyser();
            state.audioAnalyser.fftSize = 256;
            state.audioAnalyser.smoothingTimeConstant = 0.25;
        }

        state.micSourceNode.connect(state.audioAnalyser);

        if (!state.recAudioDestination) {
            state.recAudioDestination = state.audioCtx.createMediaStreamDestination();
            if (state.soundboardGain) state.soundboardGain.connect(state.recAudioDestination);
        }
        state.micSourceNode.connect(state.recAudioDestination);

        // Clave Web Audio: Crear nodo de bombeo a destino con ganancia 0.0 para que Chromium
        // procese las muestras del micrófono de forma continua hacia los analizadores sin sonar en los parlantes
        if (!state.silentDummyGain) {
            state.silentDummyGain = state.audioCtx.createGain();
            state.silentDummyGain.gain.value = 0.0;
            state.silentDummyGain.connect(state.audioCtx.destination);
        }
        state.micSourceNode.connect(state.silentDummyGain);

        startVUMeterLoop();
    } catch (err) {
        console.error('Mic audio connect error:', err);
    }
}

let isSettingUpMic = false;
async function setupMicrophone(preferredDeviceId = null) {
    if (isSettingUpMic) return;
    isSettingUpMic = true;

    try {
        await initAudioEngine();
        if (state.audioCtx && state.audioCtx.state === 'suspended') {
            await state.audioCtx.resume();
        }

        // Clean up previous mic stream
        if (state.micStream) {
            try {
                state.micStream.getTracks().forEach(t => t.stop());
            } catch (_) {}
            state.micStream = null;
        }

        const deviceId = preferredDeviceId || DOM.audioDeviceSelect?.value || null;
        const useNoiseSuppression = DOM.noiseCancelToggle ? DOM.noiseCancelToggle.checked : false;

        // CRÍTICO: echoCancellation siempre en false para micrófonos USB/estudio como el M13.
        // En Windows, WebRTC AEC clasifica micrófonos USB como eco de parlantes y los silencia a 0%.
        const audioConstraints = {
            echoCancellation: false,
            noiseSuppression: useNoiseSuppression,
            autoGainControl: false,
            ...(deviceId ? { deviceId: { ideal: deviceId } } : {})
        };

        let stream = null;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: audioConstraints,
                video: false
            });
        } catch (specErr) {
            console.warn('Microphone with custom constraints failed, falling back to default mic:', specErr);
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                },
                video: false
            });
        }

        if (!stream || stream.getAudioTracks().length === 0) {
            throw new Error('No se pudo abrir ninguna pista de audio.');
        }

        state.micStream = stream;
        state.audioStream = stream;

        const track = stream.getAudioTracks()[0];
        track.enabled = !state.isMicMuted;
        const micLabel = track.label || 'Micrófono de Windows';
        console.log('🎤 Micrófono conectado con éxito:', micLabel);

        await connectMicToAudioEngine(stream);

        // Update device selection list now that permissions are fully granted
        await populateDevices(false);

        // Ensure current active device is selected in the select element
        if (DOM.audioDeviceSelect) {
            const settings = track.getSettings ? track.getSettings() : {};
            const activeId = settings.deviceId;
            if (activeId && DOM.audioDeviceSelect.value !== activeId) {
                for (let i = 0; i < DOM.audioDeviceSelect.options.length; i++) {
                    if (DOM.audioDeviceSelect.options[i].value === activeId) {
                        DOM.audioDeviceSelect.selectedIndex = i;
                        break;
                    }
                }
            }
        }

        if (DOM.micStatusIcon) {
            DOM.micStatusIcon.className = state.isMicMuted ? 'fas fa-microphone-slash' : 'fas fa-microphone';
            DOM.micStatusIcon.style.color = state.isMicMuted ? 'var(--rec-red)' : 'var(--accent-emerald)';
        }

        const shortLabel = micLabel.length > 28 ? micLabel.slice(0, 26) + '...' : micLabel;
        showToast(`🎤 Micrófono listo: ${shortLabel}`, 'fa-microphone');
        return true;
    } catch (err) {
        console.error('setupMicrophone error:', err);
        showToast('Error al conectar micrófono: ' + (err.message || 'Sin acceso'), 'fa-triangle-exclamation');
        if (DOM.vuBarFill) DOM.vuBarFill.style.width = '0%';
        if (DOM.tabVuBarFill) DOM.tabVuBarFill.style.width = '0%';
        if (DOM.tabVuLevelText) DOM.tabVuLevelText.textContent = 'Error';
        if (DOM.micStatusIcon) DOM.micStatusIcon.style.color = 'var(--rec-red)';
        return false;
    } finally {
        isSettingUpMic = false;
    }
}

// ==================== SYSTEM & EXTERNAL AUDIO CAPTURE (PC / VIDEOS / REDES) ====================
function attachSystemAudioTrack(audioTrack) {
    if (!audioTrack) return;
    if (!state.audioCtx) initAudioEngine();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();

    try {
        if (state.systemAudioSourceNode) {
            try { state.systemAudioSourceNode.disconnect(); } catch (_) {}
            state.systemAudioSourceNode = null;
        }

        const stream = new MediaStream([audioTrack]);
        state.systemAudioStream = stream;
        state.systemAudioSourceNode = state.audioCtx.createMediaStreamSource(stream);

        if (!state.systemAudioGain) {
            state.systemAudioGain = state.audioCtx.createGain();
        }
        state.systemAudioGain.gain.setValueAtTime((state.systemAudioVolume / 100), state.audioCtx.currentTime);
        state.systemAudioSourceNode.connect(state.systemAudioGain);

        // Mezclar con el micrófono en el destino maestro de grabación
        if (!state.recAudioDestination) {
            state.recAudioDestination = state.audioCtx.createMediaStreamDestination();
        }
        state.systemAudioGain.connect(state.recAudioDestination);

        // Analizador dedicado para la barra de nivel del audio del PC / videos
        if (!state.systemAudioAnalyser) {
            state.systemAudioAnalyser = state.audioCtx.createAnalyser();
            state.systemAudioAnalyser.fftSize = 256;
            state.systemAudioAnalyser.smoothingTimeConstant = 0.25;
        }
        state.systemAudioGain.connect(state.systemAudioAnalyser);

        // Bombeo continuo en segundo plano a ganancia 0 para mantener despierto el reloj PCM de HDMI/AMD
        if (!state.silentDummyGain) {
            state.silentDummyGain = state.audioCtx.createGain();
            state.silentDummyGain.gain.value = 0.0;
            state.silentDummyGain.connect(state.audioCtx.destination);
        }
        state.systemAudioGain.connect(state.silentDummyGain);

        state.isSystemAudioActive = true;
        if (DOM.systemAudioToggle) DOM.systemAudioToggle.checked = true;
        if (DOM.systemAudioControls) DOM.systemAudioControls.style.display = 'flex';
        startVUMeterLoop();
    } catch (e) {
        console.warn('attachSystemAudioTrack error:', e);
    }
}

async function startSystemAudioCapture() {
    try {
        if (!state.audioCtx) await initAudioEngine();
        if (state.audioCtx.state === 'suspended') await state.audioCtx.resume();

        const source = DOM.systemAudioSourceSelect?.value || 'loopback';
        state.systemAudioSource = source;

        // Si se eligió una salida de audio específica, enlazarla con setSinkId para despertar el driver HDMI/monitor
        if (state.audioCtx && typeof state.audioCtx.setSinkId === 'function') {
            try {
                await state.audioCtx.setSinkId(source === 'loopback' ? '' : source);
            } catch (err) {
                console.warn('setSinkId warning:', err);
            }
        }

        // Si la pantalla compartida ya está corriendo y contiene pista de audio, utilizarla directamente
        if (state.isScreenSharing && state.screenStream) {
            const screenTracks = state.screenStream.getAudioTracks();
            if (screenTracks.length > 0) {
                attachSystemAudioTrack(screenTracks[0]);
                showToast('🔊 Audio de pantalla / videos activo', 'fa-volume-high');
                return true;
            }
        }

        stopSystemAudioCapture(true);

        let stream = null;
        if (source === 'loopback' || source.startsWith('default') || source.length > 15) {
            // Captura WASAPI de Windows para el sonido del sistema (videos, YouTube, redes, juegos)
            const dispStream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true
            });
            dispStream.getVideoTracks().forEach(t => { t.enabled = false; });
            const aTracks = dispStream.getAudioTracks();
            if (aTracks.length === 0) {
                throw new Error('No se detectó audio del sistema en Windows');
            }
            state.systemLoopbackDispStream = dispStream;
            stream = new MediaStream(aTracks);
        } else {
            // Dispositivo de entrada virtual secundario (Mezcla estéreo o Cable virtual)
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    deviceId: { ideal: source },
                    autoGainControl: false,
                    echoCancellation: false,
                    noiseSuppression: false
                },
                video: false
            });
        }

        const audioTrack = stream.getAudioTracks()[0];
        attachSystemAudioTrack(audioTrack);
        showToast('🔊 Audio del sistema mezclado con el micrófono', 'fa-volume-high');
        return true;
    } catch (err) {
        console.warn('startSystemAudioCapture error:', err);
        stopSystemAudioCapture(true);
        if (DOM.systemAudioToggle) DOM.systemAudioToggle.checked = false;
        if (DOM.systemAudioControls) DOM.systemAudioControls.style.display = 'none';
        showToast('No se pudo activar audio del sistema: ' + (err.message || 'Permiso cancelado'), 'fa-triangle-exclamation');
        return false;
    }
}

function stopSystemAudioCapture(silent = false) {
    if (state.systemLoopbackDispStream) {
        try { state.systemLoopbackDispStream.getTracks().forEach(t => t.stop()); } catch (_) {}
        state.systemLoopbackDispStream = null;
    }
    if (state.systemAudioStream) {
        try { state.systemAudioStream.getTracks().forEach(t => t.stop()); } catch (_) {}
        state.systemAudioStream = null;
    }
    if (state.systemAudioSourceNode) {
        try { state.systemAudioSourceNode.disconnect(); } catch (_) {}
        state.systemAudioSourceNode = null;
    }
    state.isSystemAudioActive = false;
    if (DOM.systemVuBarFill) DOM.systemVuBarFill.style.width = '0%';
    if (DOM.systemVuLevelText) DOM.systemVuLevelText.textContent = '0%';
    if (!silent) showToast('Audio del sistema desactivado');
}

function startVUMeterLoop() {
    if (!state.audioAnalyser && !state.systemAudioAnalyser) return;
    const timeData = new Uint8Array(state.audioAnalyser ? state.audioAnalyser.fftSize : 256);
    const sysTimeData = new Uint8Array(256);

    function updateVU() {
        if (state.audioCtx && state.audioCtx.state === 'suspended') {
            state.audioCtx.resume().catch(() => {});
        }

        // 1. Vumeter del micrófono
        if (!state.micStream || state.isMicMuted || !state.audioAnalyser) {
            state.lipSyncLevel = 0;
            if (DOM.vuBarFill) DOM.vuBarFill.style.width = '0%';
            if (DOM.tabVuBarFill) DOM.tabVuBarFill.style.width = '0%';
            if (DOM.tabVuLevelText) DOM.tabVuLevelText.textContent = state.isMicMuted ? 'Mute' : 'Inactivo';
        } else {
            state.audioAnalyser.getByteTimeDomainData(timeData);
            let sumSquares = 0;
            let peak = 0;
            for (let i = 0; i < timeData.length; i++) {
                const sample = (timeData[i] - 128) / 128;
                const abs = Math.abs(sample);
                if (abs > peak) peak = abs;
                sumSquares += sample * sample;
            }
            const rms = Math.sqrt(sumSquares / timeData.length);
            let percent = 0;
            let rawLip = 0;
            if (peak > 0.005) {
                const energy = (rms * 0.7) + (peak * 0.3);
                percent = Math.min(100, Math.round(Math.pow(energy * 3.0, 0.72) * 100));
                if (percent > 2) {
                    rawLip = Math.min(1, Math.pow(percent / 48, 0.72));
                }
            }
            const smoothFactor = rawLip > state.lipSyncLevel ? 0.65 : 0.35;
            state.lipSyncLevel = state.lipSyncLevel * (1 - smoothFactor) + rawLip * smoothFactor;
            if (DOM.vuBarFill) DOM.vuBarFill.style.width = `${percent}%`;
            if (DOM.tabVuBarFill) DOM.tabVuBarFill.style.width = `${percent}%`;
            if (DOM.tabVuLevelText) DOM.tabVuLevelText.textContent = percent > 0 ? `${percent}%` : '0%';
        }

        // 2. Vumeter del audio del sistema / videos
        if (state.isSystemAudioActive && state.systemAudioAnalyser) {
            state.systemAudioAnalyser.getByteTimeDomainData(sysTimeData);
            let sysSum = 0;
            let sysPeak = 0;
            for (let i = 0; i < sysTimeData.length; i++) {
                const sample = (sysTimeData[i] - 128) / 128;
                const abs = Math.abs(sample);
                if (abs > sysPeak) sysPeak = abs;
                sysSum += sample * sample;
            }
            const sysRms = Math.sqrt(sysSum / sysTimeData.length);
            let sysPercent = 0;
            if (sysPeak > 0.005) {
                const energy = (sysRms * 0.7) + (sysPeak * 0.3);
                sysPercent = Math.min(100, Math.round(Math.pow(energy * 3.0, 0.72) * 100));
            }
            if (DOM.systemVuBarFill) DOM.systemVuBarFill.style.width = `${sysPercent}%`;
            if (DOM.systemVuLevelText) DOM.systemVuLevelText.textContent = sysPercent > 0 ? `${sysPercent}%` : '0%';
        } else {
            if (DOM.systemVuBarFill) DOM.systemVuBarFill.style.width = '0%';
            if (DOM.systemVuLevelText) DOM.systemVuLevelText.textContent = '0%';
        }

        state.vuMeterAnimFrame = requestAnimationFrame(updateVU);
    }

    cancelAnimationFrame(state.vuMeterAnimFrame);
    state.vuMeterAnimFrame = requestAnimationFrame(updateVU);
}

// Synthesized Soundboard FX
function playSoundboardFX(soundType) {
    if (!state.audioCtx) initAudioEngine();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();

    const ctx = state.audioCtx;
    const now = ctx.currentTime;
    const dest = state.soundboardGain;

    switch (soundType) {
        case 'applause': {
            const bufferSize = ctx.sampleRate * 2.2;
            const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.8));
            }
            const noise = ctx.createBufferSource();
            noise.buffer = buffer;
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 1000;
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.01, now);
            gain.gain.exponentialRampToValueAtTime(0.7, now + 0.15);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(dest);
            noise.start(now);
            showToast('👏 Sonido: Aplausos');
            break;
        }
        case 'ding': {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1400, now);
            osc.frequency.exponentialRampToValueAtTime(800, now + 0.8);
            gain.gain.setValueAtTime(0.8, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
            osc.connect(gain);
            gain.connect(dest);
            osc.start(now);
            osc.stop(now + 1.0);
            showToast('🔔 Sonido: Ding');
            break;
        }
        case 'drum': {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(160, now);
            osc.frequency.exponentialRampToValueAtTime(35, now + 0.4);
            gain.gain.setValueAtTime(1.0, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);
            osc.connect(gain);
            gain.connect(dest);
            osc.start(now);
            osc.stop(now + 0.5);
            showToast('🥁 Sonido: Redoble');
            break;
        }
        case 'airhorn': {
            const freqs = [311.13, 370.0, 466.16];
            freqs.forEach(freq => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(freq, now);
                gain.gain.setValueAtTime(0.3, now);
                gain.gain.setValueAtTime(0.3, now + 0.35);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
                osc.connect(gain);
                gain.connect(dest);
                osc.start(now);
                osc.stop(now + 0.5);
            });
            showToast('🎺 Sonido: Airhorn');
            break;
        }
        case 'success': {
            const notes = [523.25, 659.25, 783.99, 1046.50];
            notes.forEach((freq, idx) => {
                const noteTime = now + idx * 0.08;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, noteTime);
                gain.gain.setValueAtTime(0.4, noteTime);
                gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.4);
                osc.connect(gain);
                gain.connect(dest);
                osc.start(noteTime);
                osc.stop(noteTime + 0.5);
            });
            showToast('✨ Sonido: Éxito');
            break;
        }
        case 'beep': {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1000, now);
            gain.gain.setValueAtTime(0.5, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            osc.connect(gain);
            gain.connect(dest);
            osc.start(now);
            osc.stop(now + 0.2);
            break;
        }
    }
}

// ==================== STUDIO RECORDING & CAMERA AUDIO FX ====================
const studioAudio = {
    snapshot: new Audio('assets/audio/snapshot.wav'),
    recordStart: new Audio('assets/audio/record_start.wav'),
    recordStop: new Audio('assets/audio/record_stop.wav'),
    countdown: new Audio('assets/audio/countdown.wav')
};

function playStudioAudio(name) {
    try {
        const sound = studioAudio[name];
        if (sound) {
            sound.currentTime = 0;
            sound.volume = 0.85;
            sound.play().catch(() => { });
        }
    } catch (_) { }
}

// ==================== AI MODELS INITIALIZATION ====================
let mediaPipeInitQueue = Promise.resolve();
function queueMediaPipeTask(task) {
    const nextPromise = mediaPipeInitQueue.then(task).catch(err => {
        console.warn('[MediaPipe Queue Warning]:', err);
    });
    mediaPipeInitQueue = nextPromise;
    return nextPromise;
}

async function initMediaPipeSegmentation() {
    return queueMediaPipeTask(async () => {
        if (state.isMediaPipeReady) return;
        try {
            if (typeof SelfieSegmentation === 'undefined') return;
            state.selfieSegmentation = new SelfieSegmentation({
                locateFile: (file) => `assets/vendor/mediapipe/${file}`
            });
            state.selfieSegmentation.onResults((results) => {
                if (results && results.segmentationMask) {
                    state.segmentationMask = results.segmentationMask;
                }
            });
            try {
                state.selfieSegmentation.setOptions({
                    modelSelection: 1, // 1 is high-accuracy landscape model: stable, clean silhouette
                    selfieMode: false
                });
                await state.selfieSegmentation.initialize();
                state.isMediaPipeReady = true;
                console.log('✅ MediaPipe Segmentation Initialized (Landscape Model 1)');
            } catch (e1) {
                console.warn('MediaPipe Model 1 fallback, trying Model 0:', e1);
                state.selfieSegmentation.setOptions({
                    modelSelection: 0,
                    selfieMode: false
                });
                await state.selfieSegmentation.initialize();
                state.isMediaPipeReady = true;
                console.log('✅ MediaPipe Segmentation Initialized (General Model 0)');
            }
        } catch (err) {
            console.warn('MediaPipe fallback:', err);
        }
    });
}

let isFaceDetectorInitializing = false;
async function initFaceDetector() {
    if (state.isFaceDetectorReady) return;
    if (isFaceDetectorInitializing) return mediaPipeInitQueue;

    isFaceDetectorInitializing = true;
    return queueMediaPipeTask(async () => {
        if (state.isFaceDetectorReady) {
            isFaceDetectorInitializing = false;
            return;
        }
        try {
            if (typeof FaceDetection === 'undefined') {
                console.warn('[FaceDetection] Library not found on window');
                return;
            }
            state.faceDetector = new FaceDetection({
                locateFile: (file) => `assets/vendor/mediapipe/${file}`
            });
            state.faceDetector.setOptions({
                model: 'short',
                minDetectionConfidence: 0.45
            });
            state.faceDetector.onResults(onFaceDetectionResults);
            await state.faceDetector.initialize();
            state.isFaceDetectorReady = true;
            console.log('✅ MediaPipe Face Detection Initialized (Short-range GPU/WASM)');
        } catch (err) {
            console.error('Face detector initialization failed:', err);
            state.isFaceDetectorReady = false;
        } finally {
            isFaceDetectorInitializing = false;
        }
    });
}

function onFaceDetectionResults(results) {
    if (!results || !results.detections || results.detections.length === 0) {
        return;
    }

    const det = results.detections[0];
    const box = det.boundingBox;
    if (!box) return;

    const canvasW = DOM.outputCanvas.width || 1280;
    const canvasH = DOM.outputCanvas.height || 720;

    // Support both boundingBox representations: { xCenter, yCenter } and { xMin, yMin }
    const normW = typeof box.width === 'number' ? box.width : 0.25;
    const normH = typeof box.height === 'number' ? box.height : 0.25;
    let normX = 0.5;
    if (typeof box.xCenter === 'number') {
        normX = box.xCenter;
    } else if (typeof box.xMin === 'number') {
        normX = box.xMin + normW / 2;
    }
    let normY = 0.38;
    if (typeof box.yCenter === 'number') {
        normY = box.yCenter;
    } else if (typeof box.yMin === 'number') {
        normY = box.yMin + normH / 2;
    }

    // Face Center in outputCanvas pixel space
    const faceX = normX * canvasW;
    const faceY = normY * canvasH;
    const faceW = normW * canvasW;
    const faceH = normH * canvasH;

    // Head tilt angle calculation (from eye landmarks)
    let angleRad = 0;
    const landmarks = det.landmarks;
    if (landmarks && landmarks.length >= 2) {
        const rightEye = landmarks[0];
        const leftEye = landmarks[1];
        if (rightEye && leftEye && typeof rightEye.x === 'number' && typeof leftEye.x === 'number') {
            const dX = (leftEye.x - rightEye.x) * canvasW;
            const dY = (leftEye.y - rightEye.y) * canvasH;
            angleRad = Math.atan2(dY, dX);
        }
    }

    state.detectedFace = {
        normX: normX,
        normY: normY,
        normW: normW,
        normH: normH,
        x: faceX,
        y: faceY,
        width: faceW,
        height: faceH,
        angle: angleRad,
        lastSeen: performance.now()
    };
}

// ==================== DECOUPLED ADAPTIVE BACKGROUND AI (ZERO CAMERA LAG) ====================
let aiLoopTimer = null;

async function runAdaptiveAILoop() {
    if (!state.isCameraRunning) {
        aiLoopTimer = setTimeout(runAdaptiveAILoop, 250);
        return;
    }

    const needsSegmentation = (state.bgMode !== 'none' && state.bgMode !== 'chroma');
    const needsFaceTracking = (state.emojiMaskActive && state.emojiAutoTrack);

    // If no AI feature is active, sleep and do ZERO computation! Keeps camera 100% fluent at 60 FPS
    if (!needsSegmentation && !needsFaceTracking) {
        aiLoopTimer = setTimeout(runAdaptiveAILoop, 150);
        return;
    }

    const videoSource = getActiveVideoSource();
    const isReady = videoSource && (
        (videoSource instanceof HTMLCanvasElement && videoSource.width > 0) ||
        (videoSource.readyState !== undefined && videoSource.readyState >= 2)
    );

    if (isReady && !state.isAIWorking) {
        state.isAIWorking = true;
        try {
            drawVideoCover(aiInputCtx, videoSource, 0, 0, aiInputCanvas.width, aiInputCanvas.height);

            // 1. Segmentation (run only if virtual background or blur active)
            if (needsSegmentation && state.isMediaPipeReady && state.selfieSegmentation) {
                await state.selfieSegmentation.send({ image: aiInputCanvas });
            }

            // 2. Face Tracking (run if emoji mask active)
            if (needsFaceTracking) {
                if (!state.isFaceDetectorReady && !isFaceDetectorInitializing) {
                    initFaceDetector();
                } else if (state.isFaceDetectorReady && state.faceDetector) {
                    await state.faceDetector.send({ image: aiInputCanvas });
                }
            }
        } catch (e) {
            console.warn('[Adaptive AI Loop Warning]:', e);
        } finally {
            state.isAIWorking = false;
        }
    }

    // High-speed tracking: run at 35-40 FPS (25ms interval) for ultra-fluid face following
    const delay = needsFaceTracking ? 25 : (needsSegmentation ? 33 : 150);
    aiLoopTimer = setTimeout(runAdaptiveAILoop, delay);
}

// Start adaptive AI loop
runAdaptiveAILoop();

// ==================== CAMERA & STREAM LIFECYCLE ====================
async function populateDevices(triggerMicSetup = false) {
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (DOM.cameraDeviceSelect) {
            const currentVal = DOM.cameraDeviceSelect.value;
            DOM.cameraDeviceSelect.innerHTML = '';
            const videoInputs = devices.filter(d => d.kind === 'videoinput');
            videoInputs.forEach((device, index) => {
                const opt = document.createElement('option');
                opt.value = device.deviceId;
                const lbl = device.label || `Cámara ${index + 1}`;
                const isPhone = /iriun|droidcam|camo|epoccam|edmacam|phone|móvil|movil|android|iphone/i.test(lbl);
                opt.textContent = isPhone ? `📱 ${lbl} (Teléfono Móvil)` : lbl;
                DOM.cameraDeviceSelect.appendChild(opt);
            });

            // Option to connect custom Wi-Fi IP Camera
            const ipOpt = document.createElement('option');
            ipOpt.value = 'ip_camera_custom';
            ipOpt.textContent = '📡 Conectar Teléfono por Wi-Fi (URL IP)...';
            DOM.cameraDeviceSelect.appendChild(ipOpt);

            if (videoInputs.length === 0) {
                const noCamOpt = document.createElement('option');
                noCamOpt.value = '';
                noCamOpt.textContent = 'Sin cámaras físicas (Usa cámara de teléfono)';
                DOM.cameraDeviceSelect.prepend(noCamOpt);
            }

            if (currentVal) DOM.cameraDeviceSelect.value = currentVal;
        }

        if (DOM.audioDeviceSelect) {
            const currentAudio = DOM.audioDeviceSelect.value;
            DOM.audioDeviceSelect.innerHTML = '';
            const audioInputs = devices.filter(d => d.kind === 'audioinput');

            // Default Option
            const defOpt = document.createElement('option');
            defOpt.value = '';
            defOpt.textContent = '🎙️ Micrófono Predeterminado del Sistema';
            DOM.audioDeviceSelect.appendChild(defOpt);

            let selectedOptFound = false;
            let m13DeviceId = null;

            audioInputs.forEach((device, index) => {
                const opt = document.createElement('option');
                opt.value = device.deviceId;
                const lbl = device.label || `Micrófono ${index + 1}`;

                const isM13 = /m13/i.test(lbl);
                const isUsb = /usb/i.test(lbl);

                if (isM13) {
                    opt.textContent = `⭐ 🎤 ${lbl} (Tu Micrófono M13)`;
                    m13DeviceId = device.deviceId;
                } else if (isUsb) {
                    opt.textContent = `🎙️ ${lbl} (USB Studio)`;
                    if (!m13DeviceId) m13DeviceId = device.deviceId;
                } else {
                    opt.textContent = `🎤 ${lbl}`;
                }

                if (currentAudio && device.deviceId === currentAudio) {
                    opt.selected = true;
                    selectedOptFound = true;
                }

                DOM.audioDeviceSelect.appendChild(opt);
            });

            // Auto-select M13 if found and no specific choice was made
            if (!selectedOptFound && m13DeviceId && !currentAudio) {
                DOM.audioDeviceSelect.value = m13DeviceId;
            } else if (selectedOptFound) {
                DOM.audioDeviceSelect.value = currentAudio;
            }

            if (triggerMicSetup && !state.micStream) {
                setupMicrophone(DOM.audioDeviceSelect.value).catch(() => {});
            }
        }

        // Populate secondary / system audio sources (Dispositivos de Salida de Audio de Windows)
        if (DOM.systemAudioSourceSelect) {
            const currentSystemSource = DOM.systemAudioSourceSelect.value || 'loopback';
            DOM.systemAudioSourceSelect.innerHTML = '';

            const loopOpt = document.createElement('option');
            loopOpt.value = 'loopback';
            loopOpt.textContent = '🖥️ Audio General del Sistema (Predeterminado de Windows)';
            DOM.systemAudioSourceSelect.appendChild(loopOpt);

            let matched = false;

            // Listar las salidas reales de Windows (Monitores HDMI, Auriculares, Altavoces)
            const audioOutputs = devices.filter(d => d.kind === 'audiooutput');
            audioOutputs.forEach((device) => {
                if (!device.deviceId || device.deviceId === 'default') return;
                const opt = document.createElement('option');
                opt.value = device.deviceId;
                const lbl = device.label || 'Dispositivo de Salida';
                if (/lg|monitor|hdmi|tv|display/i.test(lbl)) {
                    opt.textContent = `📺 ${lbl}`;
                } else if (/auricular|headphone|tg-113|bluetooth|hands-free/i.test(lbl)) {
                    opt.textContent = `🎧 ${lbl}`;
                } else if (/digital|spdif|optical/i.test(lbl)) {
                    opt.textContent = `🔉 ${lbl}`;
                } else {
                    opt.textContent = `🔊 ${lbl}`;
                }
                if (currentSystemSource === device.deviceId) {
                    opt.selected = true;
                    matched = true;
                }
                DOM.systemAudioSourceSelect.appendChild(opt);
            });

            // Dispositivos virtuales de mezcla (Mezcla estéreo, VB-Cable) si existen
            const virtualMix = devices.filter(d => d.kind === 'audioinput' && /mezcla|stereo mix|vb-cable|cable output|what u hear/i.test(d.label));
            virtualMix.forEach((device) => {
                const opt = document.createElement('option');
                opt.value = device.deviceId;
                opt.textContent = `🎛️ ${device.label}`;
                if (currentSystemSource === device.deviceId) {
                    opt.selected = true;
                    matched = true;
                }
                DOM.systemAudioSourceSelect.appendChild(opt);
            });

            if (!matched && currentSystemSource === 'loopback') loopOpt.selected = true;
        }
    } catch (err) {
        console.warn('Device enum error:', err);
    }
}

let mjpegImg = null;
let mjpegCanvas = null;
let mjpegCtx = null;
let mjpegAnimId = null;
let activeStreamLoopFn = null;
let lastMjpegLoopTime = 0;

async function connectIpCamera() {
    let rawInput = DOM.ipCamUrlInput?.value?.trim();
    if (!rawInput) {
        showToast('Ingresa la URL del teléfono (ej: http://192.168.0.X:8080/video)', 'fa-triangle-exclamation');
        return;
    }

    if (!rawInput.startsWith('http://') && !rawInput.startsWith('https://')) {
        rawInput = 'http://' + rawInput;
    }

    let url = rawInput;
    try {
        const u = new URL(rawInput);
        if (!u.port) u.port = '8080';
        if (u.pathname === '/' || !u.pathname) u.pathname = '/video';
        url = u.toString();
    } catch (_) {
        if (!url.endsWith('/video') && !url.endsWith('/mjpeg') && !url.endsWith('/frame')) {
            url = url.replace(/\/+$/, '') + '/video';
        }
    }

    if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = url;

    const isUsb = url.includes('localhost') || url.includes('127.0.0.1');

    try {
        if (isUsb) {
            showToast('Activando túnel USB de alta velocidad...', 'fa-bolt');
            if (window.electronAPI && window.electronAPI.setupUsbBridge) {
                try {
                    await window.electronAPI.setupUsbBridge();
                } catch (_) {}
            }
            await new Promise(r => setTimeout(r, 600));
        } else {
            showToast('Conectando a cámara del teléfono...', 'fa-wifi');
        }

        // Stop current stream if running
        stopCamera();

        if (mjpegAnimId) {
            cancelAnimationFrame(mjpegAnimId);
            mjpegAnimId = null;
        }

        if (!mjpegCanvas) {
            mjpegCanvas = document.createElement('canvas');
            mjpegCanvas.width = 1280;
            mjpegCanvas.height = 720;
            mjpegCtx = mjpegCanvas.getContext('2d', { alpha: false });
        }

        if (mjpegImg) {
            mjpegImg.src = '';
            mjpegImg.onload = null;
            mjpegImg.onerror = null;
        }

        mjpegImg = new Image();
        mjpegImg.crossOrigin = 'anonymous';
        mjpegImg.src = url;

        // Poll for first frame decode (naturalWidth > 0) — USB may need extra time
        const maxPolls = isUsb ? 50 : 30;
        let frameReady = false;
        for (let i = 0; i < maxPolls; i++) {
            if (mjpegImg.naturalWidth > 0 && mjpegImg.naturalHeight > 0) {
                frameReady = true;
                break;
            }
            await new Promise(r => setTimeout(r, 100));
        }

        if (!frameReady) {
            // Snapshot test fallback
            const frameUrl = url.replace(/\/video|\/mjpeg/i, '/frame');
            try {
                const res = await fetch(frameUrl, { mode: 'cors' });
                if (res.ok) {
                    const blob = await res.blob();
                    const objUrl = URL.createObjectURL(blob);
                    mjpegImg.src = objUrl;
                    await new Promise(r => setTimeout(r, 150));
                    frameReady = true;
                    setTimeout(() => { if (state.isCameraRunning) mjpegImg.src = url; }, 500);
                }
            } catch (_) {}
        }

        const streamWidth = mjpegImg.naturalWidth || 1280;
        const streamHeight = mjpegImg.naturalHeight || 720;
        mjpegCanvas.width = streamWidth;
        mjpegCanvas.height = streamHeight;
        state.targetWidth = streamWidth;
        state.targetHeight = streamHeight;

        [DOM.outputCanvas, DOM.maskCanvas, DOM.bgCanvas].forEach(c => {
            if (c) { c.width = state.targetWidth; c.height = state.targetHeight; }
        });
        [DOM.outputCtx, DOM.bgCtx, DOM.maskCtx].forEach(ctx => {
            if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
        });

        // Adapt AI & feathering offscreen buffers to exact camera aspect ratio
        const subW = 480;
        const subH = Math.round((subW * state.targetHeight) / state.targetWidth) || 270;
        aiInputCanvas.width = subW;
        aiInputCanvas.height = subH;
        smoothMaskCanvas.width = subW;
        smoothMaskCanvas.height = subH;
        fastBlurCanvas.width = subW;
        fastBlurCanvas.height = subH;

        const chromaH = Math.round((chromaCanvas.width * state.targetHeight) / state.targetWidth) || 360;
        chromaCanvas.height = chromaH;

        let isFetchingFrame = false;
        const frameUrl = url.replace(/\/video|\/mjpeg/i, '/frame');

        async function streamLoop() {
            if (!state.isCameraRunning) return;
            lastMjpegLoopTime = performance.now();

            // Ultra-Fast Zero-Lag Pipeline:
            // When mjpegImg receives the hardware-accelerated video stream, blit directly with 0ms delay
            if (mjpegImg && mjpegImg.naturalWidth > 0) {
                if (mjpegCanvas.width !== mjpegImg.naturalWidth || mjpegCanvas.height !== mjpegImg.naturalHeight) {
                    mjpegCanvas.width = mjpegImg.naturalWidth;
                    mjpegCanvas.height = mjpegImg.naturalHeight;
                    state.targetWidth = mjpegImg.naturalWidth;
                    state.targetHeight = mjpegImg.naturalHeight;
                    [DOM.outputCanvas, DOM.maskCanvas, DOM.bgCanvas].forEach(c => {
                        if (c) { c.width = state.targetWidth; c.height = state.targetHeight; }
                    });
                    const subW = 480;
                    const subH = Math.round((subW * state.targetHeight) / state.targetWidth) || 270;
                    aiInputCanvas.width = subW;
                    aiInputCanvas.height = subH;
                    smoothMaskCanvas.width = subW;
                    smoothMaskCanvas.height = subH;
                    fastBlurCanvas.width = subW;
                    fastBlurCanvas.height = subH;
                }
                mjpegCtx.clearRect(0, 0, mjpegCanvas.width, mjpegCanvas.height);
                mjpegCtx.drawImage(mjpegImg, 0, 0, mjpegCanvas.width, mjpegCanvas.height);
            } else if (!isFetchingFrame) {
                // Snapshot polling ONLY as fallback if MJPEG stream hasn't decoded yet
                isFetchingFrame = true;
                try {
                    const res = await fetch(frameUrl, { cache: 'no-store' });
                    if (res.ok) {
                        const blob = await res.blob();
                        const bitmap = await createImageBitmap(blob);
                        if (mjpegCanvas.width !== bitmap.width || mjpegCanvas.height !== bitmap.height) {
                            mjpegCanvas.width = bitmap.width;
                            mjpegCanvas.height = bitmap.height;
                            state.targetWidth = bitmap.width;
                            state.targetHeight = bitmap.height;
                            [DOM.outputCanvas, DOM.maskCanvas, DOM.bgCanvas].forEach(c => {
                                if (c) { c.width = state.targetWidth; c.height = state.targetHeight; }
                            });
                        }
                        mjpegCtx.clearRect(0, 0, mjpegCanvas.width, mjpegCanvas.height);
                        mjpegCtx.drawImage(bitmap, 0, 0, mjpegCanvas.width, mjpegCanvas.height);
                        bitmap.close();
                    }
                } catch (_) {
                } finally {
                    isFetchingFrame = false;
                }
            }

            if (state.isCameraRunning) {
                if (state.isMainWindowHidden || document.hidden) {
                    mjpegAnimId = setTimeout(streamLoop, 16);
                } else {
                    mjpegAnimId = requestAnimationFrame(streamLoop);
                }
            }
        }

        activeStreamLoopFn = streamLoop;
        if (state.isMainWindowHidden || document.hidden) {
            mjpegAnimId = setTimeout(streamLoop, 16);
        } else {
            mjpegAnimId = requestAnimationFrame(streamLoop);
        }

        // Capture stream at 60 FPS
        const stream = mjpegCanvas.captureStream(60);
        state.webcamStream = stream;
        DOM.webcamVideo.crossOrigin = 'anonymous';
        DOM.webcamVideo.src = '';
        DOM.webcamVideo.srcObject = stream;
        DOM.webcamVideo.muted = true;
        DOM.webcamVideo.playsInline = true;

        await DOM.webcamVideo.play();
        state.isIpCamera = true;
        state.isCameraRunning = true;

        // Ensure PC microphone (e.g. M13) is active when phone is used as camera
        if (!state.micStream) {
            setupMicrophone().catch(e => console.warn('setupMicrophone phone connect:', e));
        }

        updateDisplayMode();
        updateCameraUI(true);
        updateHudResolutionTag(state.targetWidth, state.targetHeight, 30);

        updateSystemStatus(isUsb ? 'EN VIVO - TELÉFONO USB' : 'EN VIVO - TELÉFONO WI-FI', true);
        showToast(isUsb ? '⚡ Teléfono conectado por cable USB (60 FPS)' : '📱 Teléfono conectado por Wi-Fi', 'fa-circle-check');

        cancelAnimationFrame(state.animFrameId);
        clearTimeout(state.animFrameId);
        renderMasterLoop();
        startRealFpsTracker();
        syncFloatingPipState();

        if (!state.isVirtualCamRunning) {
            startVirtualCamera();
        }
    } catch (err) {
        console.error('IP Cam connect error:', err);
        showToast('Error de conexión: ' + (err.message || 'Verifica la IP o el cable USB'), 'fa-triangle-exclamation');
    }
}

const RESOLUTION_PROFILES = {
    '2160': { width: 3840, height: 2160, fps: 30, label: '4K' },
    '1080': { width: 1920, height: 1080, fps: 60, label: '1080p' },
    '720':  { width: 1280, height: 720,  fps: 60, label: '720p' },
    '480':  { width: 854,  height: 480,  fps: 60, label: '480p' }
};

function getSelectedResolutionProfile() {
    const key = DOM.resQualitySelect?.value || '720';
    return { key, ...(RESOLUTION_PROFILES[key] || RESOLUTION_PROFILES['720']) };
}

function updateHudResolutionTag(width, height, fps) {
    if (!DOM.hudResTag || !height) return;
    const roundedFps = Math.max(1, Math.round(fps || 30));
    const resLabel = height >= 2160 ? '4K' : `${height}p`;
    DOM.hudResTag.textContent = `${resLabel}${roundedFps} • RAW LIVE`;
}

function getRecordingBitrate(width, height) {
    const pixels = (width || 1280) * (height || 720);
    if (pixels >= 3840 * 2160) return 20000000; // 20 Mbps para 4K
    if (pixels >= 1920 * 1080) return 10000000; // 10 Mbps para 1080p
    if (pixels >= 1280 * 720) return 6000000;   // 6 Mbps para 720p
    return 3000000;                             // 3 Mbps para 480p
}

function getRecordingDimensions() {
    const profile = getSelectedResolutionProfile();
    const effW = Math.max(state.targetWidth || 0, profile.key === '2160' ? 3840 : 0);
    const effH = Math.max(state.targetHeight || 0, profile.key === '2160' ? 2160 : 0);

    let shortEdge = 720;
    let longEdge = 1280;
    if (effH >= 2000 || effW >= 3000) {
        shortEdge = 2160;
        longEdge = 3840;
    } else if (effH >= 1000 || effW >= 1900) {
        shortEdge = 1080;
        longEdge = 1920;
    } else if (effH < 600) {
        shortEdge = 480;
        longEdge = 854;
    }

    switch (state.currentRatio) {
        case '9:16':
            return { width: shortEdge, height: longEdge };
        case '9:18':
            return { width: shortEdge, height: shortEdge * 2 };
        case '1:1':
            return { width: shortEdge, height: shortEdge };
        case '4:3':
            return { width: Math.round((shortEdge * 4) / 3), height: shortEdge };
        default:
            return { width: longEdge, height: shortEdge };
    }
}

async function sendMobileQualityCommand(qualityKey) {
    const rawUrl = DOM.ipCamUrlInput?.value?.trim();
    if (!rawUrl) return false;
    const mobileQuality = (qualityKey === '2160') ? '1080' : (['1080', '720', '480'].includes(qualityKey) ? qualityKey : '720');
    try {
        const u = new URL(rawUrl.startsWith('http') ? rawUrl : `http://${rawUrl}`);
        const ctrlUrl = `${u.origin}/control?quality=${mobileQuality}`;
        await fetch(ctrlUrl, { mode: 'no-cors', cache: 'no-store' });
        return true;
    } catch (err) {
        console.warn('sendMobileQualityCommand warning:', err);
        return false;
    }
}

async function openCameraStream(deviceId, profile) {
    const deviceConstraint = deviceId ? { deviceId: { exact: deviceId } } : {};
    const attempts = [
        // 1. Exact target resolution + preferred FPS (prevents Chromium from dropping 1080p30 to 720p60)
        {
            ...deviceConstraint,
            width: { exact: profile.width },
            height: { exact: profile.height },
            frameRate: { ideal: profile.fps }
        },
        // 2. Exact height + ideal width (supports 640x480 or DCI 4K 4096x2160)
        {
            ...deviceConstraint,
            width: { ideal: profile.width },
            height: { exact: profile.height },
            frameRate: { ideal: profile.fps }
        },
        // 3. Ideal resolution without frameRate bias
        {
            ...deviceConstraint,
            width: { ideal: profile.width },
            height: { ideal: profile.height }
        },
        // 4. Final driver default fallback
        {
            ...deviceConstraint,
            frameRate: { ideal: 30 }
        }
    ];

    let lastErr = null;
    for (const videoConstraints of attempts) {
        try {
            return await navigator.mediaDevices.getUserMedia({ video: videoConstraints });
        } catch (err) {
            lastErr = err;
            if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' || err.name === 'NotFoundError')) {
                throw err;
            }
        }
    }
    throw lastErr || new Error('No se pudo abrir la cámara');
}

async function startCamera() {
    try {
        updateSystemStatus('INICIANDO CÁMARA...', false);

        // Reset IP camera and screen share state when starting local USB webcam
        state.isIpCamera = false;
        state.isScreenSharing = false;
        if (state.screenStream) {
            try { state.screenStream.getTracks().forEach(t => t.stop()); } catch (_) {}
            state.screenStream = null;
        }
        DOM.screenShareBtn?.classList.remove('btn-active-primary');
        if (mjpegAnimId) {
            cancelAnimationFrame(mjpegAnimId);
            clearTimeout(mjpegAnimId);
            mjpegAnimId = null;
        }
        activeStreamLoopFn = null;

        // Stop previous stream cleanly
        if (state.webcamStream) {
            state.webcamStream.getTracks().forEach(t => t.stop());
            state.webcamStream = null;
        }

        const deviceId = DOM.cameraDeviceSelect?.value || null;
        const profile = getSelectedResolutionProfile();
        const stream = await openCameraStream(deviceId, profile);

        const probeTrack = stream.getVideoTracks()[0];
        const nativeSettings = probeTrack?.getSettings() || {};
        const actualWidth = nativeSettings.width || profile.width;
        const actualHeight = nativeSettings.height || profile.height;
        const actualFpsCapability = nativeSettings.frameRate || 30;

        console.log('📷 Camera stream ready:', actualWidth, 'x', actualHeight, '@', actualFpsCapability, 'FPS');

        // ─── STEP 4: Attach to video element ──────────────────────────────
        state.webcamStream = stream;
        DOM.webcamVideo.srcObject = stream;
        DOM.webcamVideo.muted = true;
        DOM.webcamVideo.playsInline = true;
        await DOM.webcamVideo.play();

        if (DOM.webcamVideo.readyState < 2 || !DOM.webcamVideo.videoWidth) {
            await new Promise((resolve) => {
                DOM.webcamVideo.onloadedmetadata = resolve;
                setTimeout(resolve, 500);
            });
        }

        const videoTrack = stream.getVideoTracks()[0];
        const settings = videoTrack?.getSettings() || {};
        console.log('📷 Live stream settings:', settings);

        const sensorWidth = settings.width || DOM.webcamVideo.videoWidth || actualWidth || profile.width;
        const sensorHeight = settings.height || DOM.webcamVideo.videoHeight || actualHeight || profile.height;
        const upscaledForTarget = (profile.key === '1080' || profile.key === '2160') && sensorWidth < profile.width;

        // Output canvas uses native sensor resolution, or requested 1080p/4K target if driver capped lower
        state.targetWidth = upscaledForTarget ? profile.width : sensorWidth;
        state.targetHeight = upscaledForTarget ? profile.height : sensorHeight;

        [DOM.outputCanvas, DOM.maskCanvas, DOM.bgCanvas].forEach(c => {
            if (c) { c.width = state.targetWidth; c.height = state.targetHeight; }
        });
        [DOM.outputCtx, DOM.bgCtx, DOM.maskCtx].forEach(ctx => {
            if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
        });

        // Adapt AI & feathering offscreen buffers to exact camera aspect ratio
        const subW = 480;
        const subH = Math.round((subW * state.targetHeight) / state.targetWidth) || 270;
        aiInputCanvas.width = subW;
        aiInputCanvas.height = subH;
        smoothMaskCanvas.width = subW;
        smoothMaskCanvas.height = subH;
        fastBlurCanvas.width = subW;
        fastBlurCanvas.height = subH;

        const chromaH = Math.round((chromaCanvas.width * state.targetHeight) / state.targetWidth) || 360;
        chromaCanvas.height = chromaH;

        // Ensure dedicated microphone is active (independent of video source)
        if (!state.micStream) {
            setupMicrophone().catch(e => console.warn('setupMicrophone on startCamera:', e));
        }

        state.isCameraRunning = true;
        updateDisplayMode();
        updateCameraUI(true);

        const reportedFps = Math.round(settings.frameRate || actualFpsCapability || 30);
        updateHudResolutionTag(state.targetWidth, state.targetHeight, reportedFps);

        const liveLabel = upscaledForTarget
            ? `EN VIVO - ${state.targetWidth}×${state.targetHeight} (sensor ${sensorWidth}×${sensorHeight})`
            : `EN VIVO - ${state.targetWidth}×${state.targetHeight}`;
        updateSystemStatus(liveLabel, true);
        showToast(
            upscaledForTarget
                ? `📷 Sensor ${sensorWidth}×${sensorHeight} → salida ${state.targetWidth}×${state.targetHeight} @ ${reportedFps}fps`
                : `📷 ${state.targetWidth}×${state.targetHeight} @ ${reportedFps}fps`
        );

        cancelAnimationFrame(state.animFrameId);
        clearTimeout(state.animFrameId);
        renderMasterLoop();
        startRealFpsTracker();
        syncFloatingPipState();

        if (!state.isVirtualCamRunning) {
            startVirtualCamera();
        }

        populateDevices();
    } catch (err) {
        console.error('Start camera error:', err);
        updateSystemStatus('ERROR CÁMARA', false);
        showToast('Error de cámara: ' + err.message, 'fa-circle-exclamation');
    }
}


function stopCamera() {
    stopRealFpsTracker();
    if (state.isRecording) stopRecording();

    if (state.webcamStream) {
        state.webcamStream.getTracks().forEach(t => t.stop());
        state.webcamStream = null;
    }

    if (state.screenStream) {
        state.screenStream.getTracks().forEach(t => t.stop());
        state.screenStream = null;
        state.isScreenSharing = false;
    }

    cancelAnimationFrame(state.animFrameId);
    clearTimeout(state.animFrameId);
    cancelAnimationFrame(mjpegAnimId);
    clearTimeout(mjpegAnimId);
    activeStreamLoopFn = null;
    DOM.outputCtx.clearRect(0, 0, DOM.outputCanvas.width, DOM.outputCanvas.height);
    DOM.outputCanvas.style.filter = '';
    DOM.webcamVideo.style.filter = '';
    DOM.webcamVideo.style.opacity = '0';
    state.lastFilterString = '';

    state.isIpCamera = false;
    state.isCameraRunning = false;
    updateCameraUI(false);
    updateSystemStatus('STANDBY', false);
    if (DOM.vuBarFill) DOM.vuBarFill.style.width = '0%';
    syncFloatingPipState();
    showToast('Cámara detenida');
}

function updateCameraUI(isRunning) {
    if (DOM.toggleCameraBtn) {
        DOM.toggleCameraBtn.className = isRunning ? 'action-btn btn-active-danger' : 'action-btn btn-active-primary';
        DOM.cameraBtnText.textContent = isRunning ? 'Detener Cámara' : 'Iniciar Cámara';
        const icon = DOM.toggleCameraBtn.querySelector('i');
        if (icon) icon.className = isRunning ? 'fas fa-video-slash' : 'fas fa-video';
    }
}

// ==================== SCREEN SHARING & DESKTOP PIP ====================
async function toggleScreenShare() {
    if (state.isScreenSharing) {
        if (state.screenStream) {
            state.screenStream.getTracks().forEach(t => t.stop());
            state.screenStream = null;
        }
        state.isScreenSharing = false;
        state.cameraPipActive = false;
        if (DOM.pipToggle) DOM.pipToggle.checked = false;
        if (DOM.pipControls) DOM.pipControls.style.display = 'none';
        DOM.screenShareBtn?.classList.remove('btn-active-primary');
        DOM.quickPipBtn?.classList.remove('btn-active-primary');
        DOM.nativePipBtn?.classList.remove('btn-active-primary');
        syncFloatingPipState();

        if (DOM.systemAudioToggle?.checked) {
            // Reanudar loopback de audio si el interruptor general sigue activo
            startSystemAudioCapture().catch(() => {});
        } else {
            stopSystemAudioCapture(true);
        }

        showToast('Captura de escritorio finalizada');
    } else {
        if (!state.isCameraRunning) {
            await startCamera();
        }
        try {
            state.screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    cursor: 'always',
                    frameRate: { ideal: 60, max: 60 }
                },
                audio: true
            });
            DOM.screenShareVideo.srcObject = state.screenStream;
            await DOM.screenShareVideo.play();
            state.isScreenSharing = true;

            // Conectar directamente el audio del escritorio y video compartido al motor de grabación
            const screenAudioTracks = state.screenStream.getAudioTracks();
            if (screenAudioTracks.length > 0) {
                if (state.systemLoopbackDispStream) {
                    try { state.systemLoopbackDispStream.getTracks().forEach(t => t.stop()); } catch (_) {}
                    state.systemLoopbackDispStream = null;
                }
                attachSystemAudioTrack(screenAudioTracks[0]);
            }

            state.cameraPipActive = true;
            if (DOM.pipToggle) DOM.pipToggle.checked = true;
            if (DOM.pipControls) DOM.pipControls.style.display = 'flex';
            DOM.screenShareBtn?.classList.add('btn-active-primary');
            DOM.quickPipBtn?.classList.add('btn-active-primary');
            DOM.nativePipBtn?.classList.add('btn-active-primary');

            state.screenStream.getVideoTracks()[0].onended = () => {
                if (state.isScreenSharing) toggleScreenShare();
            };
            syncFloatingPipState();
            showToast('🖥️ Escritorio activo con miniatura flotante (arrastrable)', 'fa-desktop');
        } catch (err) {
            console.warn('Screen share error or cancelled:', err);
            if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
                showToast('Error al capturar pantalla: ' + err.message, 'fa-triangle-exclamation');
            } else {
                showToast('Captura de pantalla cancelada');
            }
        }
    }
}

// ==================== PROCEDURAL ANIMATED BACKGROUNDS ====================
let animBgCounter = 0;
function drawProceduralBackground(ctx, width, height, type) {
    animBgCounter += 0.025;

    switch (type) {
        case 'cyberpunk': {
            const grad = ctx.createLinearGradient(0, 0, 0, height);
            grad.addColorStop(0, '#090514');
            grad.addColorStop(0.6, '#180a32');
            grad.addColorStop(1, '#05020a');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);

            ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
            ctx.lineWidth = 1.5;
            for (let i = 0; i < 35; i++) {
                const rx = ((i * 47 + animBgCounter * 120) % width);
                const ry = ((i * 31 + animBgCounter * 350) % height);
                ctx.beginPath();
                ctx.moveTo(rx, ry);
                ctx.lineTo(rx - 8, ry + 25);
                ctx.stroke();
            }

            const glowGrad = ctx.createRadialGradient(width * 0.7, height * 0.8, 10, width * 0.7, height * 0.8, 300);
            glowGrad.addColorStop(0, 'rgba(236, 72, 153, 0.35)');
            glowGrad.addColorStop(1, 'transparent');
            ctx.fillStyle = glowGrad;
            ctx.fillRect(0, 0, width, height);
            break;
        }

        case 'neon': {
            ctx.fillStyle = '#0a0a14';
            ctx.fillRect(0, 0, width, height);

            const horizon = height * 0.65;
            const sunGrad = ctx.createRadialGradient(width / 2, horizon - 20, 10, width / 2, horizon - 20, 160);
            sunGrad.addColorStop(0, '#f43f5e');
            sunGrad.addColorStop(0.8, '#ec4899');
            sunGrad.addColorStop(1, 'transparent');
            ctx.fillStyle = sunGrad;
            ctx.fillRect(0, 0, width, horizon);

            ctx.strokeStyle = 'rgba(99, 102, 241, 0.45)';
            ctx.lineWidth = 2;
            const gridOffset = (animBgCounter * 30) % 40;

            for (let y = horizon; y < height; y += (y - horizon) * 0.25 + 6) {
                const py = y + gridOffset * 0.2;
                if (py > height) continue;
                ctx.beginPath();
                ctx.moveTo(0, py);
                ctx.lineTo(width, py);
                ctx.stroke();
            }

            for (let x = -width; x < width * 2; x += 80) {
                ctx.beginPath();
                ctx.moveTo(width / 2, horizon);
                ctx.lineTo(x, height);
                ctx.stroke();
            }
            break;
        }

        case 'bokeh': {
            const grad = ctx.createLinearGradient(0, 0, width, height);
            grad.addColorStop(0, '#1c1917');
            grad.addColorStop(1, '#0c0a09');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);

            for (let i = 0; i < 12; i++) {
                const bx = width * 0.5 + Math.sin(animBgCounter * 0.4 + i * 1.5) * (width * 0.4);
                const by = height * 0.5 + Math.cos(animBgCounter * 0.3 + i * 1.1) * (height * 0.35);
                const r = 50 + (i % 5) * 35;
                const bGrad = ctx.createRadialGradient(bx, by, 0, bx, by, r);
                bGrad.addColorStop(0, i % 2 === 0 ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.2)');
                bGrad.addColorStop(1, 'transparent');
                ctx.fillStyle = bGrad;
                ctx.beginPath();
                ctx.arc(bx, by, r, 0, Math.PI * 2);
                ctx.fill();
            }
            break;
        }

        case 'particles': {
            ctx.fillStyle = '#07090e';
            ctx.fillRect(0, 0, width, height);
            for (let i = 0; i < 25; i++) {
                const px = (i * 67 + animBgCounter * 15) % width;
                const py = (i * 89 + Math.sin(animBgCounter + i) * 30) % height;
                ctx.fillStyle = 'rgba(99, 102, 241, 0.5)';
                ctx.beginPath();
                ctx.arc(px, py, 2.5, 0, Math.PI * 2);
                ctx.fill();
            }
            break;
        }
    }
}

// Preset Backgrounds
function drawPresetBackground(ctx, w, h, preset) {
    const presets = {
        office: ['#1e293b', '#0f172a'],
        loft: ['#78350f', '#1c1917'],
        cyber: ['#4c1d95', '#0f172a'],
        sunset: ['#f43f5e', '#fb923c'],
        forest: ['#064e3b', '#022c22'],
        minimal: ['#334155', '#1e293b']
    };
    const colors = presets[preset] || presets.office;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(1, colors[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
}

// ==================== CHROMA KEY (Fast - processes at reduced resolution) ====================
function applyChromaKeyPassFast(sourceVideo, outCtx, outWidth, outHeight) {
    // Work on a small downscaled canvas first to reduce pixel count dramatically
    const cw = chromaCanvas.width;
    const ch = chromaCanvas.height;
    chromaCtx.drawImage(sourceVideo, 0, 0, cw, ch);
    const imgData = chromaCtx.getImageData(0, 0, cw, ch);
    const data = imgData.data;

    const hex = state.chromaKeyColor.replace('#', '');
    const keyR = parseInt(hex.substring(0, 2), 16);
    const keyG = parseInt(hex.substring(2, 4), 16);
    const keyB = parseInt(hex.substring(4, 6), 16);

    const tol = state.chromaTolerance * 2.2;
    const smooth = Math.max(1, state.chromaSmoothness);

    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Fast Euclidean distance without sqrt for speed
        const distSq = (r - keyR) ** 2 + (g - keyG) ** 2 + (b - keyB) ** 2;
        const tolSq = tol * tol;
        const edgeSq = (tol + smooth) * (tol + smooth);

        if (distSq < tolSq) {
            data[i + 3] = 0;
        } else if (distSq < edgeSq) {
            const dist = Math.sqrt(distSq);
            data[i + 3] = Math.round(((dist - tol) / smooth) * 255);
        }
    }
    chromaCtx.putImageData(imgData, 0, 0);
    // Scale up from small canvas to output canvas
    outCtx.drawImage(chromaCanvas, 0, 0, outWidth, outHeight);
}

// ==================== UNIVERSAL ASPECT-RATIO COVER PAINTER ====================
// Centers and crops any video/canvas/image source to fill target rectangle without distortion or black bars
function drawVideoCover(targetCtx, source, dx, dy, dw, dh) {
    if (!targetCtx || !source) return;
    try {
        const srcW = source.videoWidth || source.naturalWidth || source.width || 0;
        const srcH = source.videoHeight || source.naturalHeight || source.height || 0;
        if (srcW <= 0 || srcH <= 0) {
            targetCtx.drawImage(source, dx, dy, dw, dh);
            return;
        }
        const srcRatio = srcW / srcH;
        const dstRatio = dw / dh;
        if (Math.abs(srcRatio - dstRatio) < 0.04) {
            // Perfect match (16:9): Draw full frame directly, guaranteeing 0px shift and 0 black borders
            targetCtx.drawImage(source, 0, 0, srcW, srcH, dx, dy, dw, dh);
            return;
        }
        let sx = 0, sy = 0, sw = srcW, sh = srcH;
        if (srcRatio > dstRatio) {
            sw = Math.floor(srcH * dstRatio);
            sx = Math.floor((srcW - sw) / 2);
        } else {
            sh = Math.floor(srcW / dstRatio);
            sy = Math.floor((srcH - sh) / 2);
        }
        targetCtx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
    } catch (_) {
        try { targetCtx.drawImage(source, dx, dy, dw, dh); } catch (e) {}
    }
}

// ==================== ZERO-LAG GPU TRANSFORM & BYPASS SYSTEM ====================
// Digital Zoom, Flips, and Rotation are handled by the GPU compositor via CSS 3D Transforms
// on the raw hardware video element, ensuring 0ms latency even in 1080p mode!
function applyTransformToElements() {
    const scaleX = state.zoom * (state.flipH ? -1 : 1);
    const scaleY = state.zoom * (state.flipV ? -1 : 1);
    const rot = state.rotation;

    const isNeutral = (state.zoom === 1.0 && !state.flipH && !state.flipV && rot === 0);
    const transformStr = isNeutral
        ? 'none'
        : `scale(${scaleX}, ${scaleY}) rotate(${rot}deg) translateZ(0)`;

    if (DOM.webcamVideo && DOM.webcamVideo.style.transform !== transformStr) {
        DOM.webcamVideo.style.transform = transformStr;
        DOM.webcamVideo.style.transformOrigin = 'center center';
    }
}

// Returns true if any visual effect is active that requires canvas rendering.
function needsCanvasRendering() {
    if (state.isScreenSharing) return true;
    if (state.bgMode !== 'none') return true;
    if (state.cameraPipActive) return true;
    if (state.emojiMaskActive) return true;
    return false;
}

// Ultra-fast bokeh background blur at 1/4 resolution (<0.1ms vs 25ms at 1080p)
function updateFastBlurCanvas(liveFilter) {
    const bw = fastBlurCanvas.width;
    const bh = fastBlurCanvas.height;
    fastBlurCtx.clearRect(0, 0, bw, bh);
    const scaledBlur = Math.max(2, Math.round(state.blurAmount / 3));
    // Overbleed to ensure canvas blur samples real image pixels at the edges, avoiding dark/black border fade
    const bleed = scaledBlur * 3;
    fastBlurCtx.save();
    fastBlurCtx.filter = (liveFilter !== 'none') ? `blur(${scaledBlur}px) ${liveFilter}` : `blur(${scaledBlur}px)`;
    drawVideoCover(fastBlurCtx, getActiveVideoSource(), -bleed, -bleed, bw + bleed * 2, bh + bleed * 2);
    fastBlurCtx.restore();
}

// Returns the unified CSS filter string for live GPU canvas baking &Passthrough
function getLiveFilterString() {
    let filterParts = [];
    if (state.brightness !== 100) filterParts.push(`brightness(${state.brightness}%)`);
    if (state.contrast !== 100) filterParts.push(`contrast(${state.contrast}%)`);
    if (state.saturation !== 100) filterParts.push(`saturate(${state.saturation}%)`);
    if (state.temperature !== 0) filterParts.push(`hue-rotate(${state.temperature * 0.4}deg)`);
    if (state.beautyLevel > 0) {
        // High quality skin smoothing blur + gentle illumination
        const blurPx = Math.max(0.4, (state.beautyLevel * 0.035)).toFixed(1);
        const brightPct = (100 + state.beautyLevel * 0.05).toFixed(1);
        filterParts.push(`blur(${blurPx}px) brightness(${brightPct}%)`);
    }

    switch (state.activeLUT) {
        case 'teal-orange': filterParts.push('contrast(120%) saturate(130%) hue-rotate(-12deg)'); break;
        case 'noir': filterParts.push('grayscale(100%) contrast(140%) brightness(95%)'); break;
        case 'golden': filterParts.push('sepia(25%) saturate(140%) brightness(105%) hue-rotate(-8deg)'); break;
        case 'cyberpunk': filterParts.push('contrast(135%) saturate(165%) hue-rotate(280deg)'); break;
        case 'vintage': filterParts.push('sepia(45%) contrast(95%) brightness(110%) saturate(85%)'); break;
        case 'pastel': filterParts.push('contrast(92%) brightness(115%) saturate(110%)'); break;
        case 'clean': filterParts.push('contrast(108%) brightness(104%) saturate(106%)'); break;
    }

    return filterParts.length > 0 ? filterParts.join(' ') : 'none';
}

function checkHasActiveEffects() {
    const filterActive = (
        state.brightness !== 100 ||
        state.contrast !== 100 ||
        state.saturation !== 100 ||
        state.temperature !== 0 ||
        state.activeLUT !== 'none' ||
        state.beautyLevel > 0
    );
    const transformActive = (
        state.zoom !== 1 ||
        state.flipH ||
        state.flipV ||
        state.rotation !== 0
    );
    return (
        state.bgMode !== 'none' ||
        state.emojiMaskActive ||
        state.cameraPipActive ||
        state.isScreenSharing ||
        state.lowerThirdsActive ||
        state.watermarkActive ||
        state.vignette > 0 ||
        filterActive ||
        transformActive ||
        state.isVirtualCamRunning ||
        state.isRecording
    );
}

// Controls whether Virtual Camera sends Clean Full-Frame Camera or Screen Capture
function setVcamSource(source) {
    state.vcamSource = source;
    if (DOM.vcamSourceCameraBtn && DOM.vcamSourceScreenBtn) {
        if (source === 'camera') {
            DOM.vcamSourceCameraBtn.style.background = '#6366f1';
            DOM.vcamSourceCameraBtn.style.color = '#ffffff';
            DOM.vcamSourceCameraBtn.style.fontWeight = '600';
            DOM.vcamSourceScreenBtn.style.background = 'transparent';
            DOM.vcamSourceScreenBtn.style.color = '#94a3b8';
            DOM.vcamSourceScreenBtn.style.fontWeight = '500';

            // If screen sharing was active, stop it so the main stage returns to full-frame camera
            if (state.isScreenSharing) {
                toggleScreenShare();
            }
            showToast('📷 Filmora: Recibiendo SOLO tu imagen a pantalla completa con efectos', 'fa-video');
        } else {
            DOM.vcamSourceScreenBtn.style.background = '#6366f1';
            DOM.vcamSourceScreenBtn.style.color = '#ffffff';
            DOM.vcamSourceScreenBtn.style.fontWeight = '600';
            DOM.vcamSourceCameraBtn.style.background = 'transparent';
            DOM.vcamSourceCameraBtn.style.color = '#94a3b8';
            DOM.vcamSourceCameraBtn.style.fontWeight = '500';
            showToast('🖥️ Filmora: Recibiendo pantalla compartida con cámara en miniatura', 'fa-desktop');
        }
    }
}

// Applies CSS filter to target element
function applyLiveFilter(element) {
    if (!element) return;
    if (element === DOM.outputCanvas) {
        // Output canvas has filters baked into its pixels directly via ctx.filter
        if (element.style.filter !== '') {
            element.style.filter = '';
        }
        return;
    }
    const liveFilter = getLiveFilterString();
    element.style.filter = liveFilter !== 'none' ? liveFilter : '';
}

// Returns active visual source (direct canvas for IP/Phone camera or video element for USB webcam)
function getActiveVideoSource() {
    if (state.isIpCamera) {
        if (mjpegCanvas && mjpegCanvas.width > 0) return mjpegCanvas;
        if (DOM.webcamVideo && DOM.webcamVideo.readyState >= 2) return DOM.webcamVideo;
        return mjpegCanvas || DOM.webcamVideo;
    } else {
        if (DOM.webcamVideo && DOM.webcamVideo.readyState >= 2) return DOM.webcamVideo;
        if (mjpegCanvas && mjpegCanvas.width > 0) return mjpegCanvas;
        return DOM.webcamVideo || mjpegCanvas;
    }
}

// Cached display state to eliminate DOM thrashing and style recalculations
let currentDisplayMode = '';
function updateDisplayMode() {
    if (!DOM.webcamVideo || !DOM.outputCanvas) return;

    if (!state.isCameraRunning) {
        if (currentDisplayMode !== 'stopped') {
            currentDisplayMode = 'stopped';
            DOM.webcamVideo.style.opacity = '0';
            DOM.outputCanvas.style.opacity = '0';
        }
        return;
    }

    // Output canvas is ALWAYS the primary, unified master stage (GPU accelerated)
    currentDisplayMode = 'running';
    DOM.outputCanvas.style.display = 'block';
    DOM.outputCanvas.style.zIndex = '2';
    DOM.outputCanvas.style.opacity = '1';
    DOM.outputCanvas.style.filter = '';

    // Webcam video remains active in background at 60 FPS for GPU frame decoding
    DOM.webcamVideo.style.display = state.isIpCamera ? 'none' : 'block';
    DOM.webcamVideo.style.zIndex = '1';
    DOM.webcamVideo.style.opacity = '0';

    applyTransformToElements();
}

function setRenderMode(useCanvas) {
    updateDisplayMode();
}

// ==================== REAL CAMERA SENSOR FPS TRACKER ====================
function updateFpsUI(realFps) {
    if (!DOM.fpsDisplay) return;
    DOM.fpsDisplay.textContent = `${realFps} FPS`;
    if (DOM.fpsPill) {
        DOM.fpsPill.title = `Tasa de cuadros real del sensor: ${realFps} FPS | Render GPU: ${state.fps || 60} FPS`;
    }
    if (DOM.fpsDot) {
        DOM.fpsDot.classList.remove('fps-warn', 'fps-danger');
        if (realFps < 20) {
            DOM.fpsDot.classList.add('fps-danger');
        } else if (realFps < 28) {
            DOM.fpsDot.classList.add('fps-warn');
        }
    }
    if (state.isCameraRunning && state.targetWidth && state.targetHeight) {
        updateSystemStatus(`EN VIVO - ${state.targetWidth}×${state.targetHeight} @ ${realFps}fps`, true);
        updateHudResolutionTag(state.targetWidth, state.targetHeight, realFps);
    }
}

// Auto-recovery removed: camera resolution is chosen by the user, not auto-downgraded.

function startRealFpsTracker() {
    stopRealFpsTracker();
    consecutiveLowFpsCount = 0;
    state.cameraFrameCount = 0;
    state.lastCameraFrameTime = performance.now();
    state.cameraFps = 0;

    const videoEl = DOM.webcamVideo;
    if (!videoEl) return;

    if ('requestVideoFrameCallback' in videoEl) {
        const onFrame = (now, metadata) => {
            if (!state.isCameraRunning) return;
            state.cameraFrameCount++;
            const elapsed = now - state.lastCameraFrameTime;
            if (elapsed >= 900) {
                state.cameraFps = Math.round((state.cameraFrameCount * 1000) / elapsed);
                state.cameraFrameCount = 0;
                state.lastCameraFrameTime = now;
                updateFpsUI(state.cameraFps);

                // FPS warning only — no auto-downgrade
            }
            if (state.isCameraRunning) {
                state.rvfcHandle = videoEl.requestVideoFrameCallback(onFrame);
            }
        };
        state.rvfcHandle = videoEl.requestVideoFrameCallback(onFrame);
    } else {
        let lastDecoded = 0;
        let lastCheck = performance.now();
        state.fpsFallbackInterval = setInterval(() => {
            if (!state.isCameraRunning) {
                clearInterval(state.fpsFallbackInterval);
                return;
            }
            const quality = videoEl.getVideoPlaybackQuality ? videoEl.getVideoPlaybackQuality() : null;
            const now = performance.now();
            if (quality && quality.totalVideoFrames !== undefined) {
                const diff = quality.totalVideoFrames - lastDecoded;
                const elapsed = now - lastCheck;
                if (elapsed >= 900 && lastDecoded > 0) {
                    state.cameraFps = Math.round((diff * 1000) / elapsed);
                    updateFpsUI(state.cameraFps);

                    // FPS warning only — no auto-downgrade
                }
                lastDecoded = quality.totalVideoFrames;
                lastCheck = now;
            }
        }, 1000);
    }
}

function stopRealFpsTracker() {
    if (state.rvfcHandle && DOM.webcamVideo && 'cancelVideoFrameCallback' in DOM.webcamVideo) {
        DOM.webcamVideo.cancelVideoFrameCallback(state.rvfcHandle);
        state.rvfcHandle = null;
    }
    if (state.fpsFallbackInterval) {
        clearInterval(state.fpsFallbackInterval);
        state.fpsFallbackInterval = null;
    }
    state.cameraFps = 0;
    state.cameraFrameCount = 0;
    if (DOM.fpsDisplay) DOM.fpsDisplay.textContent = '-- FPS';
    if (DOM.fpsDot) DOM.fpsDot.classList.remove('fps-warn', 'fps-danger');
}

function updatePersonCutout(w, h, liveFilter, activeVideoSource) {
    if (!state.segmentationMask || !activeVideoSource) return;
    if (DOM.bgCanvas && (DOM.bgCanvas.width !== w || DOM.bgCanvas.height !== h)) {
        DOM.bgCanvas.width = w;
        DOM.bgCanvas.height = h;
    }
    const smW = smoothMaskCanvas.width;
    const smH = smoothMaskCanvas.height;
    smoothMaskCtx.clearRect(0, 0, smW, smH);
    smoothMaskCtx.filter = 'blur(2px)';
    smoothMaskCtx.drawImage(state.segmentationMask, 0, 0, smW, smH);
    smoothMaskCtx.filter = 'none';

    // Cutout person: GPU hardware bilinear upscaling provides silky smooth anti-aliased edges
    DOM.bgCtx.clearRect(0, 0, w, h);
    DOM.bgCtx.save();
    DOM.bgCtx.drawImage(smoothMaskCanvas, 0, 0, w, h);
    DOM.bgCtx.globalCompositeOperation = 'source-in';
    if (liveFilter !== 'none') DOM.bgCtx.filter = liveFilter;
    drawVideoCover(DOM.bgCtx, activeVideoSource, 0, 0, w, h);
    DOM.bgCtx.restore();
}

// ==================== MASTER RENDER LOOP (60 FPS, ZERO LAG) ====================
function renderMasterLoop() {
    if (!state.isCameraRunning) return;
    state.lastMasterRenderTime = performance.now();

    // Render loop FPS meter
    state.frameCount++;
    const perfNow = performance.now();
    const elapsed = perfNow - state.lastFrameTime;
    if (elapsed >= 1000) {
        state.fps = Math.round((state.frameCount * 1000) / elapsed);
        state.frameCount = 0;
        state.lastFrameTime = perfNow;
        // Fallback if real camera tracker hasn't provided reading yet
        if (state.cameraFps === 0 && DOM.fpsDisplay) {
            DOM.fpsDisplay.textContent = `${state.fps} FPS`;
        }
    }

    const canvas = DOM.outputCanvas;
    const ctx = DOM.outputCtx;
    const w = canvas.width;
    const h = canvas.height;

    const liveFilter = getLiveFilterString();
    const hasEffects = checkHasActiveEffects();

    // updateDisplayMode is called only on state changes, not every frame

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Apply digital transformations (Center-anchored)
    ctx.translate(w / 2, h / 2);
    ctx.scale(state.zoom, state.zoom);
    if (state.flipH) ctx.scale(-1, 1);
    if (state.flipV) ctx.scale(1, -1);
    if (state.rotation !== 0) ctx.rotate((state.rotation * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);

    const activeVideoSource = getActiveVideoSource();

    // 1. RENDER BASE / BACKGROUND LAYER
    if (state.isScreenSharing && DOM.screenShareVideo && DOM.screenShareVideo.readyState >= 2) {
        drawVideoCover(ctx, DOM.screenShareVideo, 0, 0, w, h);
    } else {
        switch (state.bgMode) {
            case 'none':
                if (!state.cameraPipActive) {
                    ctx.save();
                    if (liveFilter !== 'none') ctx.filter = liveFilter;
                    if (activeVideoSource) drawVideoCover(ctx, activeVideoSource, 0, 0, w, h);
                    ctx.restore();
                } else {
                    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
                    bgGrad.addColorStop(0, '#0f172a');
                    bgGrad.addColorStop(1, '#020617');
                    ctx.fillStyle = bgGrad;
                    ctx.fillRect(0, 0, w, h);
                }
                break;

            case 'blur': {
                updateFastBlurCanvas(liveFilter);
                const blurBleed = Math.max(24, Math.round((state.blurAmount || 12) * 2.5));
                ctx.drawImage(fastBlurCanvas, -blurBleed, -blurBleed, w + blurBleed * 2, h + blurBleed * 2);
                break;
            }

            case 'animated':
                drawProceduralBackground(ctx, w, h, state.animatedBgType);
                break;

            case 'presets':
                drawPresetBackground(ctx, w, h, state.activeBgPreset);
                break;

            case 'gradient': {
                const grad = ctx.createLinearGradient(0, 0, w, h);
                grad.addColorStop(0, state.gradientColors[0]);
                grad.addColorStop(1, state.gradientColors[1]);
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, w, h);
                break;
            }

            case 'color':
                ctx.fillStyle = state.solidBgColor;
                ctx.fillRect(0, 0, w, h);
                break;

            case 'custom':
                if (state.customBgImage) {
                    drawVideoCover(ctx, state.customBgImage, 0, 0, w, h);
                } else {
                    ctx.fillStyle = '#0f172a';
                    ctx.fillRect(0, 0, w, h);
                }
                break;

            case 'chroma': {
                const bgGrad = ctx.createLinearGradient(0, 0, w, h);
                bgGrad.addColorStop(0, '#1e293b');
                bgGrad.addColorStop(1, '#0f172a');
                ctx.fillStyle = bgGrad;
                ctx.fillRect(0, 0, w, h);
                break;
            }
        }
    }

    // 2. RENDER FOREGROUND PERSON (When NOT in camera miniature mode and effects are active)
    if (!state.cameraPipActive) {
        if (state.bgMode === 'chroma') {
            ctx.save();
            if (liveFilter !== 'none') ctx.filter = liveFilter;
            if (activeVideoSource) applyChromaKeyPassFast(activeVideoSource, ctx, w, h);
            ctx.restore();
        } else if (state.bgMode !== 'none') {
            if (state.segmentationMask) {
                updatePersonCutout(w, h, liveFilter, activeVideoSource);
                if (state.glowEnabled) {
                    ctx.save();
                    ctx.shadowColor = state.glowColor;
                    ctx.shadowBlur = state.glowWidth * 3.5;
                    ctx.drawImage(DOM.bgCanvas, 0, 0, w, h);
                    ctx.restore();
                }

                ctx.drawImage(DOM.bgCanvas, 0, 0, w, h);
            }
        }
    }

    // 3. EMOJI FACE MASK (Draw on full screen only if miniature mode is inactive)
    if (state.emojiMaskActive && !state.cameraPipActive) {
        renderFaceEmojiMask(ctx, w, h, 0, 0);
    }

    ctx.restore();

    // Render clean full-frame camera canvas if required by PiP miniature, "Solo Cámara", "Pistas Aparte" recording or Virtual Camera
    const isCameraRecordingOnly = Boolean(
        state.isRecording && state.pipRecMode === 'camera' && (state.isScreenSharing || state.cameraPipActive)
    );
    const isSeparateRecording = Boolean(
        state.isRecording && state.pipRecMode === 'separate' && state.isScreenSharing
    );
    const isCameraVcamOnly = Boolean(
        state.isVirtualCamRunning && state.vcamSource === 'camera' && state.isScreenSharing
    );
    const hasPipActive = Boolean(state.cameraPipActive || state.isFloatingPipVisible);
    const needsCleanCamera = Boolean(
        isCameraRecordingOnly ||
        isSeparateRecording ||
        isCameraVcamOnly ||
        (hasPipActive && (state.bgMode !== 'none' || state.glowEnabled || state.zoom !== 1 || state.flipH || state.flipV || state.rotation !== 0))
    );

    let cleanCameraBuffer = null;
    if (needsCleanCamera) {
        cleanCameraBuffer = renderCleanCameraForVcam(w, h, liveFilter, isCameraRecordingOnly || isSeparateRecording || isCameraVcamOnly);
    }

    const pipCameraSource = cleanCameraBuffer || activeVideoSource;

    // 4. CAMERA MINIATURE (PIP) OVERLAY — Siempre dibuja la miniatura limpia en el video grabado
    // (sin el badge REC ni los botones App/Pausar/Detener de la ventana flotante, que quedan ocultos de la captura)
    const shouldDrawCanvasPip = Boolean(state.cameraPipActive);
    if (shouldDrawCanvasPip) {
        renderCameraMiniature(ctx, pipCameraSource, w, h, liveFilter);
    }

    if (state.isFloatingPipVisible) {
        sendFloatingPipFrame(pipCameraSource, liveFilter);
    }

    // 4. COLOR GRADING SYNC
    applyLiveFilter(DOM.outputCanvas);

    // 5. VIGNETTE — only draw when value > 0 AND effects canvas is active
    if (hasEffects && state.vignette > 0) {
        const vGrad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.7);
        vGrad.addColorStop(0, 'transparent');
        vGrad.addColorStop(1, `rgba(0, 0, 0, ${(state.vignette / 100) * 0.85})`);
        ctx.fillStyle = vGrad;
        ctx.fillRect(0, 0, w, h);
    }

    // 6. LOWER THIRDS — only when active
    if (state.lowerThirdsActive) {
        renderLowerThirdsCanvas(ctx, w, h);
    }

    // 7. WATERMARK — only when active
    if (state.watermarkActive && state.watermarkImage) {
        ctx.save();
        ctx.globalAlpha = state.watermarkOpacity;
        const wmWidth = Math.min(180, w * 0.15);
        const wmHeight = (wmWidth * state.watermarkImage.naturalHeight) / state.watermarkImage.naturalWidth;
        ctx.drawImage(state.watermarkImage, w - wmWidth - 30, 30, wmWidth, wmHeight);
        ctx.restore();
    }

    // Update recording frame buffer(s) with exact aspect ratio
    if (state.isRecording) {
        updateRecordingCanvasFrame(isCameraRecordingOnly);
        if (isSeparateRecording && cameraTrackCanvas && cleanCameraBuffer) {
            drawSourceCenterCrop(cleanCameraBuffer, cameraTrackCanvas, cameraTrackCtx);
        }
    }

    // 8. DISPATCH FRAME TO VIRTUAL CAMERA (FOR FILMORA / ZOOM / MEET)
    if (state.isVirtualCamRunning && state.vcamWs && state.vcamWs.readyState === WebSocket.OPEN && !state.vcamSending) {
        // Drop frame if socket buffer has backpressure to prevent latency buildup
        if (state.vcamWs.bufferedAmount === 0) {
            const nowMs = performance.now();
            if (nowMs - state.vcamLastSent >= 16) {
                state.vcamLastSent = nowMs;
                state.vcamSending = true;

                let canvasToSend = (state.vcamSource === 'camera' && state.isScreenSharing && cleanCameraBuffer)
                    ? cleanCameraBuffer
                    : DOM.outputCanvas;

                // Downscale to 1280x720 if larger so Python never has to perform CPU software resizing
                if (canvasToSend.width !== 1280 || canvasToSend.height !== 720) {
                    if (!vcam720Canvas) {
                        vcam720Canvas = document.createElement('canvas');
                        vcam720Canvas.width = 1280;
                        vcam720Canvas.height = 720;
                        vcam720Ctx = vcam720Canvas.getContext('2d', { alpha: false });
                        vcam720Ctx.imageSmoothingEnabled = true;
                        vcam720Ctx.imageSmoothingQuality = 'medium';
                    }
                    const srcW = canvasToSend.width;
                    const srcH = canvasToSend.height;
                    const targetW = 1280;
                    const targetH = 720;
                    const srcAspect = srcW / srcH;
                    const targetAspect = targetW / targetH;
                    let drawW = targetW;
                    let drawH = targetH;
                    let drawX = 0;
                    let drawY = 0;
                    if (Math.abs(srcAspect - targetAspect) > 0.02) {
                        if (srcAspect > targetAspect) {
                            drawH = targetH;
                            drawW = Math.round(targetH * srcAspect);
                            drawX = Math.round((targetW - drawW) / 2);
                        } else {
                            drawW = targetW;
                            drawH = Math.round(targetW / srcAspect);
                            drawY = Math.round((targetH - drawH) / 2);
                        }
                    }
                    vcam720Ctx.clearRect(0, 0, targetW, targetH);
                    vcam720Ctx.drawImage(canvasToSend, drawX, drawY, drawW, drawH);
                    canvasToSend = vcam720Canvas;
                }

                // High-speed GPU JPEG encoding: 0.72 quality produces lightweight frames (<50KB)
                // that encode in ~3ms and transmit with near-zero latency into DirectShow
                canvasToSend.toBlob((blob) => {
                    state.vcamSending = false;
                    if (blob && state.vcamWs && state.vcamWs.readyState === WebSocket.OPEN && state.vcamWs.bufferedAmount === 0) {
                        state.vcamWs.send(blob);
                    }
                }, 'image/jpeg', 0.72);
            }
        }
    }

    function scheduleNextMasterRender() {
        if (!state.isCameraRunning) return;
        if (state.isMainWindowHidden || document.hidden) {
            state.animFrameId = setTimeout(renderMasterLoop, 16);
        } else {
            state.animFrameId = requestAnimationFrame(renderMasterLoop);
        }
    }

    // When no effects are active and V-Cam is idle, skip canvas draw entirely next frame
    if (!hasEffects && !state.lowerThirdsActive && !state.watermarkActive && state.vignette === 0 && !state.isVirtualCamRunning && !state.isRecording) {
        // Only re-schedule render loop — canvas is idle, video element shows camera directly
        scheduleNextMasterRender();
        return;
    }

    scheduleNextMasterRender();
}

// ==================== BACKGROUND OCCLUSION & MINIMIZE WATCHDOG ====================
// When EdmaCam Pro is minimized/hidden in Windows, DWM may pause monitor V-Sync ticks.
// This watchdog keeps both the master render loop and phone MJPEG stream ticking smoothly
// so MP4 screen recordings, Virtual Camera, and the floating PiP window never stall.
setInterval(() => {
    if (!state.isCameraRunning) return;
    const now = performance.now();

    // Prevent camera or screen stream freeze when minimized / occluded
    if (DOM.webcamVideo && DOM.webcamVideo.srcObject && DOM.webcamVideo.paused) {
        DOM.webcamVideo.play().catch(() => {});
    }
    if (state.isScreenSharing && DOM.screenShareVideo && DOM.screenShareVideo.srcObject && DOM.screenShareVideo.paused) {
        DOM.screenShareVideo.play().catch(() => {});
    }

    if (state.isIpCamera && activeStreamLoopFn && (now - (lastMjpegLoopTime || 0) >= 48)) {
        cancelAnimationFrame(mjpegAnimId);
        clearTimeout(mjpegAnimId);
        activeStreamLoopFn();
    }
    if (now - (state.lastMasterRenderTime || 0) >= 48) {
        cancelAnimationFrame(state.animFrameId);
        clearTimeout(state.animFrameId);
        renderMasterLoop();
    }
}, 32);

// Autonomous Visibility Transition Listener:
// When minimized to system tray or restored, immediately swap between display V-Sync and 60 FPS timers
function refreshRenderTimersForVisibility() {
    if (!state.isCameraRunning) return;
    cancelAnimationFrame(mjpegAnimId);
    clearTimeout(mjpegAnimId);
    cancelAnimationFrame(state.animFrameId);
    clearTimeout(state.animFrameId);

    if (state.isMainWindowHidden || document.hidden) {
        if (activeStreamLoopFn) mjpegAnimId = setTimeout(activeStreamLoopFn, 16);
        state.animFrameId = setTimeout(renderMasterLoop, 16);
    } else {
        if (activeStreamLoopFn) mjpegAnimId = requestAnimationFrame(activeStreamLoopFn);
        state.animFrameId = requestAnimationFrame(renderMasterLoop);
    }
}

document.addEventListener('visibilitychange', refreshRenderTimersForVisibility);

// Dedicated offscreen buffer to broadcast pure clean camera feed to Filmora / DirectShow
let cleanVcamCanvas = null;
let cleanVcamCtx = null;

function renderCleanCameraForVcam(w, h, liveFilter, includeStageOverlays = true) {
    if (!cleanVcamCanvas) {
        cleanVcamCanvas = document.createElement('canvas');
        cleanVcamCtx = cleanVcamCanvas.getContext('2d', { alpha: false });
    }
    if (cleanVcamCanvas.width !== w || cleanVcamCanvas.height !== h) {
        cleanVcamCanvas.width = w;
        cleanVcamCanvas.height = h;
    }

    cleanVcamCtx.save();
    cleanVcamCtx.clearRect(0, 0, w, h);

    // Apply digital transformations (Center-anchored)
    cleanVcamCtx.translate(w / 2, h / 2);
    cleanVcamCtx.scale(state.zoom, state.zoom);
    if (state.flipH) cleanVcamCtx.scale(-1, 1);
    if (state.flipV) cleanVcamCtx.scale(1, -1);
    if (state.rotation !== 0) cleanVcamCtx.rotate((state.rotation * Math.PI) / 180);
    cleanVcamCtx.translate(-w / 2, -h / 2);

    // Background Layer
    const activeVideoSource = getActiveVideoSource();
    switch (state.bgMode) {
        case 'none':
            cleanVcamCtx.save();
            if (liveFilter !== 'none') cleanVcamCtx.filter = liveFilter;
            if (activeVideoSource) drawVideoCover(cleanVcamCtx, activeVideoSource, 0, 0, w, h);
            cleanVcamCtx.restore();
            break;

        case 'blur': {
            updateFastBlurCanvas(liveFilter);
            const blurBleed = Math.max(24, Math.round((state.blurAmount || 12) * 2.5));
            cleanVcamCtx.drawImage(fastBlurCanvas, -blurBleed, -blurBleed, w + blurBleed * 2, h + blurBleed * 2);
            break;
        }

        case 'animated':
            drawProceduralBackground(cleanVcamCtx, w, h, state.animatedBgType);
            break;

        case 'presets':
            drawPresetBackground(cleanVcamCtx, w, h, state.activeBgPreset);
            break;

        case 'gradient': {
            const grad = cleanVcamCtx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, state.gradientColors[0]);
            grad.addColorStop(1, state.gradientColors[1]);
            cleanVcamCtx.fillStyle = grad;
            cleanVcamCtx.fillRect(0, 0, w, h);
            break;
        }

        case 'color':
            cleanVcamCtx.fillStyle = state.solidBgColor;
            cleanVcamCtx.fillRect(0, 0, w, h);
            break;

        case 'custom':
            if (state.customBgImage) {
                drawVideoCover(cleanVcamCtx, state.customBgImage, 0, 0, w, h);
            } else {
                cleanVcamCtx.fillStyle = '#0f172a';
                cleanVcamCtx.fillRect(0, 0, w, h);
            }
            break;

        case 'chroma': {
            const bgGrad = cleanVcamCtx.createLinearGradient(0, 0, w, h);
            bgGrad.addColorStop(0, '#1e293b');
            bgGrad.addColorStop(1, '#0f172a');
            cleanVcamCtx.fillStyle = bgGrad;
            cleanVcamCtx.fillRect(0, 0, w, h);
            break;
        }
    }

    // Foreground Person Cutout with Filters
    if (state.bgMode !== 'none') {
        if (state.bgMode === 'chroma') {
            cleanVcamCtx.save();
            if (liveFilter !== 'none') cleanVcamCtx.filter = liveFilter;
            if (activeVideoSource) applyChromaKeyPassFast(activeVideoSource, cleanVcamCtx, w, h);
            cleanVcamCtx.restore();
        } else if (state.segmentationMask) {
            updatePersonCutout(w, h, liveFilter, activeVideoSource);
            if (state.glowEnabled) {
                cleanVcamCtx.save();
                cleanVcamCtx.shadowColor = state.glowColor;
                cleanVcamCtx.shadowBlur = state.glowWidth * 3.5;
                cleanVcamCtx.drawImage(DOM.bgCanvas, 0, 0, w, h);
                cleanVcamCtx.restore();
            }
            cleanVcamCtx.drawImage(DOM.bgCanvas, 0, 0, w, h);
        } else {
            cleanVcamCtx.save();
            if (liveFilter !== 'none') cleanVcamCtx.filter = liveFilter;
            if (activeVideoSource) drawVideoCover(cleanVcamCtx, activeVideoSource, 0, 0, w, h);
            cleanVcamCtx.restore();
        }
    }

    // Emoji face mask
    if (state.emojiMaskActive) {
        renderFaceEmojiMask(cleanVcamCtx, w, h);
    }

    // Stage overlays (only when broadcasting or recording full camera, not for miniature)
    if (includeStageOverlays) {
        if (state.vignette > 0) {
            const vGrad = cleanVcamCtx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.7);
            vGrad.addColorStop(0, 'transparent');
            vGrad.addColorStop(1, `rgba(0, 0, 0, ${(state.vignette / 100) * 0.85})`);
            cleanVcamCtx.fillStyle = vGrad;
            cleanVcamCtx.fillRect(0, 0, w, h);
        }

        if (state.lowerThirdsActive) {
            renderLowerThirdsCanvas(cleanVcamCtx, w, h);
        }

        if (state.watermarkActive && state.watermarkImage) {
            cleanVcamCtx.save();
            cleanVcamCtx.globalAlpha = state.watermarkOpacity;
            const wmWidth = Math.min(180, w * 0.15);
            const wmHeight = (wmWidth * state.watermarkImage.naturalHeight) / state.watermarkImage.naturalWidth;
            cleanVcamCtx.drawImage(state.watermarkImage, w - wmWidth - 30, 30, wmWidth, wmHeight);
            cleanVcamCtx.restore();
        }
    }

    cleanVcamCtx.restore();
    return cleanVcamCanvas;
}

// ==================== CAMERA MINIATURE (PIP) ====================
let pipFeedCanvas = null;
let pipFeedCtx = null;
let lastPipFrameSent = 0;
let isEncodingPipFrame = false;

function getCameraMiniatureRect(w, h) {
    const pipScale = state.pipSize / 100;
    const pipWidth = Math.round(w * pipScale);
    let pipHeight = Math.round((pipWidth * 9) / 16);
    const margin = 35;

    if (state.pipShape === 'square' || state.pipShape === 'circle') {
        pipHeight = pipWidth;
    } else if (state.pipShape === 'vertical') {
        pipHeight = Math.round((pipWidth * 16) / 9);
    }

    let posX = Math.round(w - pipWidth - margin);
    let posY = Math.round(h - pipHeight - margin);

    if (state.pipPosition === 'custom' && state.pipCustomPos) {
        const pad = 16;
        const usableW = Math.max(0, w - pipWidth - pad * 2);
        const usableH = Math.max(0, h - pipHeight - pad * 2);
        posX = Math.round(pad + Math.max(0, Math.min(1, state.pipCustomPos.normX)) * usableW);
        posY = Math.round(pad + Math.max(0, Math.min(1, state.pipCustomPos.normY)) * usableH);
    } else {
        switch (state.pipPosition) {
            case 'top-left':
                posX = margin; posY = margin;
                break;
            case 'top-right':
                posX = Math.round(w - pipWidth - margin); posY = margin;
                break;
            case 'bottom-left':
                posX = margin; posY = Math.round(h - pipHeight - margin);
                break;
            case 'bottom-right':
                posX = Math.round(w - pipWidth - margin); posY = Math.round(h - pipHeight - margin);
                break;
            case 'center':
                posX = Math.round((w - pipWidth) / 2); posY = Math.round((h - pipHeight) / 2);
                break;
        }
    }

    return { posX, posY, pipWidth, pipHeight };
}

function drawMiniatureVideo(targetCtx, sourceVideo, x, y, dw, dh, liveFilter) {
    if (!targetCtx || !sourceVideo) return;
    targetCtx.save();

    // Si sourceVideo ya es el buffer con efectos de fondo, recorte y transformaciones aplicadas
    if (sourceVideo === cleanVcamCanvas) {
        drawVideoCover(targetCtx, sourceVideo, x, y, dw, dh);
        targetCtx.restore();
        return;
    }

    if (liveFilter && liveFilter !== 'none') {
        targetCtx.filter = liveFilter;
    }
    if (state.flipH || state.flipV) {
        targetCtx.translate(x + dw / 2, y + dh / 2);
        targetCtx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
        drawVideoCover(targetCtx, sourceVideo, -dw / 2, -dh / 2, dw, dh);
        if (state.emojiMaskActive) {
            renderFaceEmojiMask(targetCtx, dw, dh, -dw / 2, -dh / 2);
        }
    } else {
        drawVideoCover(targetCtx, sourceVideo, x, y, dw, dh);
        if (state.emojiMaskActive) {
            renderFaceEmojiMask(targetCtx, dw, dh, x, y);
        }
    }
    targetCtx.restore();
}

function syncFloatingPipState() {
    if (!window.electronAPI?.updatePipState) return;
    window.electronAPI.updatePipState({
        active: Boolean(state.isCameraRunning && state.cameraPipActive && (state.isScreenSharing || state.isRecording)),
        isRecording: Boolean(state.isRecording),
        isRecordingPaused: Boolean(state.isRecordingPaused),
        isScreenSharing: Boolean(state.isScreenSharing),
        pipSize: state.pipSize,
        pipShape: state.pipShape,
        pipPosition: state.pipPosition,
        pipBorderColor: state.pipBorderColor,
        pipBorderMode: state.pipBorderMode,
        pipBorderWidth: state.pipBorderWidth,
        pipRainbowBorder: state.pipBorderMode === 'argb',
        normX: state.pipCustomPos ? state.pipCustomPos.normX : null,
        normY: state.pipCustomPos ? state.pipCustomPos.normY : null
    });
}

function sendFloatingPipFrame(activeVideoSource, liveFilter) {
    if (!state.isFloatingPipVisible || !window.electronAPI?.sendPipFrame || !activeVideoSource) return;
    const now = performance.now();
    if (isEncodingPipFrame || (now - lastPipFrameSent < 32)) return;

    const baseSize = Math.min(820, Math.max(360, Math.round(1280 * (state.pipSize / 100))));
    let pw = baseSize;
    let ph = Math.round((baseSize * 9) / 16);
    if (state.pipShape === 'square' || state.pipShape === 'circle') {
        pw = baseSize;
        ph = baseSize;
    } else if (state.pipShape === 'vertical') {
        pw = Math.round((baseSize * 9) / 16);
        ph = baseSize;
    }

    if (!pipFeedCanvas) {
        pipFeedCanvas = document.createElement('canvas');
        pipFeedCtx = pipFeedCanvas.getContext('2d', { alpha: false });
    }
    if (pipFeedCanvas.width !== pw || pipFeedCanvas.height !== ph) {
        pipFeedCanvas.width = pw;
        pipFeedCanvas.height = ph;
    }

    pipFeedCtx.clearRect(0, 0, pw, ph);
    drawMiniatureVideo(pipFeedCtx, activeVideoSource, 0, 0, pw, ph, liveFilter);

    isEncodingPipFrame = true;
    lastPipFrameSent = now;
    pipFeedCanvas.toBlob(async (blob) => {
        try {
            if (blob && state.isFloatingPipVisible && window.electronAPI?.sendPipFrame) {
                const buf = await blob.arrayBuffer();
                window.electronAPI.sendPipFrame(new Uint8Array(buf));
            }
        } catch (_) {
        } finally {
            isEncodingPipFrame = false;
        }
    }, 'image/webp', 0.78);
}

function applyCanvasConicBorder(ctx, cx, cy, phase, stops, fallbackColor) {
    if (typeof ctx.createConicGradient === 'function') {
        const grad = ctx.createConicGradient(phase, cx, cy);
        for (const [offset, color] of stops) {
            grad.addColorStop(offset, color);
        }
        ctx.strokeStyle = grad;
    } else {
        ctx.strokeStyle = fallbackColor;
    }
}

function renderCameraMiniature(ctx, sourceVideo, w, h, liveFilter) {
    if (!sourceVideo) return;
    const { posX, posY, pipWidth, pipHeight } = getCameraMiniatureRect(w, h);
    const rx = Math.round(posX);
    const ry = Math.round(posY);
    const rw = Math.round(pipWidth);
    const rh = Math.round(pipHeight);

    ctx.save();

    const mode = state.pipBorderMode || 'solid';
    const bw = Math.max(2, Math.min(10, Number(state.pipBorderWidth) || 4));
    const color = state.pipBorderColor || '#6366f1';
    const cx = rx + rw / 2;
    const cy = ry + rh / 2;

    // 1. Recortar y dibujar el video primero para que llene completamente hasta los bordes
    ctx.save();
    ctx.beginPath();
    if (state.pipShape === 'circle') {
        const radius = rw / 2;
        ctx.arc(rx + radius, ry + radius, radius, 0, Math.PI * 2);
        ctx.clip();
        drawMiniatureVideo(ctx, sourceVideo, rx, ry, rw, rw, liveFilter);
    } else {
        const radius = state.pipShape === 'rounded' ? 24 : 12;
        ctx.roundRect(rx, ry, rw, rh, radius);
        ctx.clip();
        drawMiniatureVideo(ctx, sourceVideo, rx, ry, rw, rh, liveFilter);
    }
    ctx.restore();

    // 2. Trazar el borde por encima del video recortado para máxima nitidez y sin líneas negras
    if (mode !== 'none') {
        ctx.save();
        if (mode === 'argb') {
            const phase = (performance.now() * 0.0022) % (Math.PI * 2);
            const hueDeg = Math.round((phase * 180) / Math.PI) % 360;
            ctx.shadowColor = `hsl(${hueDeg}, 100%, 60%)`;
            ctx.shadowBlur = 18 + bw;
            ctx.lineWidth = bw * 1.5;
            applyCanvasConicBorder(ctx, cx, cy, phase, [
                [0.00, '#ff0055'],
                [0.17, '#ff7a00'],
                [0.33, '#ffe600'],
                [0.50, '#00ff88'],
                [0.67, '#00d9ff'],
                [0.83, '#7c3aed'],
                [1.00, '#ff0055']
            ], `hsl(${hueDeg}, 100%, 60%)`);
        } else if (mode === 'cyber') {
            const phase = (performance.now() * 0.0028) % (Math.PI * 2);
            const mix = 0.5 + 0.5 * Math.sin(phase);
            ctx.shadowColor = mix > 0.5 ? '#00f5ff' : '#ff00aa';
            ctx.shadowBlur = 18 + bw;
            ctx.lineWidth = bw * 1.5;
            applyCanvasConicBorder(ctx, cx, cy, phase, [
                [0.00, '#00f5ff'],
                [0.33, '#6366f1'],
                [0.66, '#ff00aa'],
                [1.00, '#00f5ff']
            ], '#00f5ff');
        } else if (mode === 'pulse') {
            const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.005);
            ctx.shadowColor = color;
            ctx.shadowBlur = 10 + pulse * 22;
            ctx.strokeStyle = color;
            ctx.lineWidth = bw + pulse * 3;
        } else {
            ctx.shadowColor = color;
            ctx.shadowBlur = 16 + bw;
            ctx.strokeStyle = color;
            ctx.lineWidth = bw;
        }

        ctx.beginPath();
        if (state.pipShape === 'circle') {
            const radius = rw / 2;
            ctx.arc(rx + radius, ry + radius, radius, 0, Math.PI * 2);
        } else {
            const radius = state.pipShape === 'rounded' ? 24 : 12;
            ctx.roundRect(rx, ry, rw, rh, radius);
        }
        ctx.stroke();
        ctx.restore();
    }

    ctx.restore();
}

// ==================== EMOJI & IMAGE FACE MASK RENDERING ====================
const maskImageCache = new Map();
function getMaskImage(src) {
    if (!src) return null;
    let entry = maskImageCache.get(src);
    if (!entry) {
        const img = new Image();
        entry = { img, loaded: false };
        img.onload = () => { entry.loaded = true; };
        img.src = src;
        maskImageCache.set(src, entry);
    }
    return entry.loaded ? entry.img : null;
}

function renderFaceEmojiMask(ctx, w, h, originX = 0, originY = 0) {
    let targetNormX = 0.5;
    let targetNormY = 0.38;
    let targetNormSize = 0.38 * state.emojiScale;
    let targetAngle = 0;

    const isRecent = state.detectedFace && (performance.now() - state.detectedFace.lastSeen < 650);

    // Use detected face if tracking is active
    if (state.emojiAutoTrack && isRecent) {
        targetNormX = (typeof state.detectedFace.normX === 'number')
            ? state.detectedFace.normX
            : (state.detectedFace.x / (DOM.outputCanvas?.width || 1280));
        targetNormY = (typeof state.detectedFace.normY === 'number')
            ? state.detectedFace.normY
            : (state.detectedFace.y / (DOM.outputCanvas?.height || 720));
        const faceDim = Math.max(state.detectedFace.normW ?? 0.25, state.detectedFace.normH ?? 0.25);
        targetNormSize = faceDim * 1.55 * state.emojiScale;
        targetAngle = state.detectedFace.angle || 0;
    }

    // Sanitize to prevent NaN corruption
    if (!Number.isFinite(targetNormX)) targetNormX = 0.5;
    if (!Number.isFinite(targetNormY)) targetNormY = 0.38;
    if (!Number.isFinite(targetNormSize) || targetNormSize <= 0) targetNormSize = 0.38 * state.emojiScale;
    if (!Number.isFinite(targetAngle)) targetAngle = 0;

    // High responsiveness lerp for instant, jitter-free facial synchronization in normalized space
    if (!state.faceCurrent || !Number.isFinite(state.faceCurrent.normX)) {
        state.faceCurrent = {
            normX: targetNormX,
            normY: targetNormY,
            normSize: targetNormSize,
            angle: targetAngle
        };
    } else {
        const lerpFactor = isRecent ? 0.65 : 0.25; // Quick tracking when face seen, smooth return if lost
        state.faceCurrent.normX += (targetNormX - state.faceCurrent.normX) * lerpFactor;
        state.faceCurrent.normY += (targetNormY - state.faceCurrent.normY) * lerpFactor;
        state.faceCurrent.normSize += (targetNormSize - state.faceCurrent.normSize) * lerpFactor;
        state.faceCurrent.angle += (targetAngle - state.faceCurrent.angle) * lerpFactor;
    }

    const lipAmt = (state.emojiLipSync && state.lipSyncLevel > 0.03) ? state.lipSyncLevel : 0;
    const drawX = originX + state.faceCurrent.normX * w;
    const scaledOffsetY = (state.emojiOffsetY / 720) * h;
    const drawSize = state.faceCurrent.normSize * Math.min(w, h);
    const lipBounceY = lipAmt * drawSize * 0.05;
    const drawY = originY + state.faceCurrent.normY * h + scaledOffsetY + lipBounceY;

    ctx.save();
    ctx.translate(drawX, drawY);

    // Compensate head tilt angle for flipped canvas contexts
    let finalAngle = state.faceCurrent.angle || 0;
    if (state.flipH) finalAngle = -finalAngle;
    if (state.flipV) finalAngle = -finalAngle;
    if (lipAmt > 0.05) {
        finalAngle += Math.sin(performance.now() * 0.025) * lipAmt * 0.05;
    }

    if (finalAngle !== 0) {
        ctx.rotate(finalAngle);
    }

    const widthScale = Math.max(0.4, Math.min(2.2, Number(state.emojiWidthScale) || 1.0));
    const lipScaleX = 1 - lipAmt * 0.06;
    const lipScaleY = 1 + lipAmt * 0.26;
    ctx.scale(widthScale * lipScaleX, lipScaleY);

    // Subtle drop shadow under mask
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = Math.max(4, Math.round(drawSize * 0.08));
    ctx.shadowOffsetY = Math.max(1, Math.round(drawSize * 0.025));

    if (state.emojiMaskType === 'image' && state.selectedMaskImageSrc) {
        const maskImg = getMaskImage(state.selectedMaskImageSrc);
        if (maskImg) {
            const natW = maskImg.naturalWidth || maskImg.width || 100;
            const natH = maskImg.naturalHeight || maskImg.height || 100;
            const aspect = natW / Math.max(1, natH);
            const imgW = aspect >= 1 ? drawSize : drawSize * aspect;
            const imgH = aspect >= 1 ? drawSize / aspect : drawSize;
            ctx.drawImage(maskImg, -imgW / 2, -imgH / 2, imgW, imgH);
        }
    } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(drawSize)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        ctx.fillText(state.selectedEmoji, 0, 0);

        // Live animated mouth overlay synced to voice amplitude
        if (lipAmt > 0.04) {
            const mouthY = drawSize * 0.20;
            const mouthW = drawSize * (0.20 + lipAmt * 0.14);
            const mouthH = drawSize * (0.04 + lipAmt * 0.22);

            ctx.save();
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;

            ctx.beginPath();
            ctx.ellipse(0, mouthY, mouthW / 2, mouthH / 2, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#2b090e';
            ctx.fill();
            ctx.lineWidth = Math.max(1.5, drawSize * 0.015);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.stroke();

            ctx.clip();
            // Upper teeth highlight when mouth opens
            if (lipAmt > 0.16) {
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(-mouthW * 0.34, mouthY - mouthH * 0.5, mouthW * 0.68, mouthH * 0.24);
            }
            // Tongue at bottom of mouth
            ctx.beginPath();
            ctx.ellipse(0, mouthY + mouthH * 0.36, mouthW * 0.34, mouthH * 0.32, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();
            ctx.restore();
        }
    }

    ctx.restore();
}

// NOTE: Color grading & filters are now handled by applyLiveFilter() which is called
// from renderMasterLoop directly and also in bypass-mode on the <video> element.
// This stub keeps backward compatibility if called elsewhere.
function applyColorGradingAndFilters(ctx, w, h) {
    // No-op: logic moved to applyLiveFilter() for both bypass and canvas modes
}

// Lower Thirds stamped on Canvas
function renderLowerThirdsCanvas(ctx, w, h) {
    const name = DOM.ltNameInput?.value || 'Creador de Contenido';
    const role = DOM.ltRoleInput?.value || 'Streaming con EdmaCam Pro';
    const social = DOM.ltSocialInput?.value || '@edmacampro';

    const marginX = w * 0.05;
    const marginY = h * 0.86;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 18;

    // Header badge (Name)
    ctx.font = '800 24px "Outfit", sans-serif';
    const nameWidth = ctx.measureText(name).width + 36;
    const grad = ctx.createLinearGradient(marginX, marginY, marginX + nameWidth, marginY);
    grad.addColorStop(0, '#6366f1');
    grad.addColorStop(1, '#4338ca');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(marginX, marginY - 38, nameWidth, 42, [8, 12, 0, 0]);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, marginX + 18, marginY - 9);

    // Sub badge (Role & Social Handle)
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    const cleanSocial = social.startsWith('@') ? social : `@${social}`;
    const subText = `${role}  •  ${cleanSocial}`;
    const subWidth = Math.max(nameWidth, ctx.measureText(subText).width + 36);
    ctx.fillStyle = 'rgba(14, 19, 32, 0.94)';
    ctx.beginPath();
    ctx.roundRect(marginX, marginY + 4, subWidth, 36, [0, 8, 8, 8]);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(subText, marginX + 18, marginY + 29);
    ctx.restore();
}

// ==================== ASPECT RATIO & RECORDING CANVAS ====================
let recordingCanvas = null;
let recordingCtx = null;
let cameraTrackCanvas = null;
let cameraTrackCtx = null;

function drawSourceCenterCrop(srcSource, dstCanvas, dstCtx) {
    if (!srcSource || !dstCanvas || !dstCtx) return;
    const sw = srcSource.videoWidth || srcSource.width || 0;
    const sh = srcSource.videoHeight || srcSource.height || 0;
    const rw = dstCanvas.width;
    const rh = dstCanvas.height;
    if (!sw || !sh || !rw || !rh) return;

    const srcRatio = sw / sh;
    const targetRatio = rw / rh;
    let sx = 0, sy = 0, swCrop = sw, shCrop = sh;

    if (srcRatio > targetRatio) {
        swCrop = Math.round(sh * targetRatio);
        sx = Math.round((sw - swCrop) / 2);
    } else if (srcRatio < targetRatio) {
        shCrop = Math.round(sw / targetRatio);
        sy = Math.round((sh - shCrop) / 2);
    }

    dstCtx.drawImage(srcSource, sx, sy, swCrop, shCrop, 0, 0, rw, rh);
}

function cycleAspectRatio() {
    if (state.isRecording) {
        showToast('Formato bloqueado durante la grabación', 'fa-lock');
        return;
    }
    // Formatos más usados: 16:9 Horizontal, 9:16 Reels/TikTok, 9:18 Celular Full
    const ratios = ['16:9', '9:16', '9:18'];
    const currentIndex = ratios.indexOf(state.currentRatio);
    const nextRatio = ratios[(currentIndex + 1) % ratios.length];
    setAspectRatio(nextRatio);
}

function setAspectRatio(ratio) {
    state.currentRatio = ratio;
    DOM.canvasContainer.className = `canvas-container ratio-${ratio.replace(':', '-')}`;
    let label = '16:9 HORIZONTAL (YouTube)';
    if (ratio === '9:16') label = '9:16 VERTICAL (Reels / Shorts)';
    else if (ratio === '9:18') label = '9:18 VERTICAL (Celular 18:9)';
    else if (ratio === '1:1') label = '1:1 CUADRADO (Instagram)';
    else if (ratio === '4:3') label = '4:3 CLÁSICO';

    if (DOM.aspectRatioDisplay) DOM.aspectRatioDisplay.textContent = label;
    if (DOM.ratioBtnLabel) DOM.ratioBtnLabel.textContent = ratio;
    showToast(`Formato de video: ${ratio}`);
}

function updateRecordingCanvasFrame(isCameraOnly) {
    if (!recordingCanvas || !recordingCtx) return;
    const isCamOnly = (typeof isCameraOnly === 'boolean') ? isCameraOnly : Boolean(
        state.pipRecMode === 'camera' && (state.isScreenSharing || state.cameraPipActive)
    );
    const isSeparateScreen = Boolean(
        state.pipRecMode === 'separate' && state.isScreenSharing && DOM.screenShareVideo && DOM.screenShareVideo.readyState >= 2
    );
    const liveFilter = getLiveFilterString();
    let srcCanvas;
    if (isSeparateScreen) {
        srcCanvas = DOM.screenShareVideo;
    } else if (isCamOnly) {
        srcCanvas = renderCleanCameraForVcam(DOM.outputCanvas.width || 1280, DOM.outputCanvas.height || 720, liveFilter);
    } else {
        srcCanvas = DOM.outputCanvas;
    }

    drawSourceCenterCrop(srcCanvas, recordingCanvas, recordingCtx);
}

// ==================== RECORDING & CAPTURES ====================
async function toggleMasterRecording() {
    if (state.isRecording) {
        stopRecording();
    } else {
        startRecording();
    }
}

async function startRecording() {
    if (!state.isCameraRunning) await startCamera();

    try {
        const isCameraOnly = Boolean(
            state.pipRecMode === 'camera' && (state.isScreenSharing || state.cameraPipActive)
        );
        const isSeparateTracks = Boolean(
            state.pipRecMode === 'separate' && state.isScreenSharing
        );

        // 1. Preparar audio y micrófono ANTES de iniciar el flujo de video para evitar latencia inicial
        if (!state.micStream) {
            await setupMicrophone();
        }
        if (state.audioCtx && state.audioCtx.state === 'suspended') {
            await state.audioCtx.resume();
        }

        // Determinar resolución exacta según el formato seleccionado
        const { width: recW, height: recH } = getRecordingDimensions();

        if (!recordingCanvas) {
            recordingCanvas = document.createElement('canvas');
            recordingCtx = recordingCanvas.getContext('2d', { alpha: false });
        }
        recordingCanvas.width = recW;
        recordingCanvas.height = recH;
        recordingCtx.imageSmoothingEnabled = true;
        recordingCtx.imageSmoothingQuality = 'high';

        if (isSeparateTracks) {
            if (!cameraTrackCanvas) {
                cameraTrackCanvas = document.createElement('canvas');
                cameraTrackCtx = cameraTrackCanvas.getContext('2d', { alpha: false });
            }
            cameraTrackCanvas.width = recW;
            cameraTrackCanvas.height = recH;
            cameraTrackCtx.imageSmoothingEnabled = true;
            cameraTrackCtx.imageSmoothingQuality = 'high';
        }

        // 2. Activar bandera de grabación antes de capturar stream para que renderMasterLoop actualice el buffer
        state.isRecording = true;
        updateRecordingCanvasFrame(isCameraOnly);
        if (isSeparateTracks) {
            const camBuf = renderCleanCameraForVcam(DOM.outputCanvas.width || 1280, DOM.outputCanvas.height || 720, getLiveFilterString());
            drawSourceCenterCrop(camBuf, cameraTrackCanvas, cameraTrackCtx);
        }

        // Pre-calentar cuadros de video en el flujo para sincronización A/V exacta desde t=0
        const streamToRecord = recordingCanvas.captureStream(60);
        const cameraStreamToRecord = isSeparateTracks ? cameraTrackCanvas.captureStream(60) : null;

        if (state.recAudioDestination) {
            const audioTracks = state.recAudioDestination.stream.getAudioTracks();
            if (audioTracks.length > 0) {
                streamToRecord.addTrack(audioTracks[0]);
                if (cameraStreamToRecord) {
                    cameraStreamToRecord.addTrack(audioTracks[0]);
                }
                console.log('🎙️ Pista de audio agregada a grabación:', audioTracks[0].label || 'M13 + Soundboard');
            } else {
                console.warn('⚠️ No se encontraron pistas de audio en recAudioDestination');
            }
        }

        const mimeTypes = [
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/mp4;codecs=avc1',
            'video/mp4',
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm'
        ];
        let selectedMime = '';
        for (const mime of mimeTypes) {
            if (MediaRecorder.isTypeSupported(mime)) {
                selectedMime = mime;
                break;
            }
        }

        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const recStamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

        const videoBitrate = getRecordingBitrate(recW, recH);
        state.mediaRecorder = new MediaRecorder(streamToRecord, {
            mimeType: selectedMime,
            videoBitsPerSecond: videoBitrate
        });

        state.recordedChunks = [];
        state.mediaRecorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) state.recordedChunks.push(e.data);
        };

        state.mediaRecorder.onstop = async () => {
            const blob = new Blob(state.recordedChunks, { type: selectedMime || 'video/mp4' });
            const url = URL.createObjectURL(blob);
            const item = addMediaItem(url, 'video', blob);

            const customName = isSeparateTracks ? `EdmaCamPro_${recStamp}_Pantalla.mp4` : undefined;
            const savedPath = await saveMediaBlob(blob, 'video', customName);
            if (savedPath && item) {
                item.savedPath = savedPath;
                renderGallery();
            }
        };

        state.cameraMediaRecorder = null;
        state.cameraRecordedChunks = [];
        if (isSeparateTracks && cameraStreamToRecord) {
            state.cameraMediaRecorder = new MediaRecorder(cameraStreamToRecord, {
                mimeType: selectedMime,
                videoBitsPerSecond: videoBitrate
            });
            state.cameraMediaRecorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) state.cameraRecordedChunks.push(e.data);
            };
            state.cameraMediaRecorder.onstop = async () => {
                const blob = new Blob(state.cameraRecordedChunks, { type: selectedMime || 'video/mp4' });
                const url = URL.createObjectURL(blob);
                const item = addMediaItem(url, 'video', blob);
                const savedPath = await saveMediaBlob(blob, 'video', `EdmaCamPro_${recStamp}_Camara.mp4`);
                if (savedPath && item) {
                    item.savedPath = savedPath;
                    renderGallery();
                }
            };
        }

        // Esperar 2 cuadros de animación para que los timestamps de video y audio arranquen alineados
        await new Promise(resolve => {
            requestAnimationFrame(() => {
                updateRecordingCanvasFrame(isCameraOnly);
                requestAnimationFrame(() => {
                    updateRecordingCanvasFrame(isCameraOnly);
                    resolve();
                });
            });
        });

        state.mediaRecorder.start(1000);
        if (state.cameraMediaRecorder) {
            state.cameraMediaRecorder.start(1000);
        }
        state.isRecordingPaused = false;
        state.recordingAccumulatedTime = 0;
        state.recordingSegmentStartTime = Date.now();
        state.recordingStartTime = state.recordingSegmentStartTime;
        syncFloatingPipState();
        updatePauseUI(false);

        DOM.recordingPill.style.display = 'inline-flex';
        const hudRecTag = document.getElementById('hudRecTag');
        if (hudRecTag) hudRecTag.style.display = 'inline-flex';
        DOM.masterRecBtn.classList.add('recording');
        DOM.recBtnLabel.textContent = 'DETENER';
        updateSystemStatus(
            isSeparateTracks
                ? 'GRABANDO PISTAS APARTE (MP4)'
                : (isCameraOnly ? 'GRABANDO SOLO CÁMARA (MP4)' : 'GRABANDO EN DIRECTO (MP4)'),
            true
        );
        setTimeout(() => playStudioAudio('recordStart'), 60);
        showToast(
            isSeparateTracks
                ? '🔴 Grabando 2 pistas MP4 aparte (Pantalla + Cámara)'
                : (isCameraOnly
                    ? '🔴 Grabando MP4: Solo Cámara a pantalla completa'
                    : (state.cameraPipActive
                        ? '🔴 Grabando MP4: Escritorio + Miniatura flotante'
                        : '🔴 Grabando en MP4 (60 FPS)')),
            'fa-record-vinyl'
        );

        updateRecordingTimerDisplay();
        state.recordingTimerInterval = setInterval(() => {
            updateRecordingTimerDisplay();
        }, 500);
    } catch (err) {
        state.isRecording = false;
        console.error('Record error:', err);
        showToast('Error al grabar: ' + err.message, 'fa-triangle-exclamation');
    }
}

function updateRecordingTimerDisplay() {
    if (!state.isRecording || !DOM.recordingTimer) return;
    let totalMs = state.recordingAccumulatedTime || 0;
    if (!state.isRecordingPaused && state.recordingSegmentStartTime) {
        totalMs += (Date.now() - state.recordingSegmentStartTime);
    }
    const elapsed = Math.floor(totalMs / 1000);
    const hours = String(Math.floor(elapsed / 3600)).padStart(2, '0');
    const minutes = String(Math.floor((elapsed % 3600) / 60)).padStart(2, '0');
    const seconds = String(elapsed % 60).padStart(2, '0');
    DOM.recordingTimer.textContent = `${hours}:${minutes}:${seconds}`;
}

function updatePauseUI(isPaused) {
    if (!state.isRecording) {
        if (DOM.masterPauseRecBtn) DOM.masterPauseRecBtn.style.display = 'none';
        DOM.recordingPill?.classList.remove('is-paused');
        const hudRecTag = document.getElementById('hudRecTag');
        if (hudRecTag) {
            hudRecTag.classList.remove('is-paused');
            hudRecTag.innerHTML = '<i class="fas fa-circle"></i> REC';
        }
        return;
    }

    if (DOM.masterPauseRecBtn) {
        DOM.masterPauseRecBtn.style.display = 'inline-flex';
        DOM.masterPauseRecBtn.classList.toggle('is-paused', isPaused);
        if (DOM.masterPauseLabel) {
            DOM.masterPauseLabel.textContent = isPaused ? 'Reanudar' : 'Pausar';
        }
        if (DOM.masterPauseIcon) {
            DOM.masterPauseIcon.className = isPaused ? 'fas fa-play' : 'fas fa-pause';
        }
    }

    DOM.recordingPill?.classList.toggle('is-paused', isPaused);
    const hudRecTag = document.getElementById('hudRecTag');
    if (hudRecTag) {
        hudRecTag.classList.toggle('is-paused', isPaused);
        hudRecTag.innerHTML = isPaused
            ? '<i class="fas fa-pause"></i> PAUSA'
            : '<i class="fas fa-circle"></i> REC';
    }
}

function pauseRecording() {
    if (!state.isRecording || state.isRecordingPaused) return;
    if (state.mediaRecorder && state.mediaRecorder.state === 'recording') {
        try {
            state.mediaRecorder.pause();
        } catch (err) {
            console.error('Error al pausar MediaRecorder:', err);
        }
    }
    if (state.cameraMediaRecorder && state.cameraMediaRecorder.state === 'recording') {
        try { state.cameraMediaRecorder.pause(); } catch (_) {}
    }
    if (state.recordingSegmentStartTime) {
        state.recordingAccumulatedTime += (Date.now() - state.recordingSegmentStartTime);
        state.recordingSegmentStartTime = null;
    }
    state.isRecordingPaused = true;
    updateRecordingTimerDisplay();
    syncFloatingPipState();
    updatePauseUI(true);
    showToast('⏸️ Grabación pausada', 'fa-pause');
}

function resumeRecording() {
    if (!state.isRecording || !state.isRecordingPaused) return;
    if (state.mediaRecorder && state.mediaRecorder.state === 'paused') {
        try {
            state.mediaRecorder.resume();
        } catch (err) {
            console.error('Error al reanudar MediaRecorder:', err);
        }
    }
    if (state.cameraMediaRecorder && state.cameraMediaRecorder.state === 'paused') {
        try { state.cameraMediaRecorder.resume(); } catch (_) {}
    }
    state.recordingSegmentStartTime = Date.now();
    state.isRecordingPaused = false;
    updateRecordingTimerDisplay();
    syncFloatingPipState();
    updatePauseUI(false);
    showToast('▶️ Grabación reanudada', 'fa-play');
}

function togglePauseRecording() {
    if (!state.isRecording) return;
    if (state.isRecordingPaused) {
        resumeRecording();
    } else {
        pauseRecording();
    }
}

function stopRecording() {
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
        state.mediaRecorder.stop();
        if (state.cameraMediaRecorder && state.cameraMediaRecorder.state !== 'inactive') {
            try { state.cameraMediaRecorder.stop(); } catch (_) {}
        }
        clearInterval(state.recordingTimerInterval);
        state.recordingTimerInterval = null;

        state.isRecording = false;
        state.isRecordingPaused = false;
        state.recordingAccumulatedTime = 0;
        state.recordingSegmentStartTime = null;

        syncFloatingPipState();
        updatePauseUI(false);
        DOM.recordingPill.style.display = 'none';
        const hudRecTag = document.getElementById('hudRecTag');
        if (hudRecTag) hudRecTag.style.display = 'none';
        DOM.masterRecBtn.classList.remove('recording');
        DOM.recBtnLabel.textContent = 'GRABAR MP4';
        DOM.recordingTimer.textContent = '00:00:00';
        updateSystemStatus('EN VIVO - EDMACAM PRO', true);
        playStudioAudio('recordStop');
    }
}

function takeSnapshot() {
    if (!state.isCameraRunning) {
        showToast('Inicia la cámara primero');
        return;
    }

    DOM.shutterFlash.classList.add('flashing');
    setTimeout(() => DOM.shutterFlash.classList.remove('flashing'), 120);

    playStudioAudio('snapshot');

    const isCameraOnly = Boolean(
        state.pipRecMode === 'camera' && (state.isScreenSharing || state.cameraPipActive)
    );
    let targetCanvas = DOM.outputCanvas;
    if (isCameraOnly) {
        const w = DOM.outputCanvas.width || 1280;
        const h = DOM.outputCanvas.height || 720;
        targetCanvas = renderCleanCameraForVcam(w, h, getLiveFilterString());
    } else {
        // Ensure outputCanvas has the current frame even when in direct passthrough mode
        const hasEffects = checkHasActiveEffects();
        const activeVideoSrc = getActiveVideoSource();
        if (!hasEffects && activeVideoSrc) {
            DOM.outputCtx.save();
            DOM.outputCtx.drawImage(activeVideoSrc, 0, 0, DOM.outputCanvas.width, DOM.outputCanvas.height);
            DOM.outputCtx.restore();
        }
    }

    // Encuadrar snapshot en el formato seleccionado (16:9, 9:16, 9:18)
    if (!recordingCanvas) {
        recordingCanvas = document.createElement('canvas');
        recordingCtx = recordingCanvas.getContext('2d', { alpha: false });
    }
    const { width: snapW, height: snapH } = getRecordingDimensions();
    recordingCanvas.width = snapW;
    recordingCanvas.height = snapH;
    recordingCtx.imageSmoothingEnabled = true;
    recordingCtx.imageSmoothingQuality = 'high';
    updateRecordingCanvasFrame(isCameraOnly);
    targetCanvas = recordingCanvas;

    targetCanvas.toBlob(async (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const item = addMediaItem(url, 'image', blob);

        // Save photo to chosen folder
        const savedPath = await saveMediaBlob(blob, 'image');
        if (savedPath && item) {
            item.savedPath = savedPath;
            renderGallery();
        }
    }, 'image/png');
}

// ==================== STORAGE & SAVE FOLDER SYSTEM ====================
async function initStorageSystem() {
    if (window.electronAPI) {
        if (!state.customStorageFolder) {
            try {
                const defaultPath = await window.electronAPI.getDefaultStoragePath();
                if (defaultPath) {
                    state.customStorageFolder = defaultPath;
                    localStorage.setItem('studio_custom_storage_folder', defaultPath);
                }
            } catch (err) {
                console.warn('Could not get default storage path:', err);
            }
        }
    }

    updateStorageUI();

    DOM.selectStorageDirBtn?.addEventListener('click', chooseStorageFolder);
    DOM.openStorageDirBtn?.addEventListener('click', openStorageFolder);
    DOM.galleryOpenFolderBtn?.addEventListener('click', openStorageFolder);

    DOM.alwaysPromptSaveToggle?.addEventListener('change', (e) => {
        state.alwaysPromptSave = e.target.checked;
        localStorage.setItem('studio_always_prompt_save', state.alwaysPromptSave ? 'true' : 'false');
        showToast(state.alwaysPromptSave ? 'Se preguntará la carpeta en cada captura' : 'Se guardará en la carpeta seleccionada');
    });
}

function updateStorageUI() {
    const displayPath = state.customStorageFolder || 'Carpeta por defecto de Windows';
    if (DOM.storagePathInput) {
        DOM.storagePathInput.value = displayPath;
        DOM.storagePathInput.title = displayPath;
    }
    if (DOM.alwaysPromptSaveToggle) {
        DOM.alwaysPromptSaveToggle.checked = state.alwaysPromptSave;
    }
    if (DOM.galleryFolderBtnText) {
        const parts = displayPath.split(/[\\/]/).filter(Boolean);
        const folderName = parts.length > 0 ? parts[parts.length - 1] : 'Carpeta';
        DOM.galleryFolderBtnText.textContent = `Carpeta: ${folderName}`;
    }
}

async function chooseStorageFolder() {
    if (window.electronAPI) {
        try {
            const selected = await window.electronAPI.selectDirectory();
            if (selected) {
                state.customStorageFolder = selected;
                localStorage.setItem('studio_custom_storage_folder', selected);
                updateStorageUI();
                showToast(`📁 Carpeta configurada: ${selected}`);
            }
        } catch (err) {
            console.error('Error choosing directory:', err);
            showToast('Error al seleccionar carpeta: ' + err.message, 'fa-triangle-exclamation');
        }
    } else {
        if ('showDirectoryPicker' in window) {
            try {
                const dirHandle = await window.showDirectoryPicker();
                state.customStorageFolder = dirHandle.name;
                localStorage.setItem('studio_custom_storage_folder', dirHandle.name);
                updateStorageUI();
                showToast(`📁 Carpeta configurada: ${dirHandle.name}`);
            } catch (err) {
                if (err.name !== 'AbortError') console.error(err);
            }
        } else {
            showToast('Función nativa disponible en la app de Windows', 'fa-info-circle');
        }
    }
}

async function openStorageFolder() {
    if (window.electronAPI) {
        if (!state.customStorageFolder) {
            await chooseStorageFolder();
            return;
        }
        try {
            const opened = await window.electronAPI.openFolder(state.customStorageFolder);
            if (!opened) {
                showToast('No se pudo abrir la carpeta seleccionada', 'fa-triangle-exclamation');
            }
        } catch (err) {
            console.error('Error opening folder:', err);
        }
    } else {
        showToast('Apertura de carpetas disponible en la app de Windows');
    }
}

async function saveMediaBlob(blob, type, customName) {
    const isVideo = type === 'video';
    const ext = isVideo ? 'mp4' : 'png';
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const timeStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const defaultFilename = customName || `EdmaCamPro_${timeStr}.${ext}`;

    if (window.electronAPI) {
        try {
            const arrayBuffer = await blob.arrayBuffer();
            const uint8 = new Uint8Array(arrayBuffer);

            if (state.alwaysPromptSave) {
                const chosenPath = await window.electronAPI.showSaveDialog({
                    defaultFilename,
                    type
                });
                if (!chosenPath) {
                    showToast('Guardado cancelado');
                    return null;
                }
                const result = await window.electronAPI.saveMediaFile({
                    targetPath: chosenPath,
                    buffer: uint8
                });
                if (result.success) {
                    showToast(`✅ Guardado en: ${result.filePath}`);
                    return result.filePath;
                } else {
                    showToast('Error al guardar: ' + result.error, 'fa-triangle-exclamation');
                    return null;
                }
            } else {
                const result = await window.electronAPI.saveMediaFile({
                    filename: defaultFilename,
                    buffer: uint8,
                    customFolder: state.customStorageFolder
                });
                if (result.success) {
                    showToast(`✅ Guardado en ${state.customStorageFolder}`);
                    return result.filePath;
                } else {
                    showToast('Error al guardar: ' + result.error, 'fa-triangle-exclamation');
                    return null;
                }
            }
        } catch (err) {
            console.error('Save media error:', err);
            showToast('Error al guardar archivo: ' + err.message, 'fa-triangle-exclamation');
            return null;
        }
    } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = defaultFilename;
        a.click();
        showToast('Descargado al navegador');
        return defaultFilename;
    }
}

// ==================== MEDIA GALLERY DRAWER ====================
function addMediaItem(url, type, blob) {
    const timestamp = new Date().toLocaleTimeString();
    const item = { url, type, blob, timestamp, id: Date.now(), savedPath: null };
    state.mediaItems.unshift(item);
    renderGallery();
    return item;
}

function renderGallery() {
    if (!DOM.galleryGrid) return;
    DOM.galleryGrid.innerHTML = '';

    if (state.mediaItems.length === 0) {
        DOM.galleryGrid.appendChild(DOM.galleryEmptyState);
        return;
    }

    state.mediaItems.forEach(item => {
        const card = document.createElement('div');
        card.className = 'gallery-item';

        if (item.type === 'video') {
            const vid = document.createElement('video');
            vid.className = 'gallery-item-media';
            vid.src = item.url;
            vid.controls = true;
            card.appendChild(vid);
        } else {
            const img = document.createElement('img');
            img.className = 'gallery-item-media';
            img.src = item.url;
            card.appendChild(img);
        }

        const footer = document.createElement('div');
        footer.className = 'gallery-item-footer';
        footer.innerHTML = `
            <span class="gallery-item-type">${item.type === 'video' ? '🎬 VIDEO' : '📸 FOTO'} (${item.timestamp})</span>
            <div class="gallery-item-actions">
                ${item.savedPath ? '<button class="gallery-btn show-folder" title="Ver en Carpeta de Windows"><i class="fas fa-folder-open"></i></button>' : ''}
                <button class="gallery-btn download" title="Guardar / Exportar como..."><i class="fas fa-download"></i></button>
                <button class="gallery-btn delete" title="Eliminar"><i class="fas fa-trash"></i></button>
            </div>
        `;

        if (item.savedPath) {
            footer.querySelector('.show-folder')?.addEventListener('click', () => {
                if (window.electronAPI) {
                    window.electronAPI.showItemInFolder(item.savedPath);
                }
            });
        }

        footer.querySelector('.download').onclick = () => downloadMedia(item);
        footer.querySelector('.delete').onclick = () => {
            state.mediaItems = state.mediaItems.filter(i => i.id !== item.id);
            renderGallery();
            showToast('Elemento eliminado de la galería');
        };

        card.appendChild(footer);
        DOM.galleryGrid.appendChild(card);
    });
}

async function downloadMedia(item) {
    if (window.electronAPI) {
        const ext = item.type === 'video' ? 'webm' : 'png';
        const defaultFilename = `EdmaCamPro_${Date.now()}.${ext}`;
        const chosenPath = await window.electronAPI.showSaveDialog({
            defaultFilename,
            type: item.type
        });
        if (chosenPath) {
            const arrayBuffer = await item.blob.arrayBuffer();
            const result = await window.electronAPI.saveMediaFile({
                targetPath: chosenPath,
                buffer: new Uint8Array(arrayBuffer)
            });
            if (result.success) {
                showToast(`✅ Exportado en: ${chosenPath}`);
            }
        }
    } else {
        const a = document.createElement('a');
        a.href = item.url;
        const ext = item.type === 'video' ? 'webm' : 'png';
        a.download = `EdmaCamPro_${Date.now()}.${ext}`;
        a.click();
    }
}

function clearGallery() {
    if (confirm('¿Deseas eliminar todas las grabaciones y capturas de la galería?')) {
        state.mediaItems = [];
        renderGallery();
        showToast('Galería vaciada');
    }
}

// ==================== TELEPROMPTER ====================
let prompterScrollPos = 0;
let lastPrompterTime = 0;

function initTeleprompter() {
    updatePrompterText();

    DOM.prompterToggle?.addEventListener('change', (e) => {
        state.prompterActive = e.target.checked;
        DOM.prompterWindow?.classList.toggle('active', state.prompterActive);
    });

    DOM.prompterTextArea?.addEventListener('input', updatePrompterText);

    DOM.prompterPlayBtn?.addEventListener('click', () => {
        state.prompterPlaying = !state.prompterPlaying;
        DOM.prompterPlayBtn.innerHTML = state.prompterPlaying ? '<i class="fas fa-pause"></i> Pausa' : '<i class="fas fa-play"></i> Play';
        DOM.prompterStatusBadge.textContent = state.prompterPlaying ? 'LEYENDO...' : 'PAUSADO';
        if (state.prompterPlaying) {
            startPrompterScroll();
        } else {
            cancelAnimationFrame(state.prompterAnimId);
        }
    });

    DOM.prompterRestartBtn?.addEventListener('click', () => {
        prompterScrollPos = 0;
        if (DOM.prompterScroller) DOM.prompterScroller.scrollTop = 0;
        if (state.prompterPlaying) {
            lastPrompterTime = performance.now();
        }
    });

    DOM.prompterScroller?.addEventListener('wheel', () => {
        prompterScrollPos = DOM.prompterScroller.scrollTop;
    }, { passive: true });

    DOM.prompterScroller?.addEventListener('touchmove', () => {
        prompterScrollPos = DOM.prompterScroller.scrollTop;
    }, { passive: true });

    DOM.prompterMirrorBtn?.addEventListener('click', () => {
        state.prompterMirrored = !state.prompterMirrored;
        DOM.prompterWindow?.classList.toggle('mirrored', state.prompterMirrored);
        showToast(state.prompterMirrored ? 'Modo espejo activado' : 'Modo espejo desactivado');
    });

    DOM.prompterSpeedSlider?.addEventListener('input', (e) => {
        state.prompterSpeed = parseInt(e.target.value);
        if (DOM.prompterSpeedBadge) DOM.prompterSpeedBadge.textContent = `${state.prompterSpeed}x`;
    });

    DOM.prompterFontSlider?.addEventListener('input', (e) => {
        state.prompterFontSize = parseInt(e.target.value);
        if (DOM.prompterFontBadge) DOM.prompterFontBadge.textContent = `${state.prompterFontSize}px`;
        if (DOM.prompterTextDisplay) DOM.prompterTextDisplay.style.fontSize = `${state.prompterFontSize}px`;
    });

    initPrompterDragAndResize();
}

function initPrompterDragAndResize() {
    const prompter = DOM.prompterWindow;
    const resizer = document.getElementById('prompterResizer');
    const header = document.getElementById('prompterHeader');
    if (!prompter) return;

    // 1. Resizing with cursor
    if (resizer) {
        let isResizing = false;
        let startX, startY, startWidth, startHeight;

        resizer.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            isResizing = true;
            resizer.classList.add('resizing');
            startX = e.clientX;
            startY = e.clientY;
            startWidth = prompter.offsetWidth;
            startHeight = prompter.offsetHeight;

            // Normalize positioning from translate(-50%) to direct left/top px if centered
            const parent = prompter.parentElement;
            if (parent) {
                const rect = prompter.getBoundingClientRect();
                const parentRect = parent.getBoundingClientRect();
                if (!prompter.dataset.positioned) {
                    prompter.dataset.positioned = 'true';
                    prompter.style.transform = 'none';
                    prompter.style.left = `${rect.left - parentRect.left}px`;
                    prompter.style.top = `${rect.top - parentRect.top}px`;
                }
            }

            const onMouseMove = (ev) => {
                if (!isResizing) return;
                const parent = prompter.parentElement;
                const maxW = parent ? parent.clientWidth * 0.96 : 1400;
                const maxH = parent ? parent.clientHeight * 0.88 : 800;

                const newWidth = Math.max(280, Math.min(maxW, startWidth + (ev.clientX - startX)));
                const newHeight = Math.max(120, Math.min(maxH, startHeight + (ev.clientY - startY)));

                prompter.style.width = `${newWidth}px`;
                prompter.style.height = `${newHeight}px`;
                prompter.style.maxWidth = 'none';
            };

            const onMouseUp = () => {
                if (isResizing) {
                    isResizing = false;
                    resizer.classList.remove('resizing');
                    window.removeEventListener('mousemove', onMouseMove);
                    window.removeEventListener('mouseup', onMouseUp);
                }
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        });
    }

    // 2. Drag & Drop positioning via Header
    if (header) {
        let isDragging = false;
        let dragStartX, dragStartY, initialLeft, initialTop;

        header.addEventListener('mousedown', (e) => {
            if (e.target.closest('button') || e.target.closest('.switch') || e.target.closest('input')) return;
            e.preventDefault();
            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;

            const parent = prompter.parentElement;
            const rect = prompter.getBoundingClientRect();
            const parentRect = parent.getBoundingClientRect();

            initialLeft = rect.left - parentRect.left;
            initialTop = rect.top - parentRect.top;

            prompter.dataset.positioned = 'true';
            prompter.style.transform = 'none';
            prompter.style.left = `${initialLeft}px`;
            prompter.style.top = `${initialTop}px`;

            const onMouseMove = (ev) => {
                if (!isDragging) return;
                const deltaX = ev.clientX - dragStartX;
                const deltaY = ev.clientY - dragStartY;

                const maxLeft = parent.clientWidth - prompter.offsetWidth - 10;
                const maxTop = parent.clientHeight - prompter.offsetHeight - 10;

                const clampLeft = Math.max(10, Math.min(maxLeft, initialLeft + deltaX));
                const clampTop = Math.max(10, Math.min(maxTop, initialTop + deltaY));

                prompter.style.left = `${clampLeft}px`;
                prompter.style.top = `${clampTop}px`;
            };

            const onMouseUp = () => {
                if (isDragging) {
                    isDragging = false;
                    window.removeEventListener('mousemove', onMouseMove);
                    window.removeEventListener('mouseup', onMouseUp);
                }
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        });
    }
}

function updatePrompterText() {
    if (DOM.prompterTextDisplay && DOM.prompterTextArea) {
        DOM.prompterTextDisplay.innerText = DOM.prompterTextArea.value;
    }
}

function startPrompterScroll() {
    if (!DOM.prompterScroller) return;
    prompterScrollPos = DOM.prompterScroller.scrollTop;
    lastPrompterTime = performance.now();

    function scrollStep(now) {
        if (!state.prompterPlaying || !DOM.prompterScroller) return;

        const dt = Math.min(0.1, (now - lastPrompterTime) / 1000); // delta in seconds
        lastPrompterTime = now;

        // Perfectly calibrated reading speeds (pixels per second):
        // 1x = 26 px/s (slow, calm reading)
        // 2x = 44 px/s (natural presentation reading)
        // 3x = 62 px/s
        // 4x = 80 px/s ... up to 10x
        const speedPxPerSec = 8 + (state.prompterSpeed * 18);
        prompterScrollPos += speedPxPerSec * dt;

        DOM.prompterScroller.scrollTop = Math.round(prompterScrollPos);

        const atBottom = (DOM.prompterScroller.scrollTop + DOM.prompterScroller.clientHeight) >= (DOM.prompterScroller.scrollHeight - 2);
        if (atBottom) {
            state.prompterPlaying = false;
            if (DOM.prompterPlayBtn) DOM.prompterPlayBtn.innerHTML = '<i class="fas fa-play"></i> Play';
            if (DOM.prompterStatusBadge) DOM.prompterStatusBadge.textContent = 'FINALIZADO';
            return;
        }

        state.prompterAnimId = requestAnimationFrame(scrollStep);
    }

    cancelAnimationFrame(state.prompterAnimId);
    state.prompterAnimId = requestAnimationFrame(scrollStep);
}

// ==================== SCENE PRESETS ====================
function applyScenePreset(sceneName) {
    switch (sceneName) {
        case 'streamer':
            state.bgMode = 'animated';
            state.animatedBgType = 'cyberpunk';
            DOM.bgModeSelect.value = 'animated';
            DOM.blurControls.style.display = 'none';
            DOM.animatedBgControls.style.display = 'block';
            state.glowEnabled = true;
            DOM.glowToggle.checked = true;
            DOM.glowOptions.style.display = 'flex';
            state.glowColor = '#06b6d4';
            setAspectRatio('16:9');
            showToast('Escena: Streamer Pro');
            break;

        case 'meeting':
            state.bgMode = 'blur';
            state.blurAmount = 14;
            DOM.bgModeSelect.value = 'blur';
            DOM.blurControls.style.display = 'block';
            DOM.animatedBgControls.style.display = 'none';
            state.glowEnabled = false;
            DOM.glowToggle.checked = false;
            DOM.glowOptions.style.display = 'none';
            setAspectRatio('16:9');
            showToast('Escena: Reunión Formal');
            break;

        case 'tiktok':
            state.bgMode = 'none';
            DOM.bgModeSelect.value = 'none';
            setAspectRatio('9:16');
            showToast('Escena: Reels / TikTok 9:16');
            break;

        case 'podcast':
            state.bgMode = 'animated';
            state.animatedBgType = 'bokeh';
            DOM.bgModeSelect.value = 'animated';
            setAspectRatio('16:9');
            showToast('Escena: Podcast Studio');
            break;
    }
    updateDisplayMode();
}

// ==================== VIRTUAL CAMERA OUTPUT (FOR FILMORA / ZOOM / MEET) ====================
async function installVirtualCameraDriver() {
    if (!window.electronAPI || !window.electronAPI.installVirtualCamDriver) {
        showToast('Disponible en la aplicación de escritorio instalable', 'fa-shield-halved');
        return;
    }
    showToast('Iniciando instalación del Driver de Cámara Virtual... Confirma el permiso de Administrador de Windows', 'fa-shield-halved');
    try {
        const res = await window.electronAPI.installVirtualCamDriver();
        if (res.success) {
            showToast('✅ Driver de Cámara Virtual instalado con éxito. Ya puedes transmitir a Filmora', 'fa-circle-check');
        } else {
            showToast('Instalación cancelada o error: ' + (res.error || 'UAC'), 'fa-triangle-exclamation');
        }
    } catch (e) {
        showToast('Error al ejecutar instalador de cámara virtual', 'fa-triangle-exclamation');
    }
}

let vcamReconnectTimeout = null;

async function startVirtualCamera() {
    // 1. Ensure Electron bridge process is running in main process
    if (window.electronAPI && window.electronAPI.startVirtualCamBridge) {
        try {
            await window.electronAPI.startVirtualCamBridge();
        } catch (_) { }
    }

    if (state.vcamWs && (state.vcamWs.readyState === WebSocket.OPEN || state.vcamWs.readyState === WebSocket.CONNECTING)) {
        return;
    }

    function attemptConnect() {
        if (state.vcamWs && state.vcamWs.readyState === WebSocket.OPEN) return;

        try {
            const ws = new WebSocket('ws://127.0.0.1:9876');
            ws.binaryType = 'blob';

            ws.onopen = () => {
                state.vcamWs = ws;
                state.isVirtualCamRunning = true;
                updateVirtualCamUI(true);
                console.log('🎥 [VirtualCam] Transmisión DirectShow conectada en segundo plano para Filmora');
            };

            ws.onerror = () => {
                state.isVirtualCamRunning = false;
                updateVirtualCamUI(false);
            };

            ws.onclose = () => {
                state.isVirtualCamRunning = false;
                state.vcamWs = null;
                updateVirtualCamUI(false);
                if (!vcamReconnectTimeout) {
                    vcamReconnectTimeout = setTimeout(() => {
                        vcamReconnectTimeout = null;
                        attemptConnect();
                    }, 2500);
                }
            };
        } catch (_) {
            state.isVirtualCamRunning = false;
            updateVirtualCamUI(false);
            if (!vcamReconnectTimeout) {
                vcamReconnectTimeout = setTimeout(() => {
                    vcamReconnectTimeout = null;
                    attemptConnect();
                }, 2500);
            }
        }
    }

    attemptConnect();
}

function updateVirtualCamUI(isRunning) {
    if (DOM.vcamTopBadge) {
        DOM.vcamTopBadge.style.background = isRunning ? 'rgba(34, 197, 94, 0.15)' : 'rgba(234, 179, 8, 0.15)';
        DOM.vcamTopBadge.style.borderColor = isRunning ? 'rgba(34, 197, 94, 0.4)' : 'rgba(234, 179, 8, 0.4)';
        DOM.vcamTopBadge.style.color = isRunning ? '#22c55e' : '#eab308';
    }
    if (DOM.vcamTopDot) {
        DOM.vcamTopDot.className = isRunning ? 'fas fa-circle-check' : 'fas fa-circle-notch fa-spin';
        DOM.vcamTopDot.style.color = isRunning ? '#22c55e' : '#eab308';
    }
    if (DOM.vcamTopText) {
        DOM.vcamTopText.textContent = isRunning ? 'Filmora: Listo' : 'Filmora: Conectando...';
    }
}

// ==================== EVENT LISTENERS SETUP ====================
function setupEventListeners() {
    // Navigation Tabs
    DOM.dockTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.dataset.tab;
            DOM.dockTabBtns.forEach(b => b.classList.remove('active'));
            DOM.panelSections.forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            const targetSection = document.getElementById(`tab-${targetTab}`);
            if (targetSection) targetSection.classList.add('active');
        });
    });

    // Scene Presets
    document.querySelectorAll('[data-scene]').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('[data-scene]').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            applyScenePreset(chip.dataset.scene);
        });
    });

    // Background Mode Selector
    DOM.bgModeSelect?.addEventListener('change', (e) => {
        state.bgMode = e.target.value;
        DOM.blurControls.style.display = state.bgMode === 'blur' ? 'block' : 'none';
        DOM.animatedBgControls.style.display = state.bgMode === 'animated' ? 'block' : 'none';
        DOM.presetBgControls.style.display = state.bgMode === 'presets' ? 'block' : 'none';
        DOM.chromaControls.style.display = state.bgMode === 'chroma' ? 'block' : 'none';
        DOM.gradientControls.style.display = state.bgMode === 'gradient' ? 'flex' : 'none';
        DOM.solidColorControls.style.display = state.bgMode === 'color' ? 'flex' : 'none';
        DOM.customBgUpload.style.display = state.bgMode === 'custom' ? 'block' : 'none';
        updateDisplayMode(); // switch canvas/video layers when effects change
    });


    // Blur slider
    DOM.blurSlider?.addEventListener('input', (e) => {
        state.blurAmount = parseInt(e.target.value);
        DOM.blurValBadge.textContent = `${state.blurAmount}px`;
    });

    // Animated backgrounds selector
    document.querySelectorAll('[data-animated]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('[data-animated]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.animatedBgType = btn.dataset.animated;
        });
    });

    // Photo backgrounds presets
    document.querySelectorAll('[data-bgpreset]').forEach(card => {
        card.addEventListener('click', () => {
            document.querySelectorAll('[data-bgpreset]').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            state.activeBgPreset = card.dataset.bgpreset;
        });
    });

    // Chroma Key
    DOM.chromaKeyColor?.addEventListener('input', (e) => state.chromaKeyColor = e.target.value);
    DOM.chromaTolerance?.addEventListener('input', (e) => {
        state.chromaTolerance = parseInt(e.target.value);
        DOM.chromaTolBadge.textContent = state.chromaTolerance;
    });
    DOM.chromaSmoothness?.addEventListener('input', (e) => {
        state.chromaSmoothness = parseInt(e.target.value);
        DOM.chromaSmoothBadge.textContent = state.chromaSmoothness;
    });

    // Gradients & Solid
    DOM.gradColor1?.addEventListener('input', (e) => state.gradientColors[0] = e.target.value);
    DOM.gradColor2?.addEventListener('input', (e) => state.gradientColors[1] = e.target.value);
    DOM.solidBgColor?.addEventListener('input', (e) => state.solidBgColor = e.target.value);

    // Custom background file upload
    DOM.customBgInput?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (evt) => {
                const img = new Image();
                img.onload = () => {
                    state.customBgImage = img;
                    showToast('Fondo personalizado cargado');
                };
                img.src = evt.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    // Glow / Border
    DOM.glowToggle?.addEventListener('change', (e) => {
        state.glowEnabled = e.target.checked;
        DOM.glowOptions.style.display = state.glowEnabled ? 'flex' : 'none';
    });
    DOM.glowColor?.addEventListener('input', (e) => state.glowColor = e.target.value);
    DOM.glowWidth?.addEventListener('input', (e) => {
        state.glowWidth = parseInt(e.target.value);
        DOM.glowWidthBadge.textContent = `${state.glowWidth}px`;
    });

    // Beauty filter
    DOM.beautySlider?.addEventListener('input', (e) => {
        state.beautyLevel = parseInt(e.target.value);
        DOM.beautyValBadge.textContent = `${state.beautyLevel}%`;
        updateDisplayMode();
    });

    // LUT preset buttons
    DOM.lutBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            DOM.lutBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.activeLUT = btn.dataset.lut;
            updateDisplayMode();
            showToast(`LUT aplicado: ${btn.textContent.trim()}`);
        });
    });

    // Manual slider adjustments
    DOM.brightSlider?.addEventListener('input', (e) => {
        state.brightness = parseInt(e.target.value);
        DOM.brightVal.textContent = `${state.brightness}%`;
        updateDisplayMode();
    });
    DOM.contrastSlider?.addEventListener('input', (e) => {
        state.contrast = parseInt(e.target.value);
        DOM.contrastVal.textContent = `${state.contrast}%`;
        updateDisplayMode();
    });
    DOM.satSlider?.addEventListener('input', (e) => {
        state.saturation = parseInt(e.target.value);
        DOM.satVal.textContent = `${state.saturation}%`;
        updateDisplayMode();
    });
    DOM.tempSlider?.addEventListener('input', (e) => {
        state.temperature = parseInt(e.target.value);
        DOM.tempVal.textContent = state.temperature;
        updateDisplayMode();
    });
    DOM.vignetteSlider?.addEventListener('input', (e) => {
        state.vignette = parseInt(e.target.value);
        DOM.vignetteVal.textContent = `${state.vignette}%`;
        updateDisplayMode();
    });

    DOM.resetAdjustmentsBtn?.addEventListener('click', () => {
        state.brightness = 100; DOM.brightSlider.value = 100; DOM.brightVal.textContent = '100%';
        state.contrast = 100; DOM.contrastSlider.value = 100; DOM.contrastVal.textContent = '100%';
        state.saturation = 100; DOM.satSlider.value = 100; DOM.satVal.textContent = '100%';
        state.temperature = 0; DOM.tempSlider.value = 0; DOM.tempVal.textContent = '0';
        state.vignette = 0; DOM.vignetteSlider.value = 0; DOM.vignetteVal.textContent = '0%';
        state.activeLUT = 'none';
        DOM.lutBtns.forEach(b => b.classList.toggle('active', b.dataset.lut === 'none'));
        updateDisplayMode();
        showToast('Ajustes restablecidos');
    });

    // Lower Thirds (Rendered directly on Canvas for recording, stream & Filmora)
    DOM.lowerThirdsToggle?.addEventListener('change', (e) => {
        state.lowerThirdsActive = e.target.checked;
        DOM.lowerThirdsInputs.style.display = state.lowerThirdsActive ? 'flex' : 'none';
    });

    DOM.ltNameInput?.addEventListener('input', (e) => {
        DOM.ltMainText.textContent = e.target.value || 'Creador de Contenido';
    });
    DOM.ltRoleInput?.addEventListener('input', (e) => {
        DOM.ltSubText.textContent = e.target.value || 'Streaming con EdmaCam Pro';
    });
    DOM.ltSocialInput?.addEventListener('input', (e) => {
        DOM.ltSocialText.textContent = (e.target.value || 'edmacampro').replace('@', '');
    });

    // Watermark Logo (Rendered directly on Canvas for recording, stream & Filmora)
    DOM.watermarkToggle?.addEventListener('change', (e) => {
        state.watermarkActive = e.target.checked;
        DOM.watermarkInputs.style.display = state.watermarkActive ? 'flex' : 'none';
    });

    DOM.watermarkFileInput?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (evt) => {
                const img = new Image();
                img.onload = () => {
                    state.watermarkImage = img;
                    DOM.watermarkImg.src = img.src;
                };
                img.src = evt.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    DOM.wmOpacitySlider?.addEventListener('input', (e) => {
        state.watermarkOpacity = parseInt(e.target.value) / 100;
        DOM.wmOpacityBadge.textContent = `${e.target.value}%`;
        DOM.watermarkImg.style.opacity = state.watermarkOpacity;
    });

    // ==================== CAMERA MINIATURE (PIP) LISTENERS ====================
    function setCameraPipActive(enabled) {
        state.cameraPipActive = Boolean(enabled);
        if (DOM.pipToggle) DOM.pipToggle.checked = state.cameraPipActive;
        if (DOM.pipControls) DOM.pipControls.style.display = state.cameraPipActive ? 'flex' : 'none';
        DOM.quickPipBtn?.classList.toggle('btn-active-primary', state.cameraPipActive);
        syncFloatingPipState();
        showToast(state.cameraPipActive ? 'Cámara en miniatura activada' : 'Cámara en pantalla completa', 'fa-window-restore');
    }

    DOM.pipToggle?.addEventListener('change', (e) => {
        setCameraPipActive(e.target.checked);
    });

    DOM.pipSizeSlider?.addEventListener('input', (e) => {
        state.pipSize = parseInt(e.target.value);
        DOM.pipSizeBadge.textContent = `${state.pipSize}%`;
        syncFloatingPipState();
    });

    DOM.pipShapeSelect?.addEventListener('change', (e) => {
        state.pipShape = e.target.value;
        syncFloatingPipState();
    });

    DOM.pipPositionSelect?.addEventListener('change', (e) => {
        state.pipPosition = e.target.value;
        if (state.pipPosition !== 'custom') {
            state.pipCustomPos = null;
        } else if (!state.pipCustomPos) {
            state.pipCustomPos = { normX: 0.95, normY: 0.95 };
        }
        syncFloatingPipState();
    });

    function updatePipBorderUI() {
        const mode = state.pipBorderMode || 'solid';
        DOM.pipBorderColor?.classList.toggle('active', mode === 'solid');
        DOM.pipBorderModeBtns?.forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.borderMode === mode);
        });
        if (DOM.pipBorderWidthGroup) {
            DOM.pipBorderWidthGroup.style.opacity = mode === 'none' ? '0.45' : '1';
            DOM.pipBorderWidthGroup.style.pointerEvents = mode === 'none' ? 'none' : 'auto';
        }
    }
    updatePipBorderUI();

    DOM.pipBorderColor?.addEventListener('input', (e) => {
        state.pipBorderColor = e.target.value;
        if (state.pipBorderMode !== 'pulse') {
            state.pipBorderMode = 'solid';
        }
        state.pipRainbowBorder = false;
        updatePipBorderUI();
        syncFloatingPipState();
    });

    DOM.pipBorderModeBtns?.forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetMode = btn.dataset.borderMode || 'solid';
            state.pipBorderMode = (state.pipBorderMode === targetMode) ? 'solid' : targetMode;
            state.pipRainbowBorder = (state.pipBorderMode === 'argb');
            updatePipBorderUI();
            syncFloatingPipState();
            const modeLabels = {
                solid: 'Color sólido activado',
                argb: '🌈 Borde Arcoíris ARGB activado',
                cyber: '⚡ Borde Cyber Dual Neón activado',
                pulse: '💓 Pulso Neón activado',
                none: 'Sin borde activado'
            };
            showToast(modeLabels[state.pipBorderMode] || 'Borde actualizado', 'fa-palette');
        });
    });

    DOM.pipBorderWidthSlider?.addEventListener('input', (e) => {
        state.pipBorderWidth = parseInt(e.target.value, 10) || 4;
        if (DOM.pipBorderWidthBadge) {
            DOM.pipBorderWidthBadge.textContent = `${state.pipBorderWidth}px`;
        }
        syncFloatingPipState();
    });

    // Windows Desktop Capture with Floating Camera PiP
    DOM.nativePipBtn?.addEventListener('click', async () => {
        await toggleScreenShare();
    });

    // Miniature Recording Mode Selector (Completo vs Solo Cámara vs Pistas Aparte)
    function setPipRecMode(mode, silent = false) {
        if (state.isRecording && !silent) {
            showToast('⚠️ No puedes cambiar el modo durante una grabación activa', 'fa-triangle-exclamation');
            return;
        }
        if (mode === 'camera' || mode === 'separate') {
            state.pipRecMode = mode;
        } else {
            state.pipRecMode = 'full';
        }
        try { localStorage.setItem('edmacam-pip-rec-mode', state.pipRecMode); } catch (_) {}
        if (DOM.pipRecModeFullBtn) DOM.pipRecModeFullBtn.classList.toggle('active', state.pipRecMode === 'full');
        if (DOM.pipRecModeCameraBtn) DOM.pipRecModeCameraBtn.classList.toggle('active', state.pipRecMode === 'camera');
        if (DOM.pipRecModeSeparateBtn) DOM.pipRecModeSeparateBtn.classList.toggle('active', state.pipRecMode === 'separate');

        if (!silent) {
            let msg = '🖥️📹 Grabación en MP4: Completo (Escritorio + Miniatura)';
            let icon = 'fa-desktop';
            if (state.pipRecMode === 'camera') {
                msg = '📷 Grabación en MP4: Solo Cámara (sin escritorio en el video)';
                icon = 'fa-camera';
            } else if (state.pipRecMode === 'separate') {
                msg = '🎞️ Grabación en MP4: Pistas Aparte (Pantalla + Cámara por separado)';
                icon = 'fa-layer-group';
            }
            showToast(msg, icon);
        }
    }

    DOM.pipRecModeFullBtn?.addEventListener('click', () => setPipRecMode('full'));
    DOM.pipRecModeCameraBtn?.addEventListener('click', () => setPipRecMode('camera'));
    DOM.pipRecModeSeparateBtn?.addEventListener('click', () => setPipRecMode('separate'));
    setPipRecMode(state.pipRecMode, true);

    // Direct mouse drag on outputCanvas to move the camera miniature inside the preview stage
    function clientToOutputCanvasCoords(clientX, clientY) {
        if (!DOM.outputCanvas) return { x: 0, y: 0 };
        const rect = DOM.outputCanvas.getBoundingClientRect();
        const cw = DOM.outputCanvas.width;
        const ch = DOM.outputCanvas.height;
        if (!rect.width || !rect.height || !cw || !ch) return { x: 0, y: 0 };
        const elemRatio = rect.width / rect.height;
        const canvasRatio = cw / ch;
        let scale, offsetX = 0, offsetY = 0;
        if (canvasRatio > elemRatio) {
            scale = rect.height / ch;
            offsetX = (cw * scale - rect.width) / 2;
        } else {
            scale = rect.width / cw;
            offsetY = (ch * scale - rect.height) / 2;
        }
        return {
            x: (clientX - rect.left + offsetX) / scale,
            y: (clientY - rect.top + offsetY) / scale
        };
    }

    function getPipCornerHit(pt, pipRect) {
        const hitRadius = 24;
        const corners = [
            { id: 'nw', x: pipRect.posX, y: pipRect.posY, cursor: 'nwse-resize' },
            { id: 'ne', x: pipRect.posX + pipRect.pipWidth, y: pipRect.posY, cursor: 'nesw-resize' },
            { id: 'sw', x: pipRect.posX, y: pipRect.posY + pipRect.pipHeight, cursor: 'nesw-resize' },
            { id: 'se', x: pipRect.posX + pipRect.pipWidth, y: pipRect.posY + pipRect.pipHeight, cursor: 'nwse-resize' }
        ];
        for (const c of corners) {
            if (Math.abs(pt.x - c.x) <= hitRadius && Math.abs(pt.y - c.y) <= hitRadius) {
                return c;
            }
        }
        return null;
    }

    let canvasPipDrag = null;
    let canvasPipResize = null;
    DOM.outputCanvas?.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !state.isCameraRunning || !state.cameraPipActive) return;
        const w = DOM.outputCanvas.width;
        const h = DOM.outputCanvas.height;
        const pt = clientToOutputCanvasCoords(e.clientX, e.clientY);
        const pipRect = getCameraMiniatureRect(w, h);
        const cornerHit = getPipCornerHit(pt, pipRect);
        if (cornerHit) {
            const signX = (cornerHit.id === 'ne' || cornerHit.id === 'se') ? 1 : -1;
            const signY = (cornerHit.id === 'sw' || cornerHit.id === 'se') ? 1 : -1;
            canvasPipResize = {
                corner: cornerHit.id,
                signX,
                signY,
                aspect: pipRect.pipHeight / Math.max(1, pipRect.pipWidth),
                startCursorX: pt.x,
                startCursorY: pt.y,
                startPipW: pipRect.pipWidth,
                startPipH: pipRect.pipHeight,
                anchorX: signX > 0 ? pipRect.posX : (pipRect.posX + pipRect.pipWidth),
                anchorY: signY > 0 ? pipRect.posY : (pipRect.posY + pipRect.pipHeight)
            };
            DOM.outputCanvas.style.cursor = cornerHit.cursor;
            try { DOM.outputCanvas.setPointerCapture(e.pointerId); } catch (_) {}
            return;
        }
        if (
            pt.x >= pipRect.posX && pt.x <= pipRect.posX + pipRect.pipWidth &&
            pt.y >= pipRect.posY && pt.y <= pipRect.posY + pipRect.pipHeight
        ) {
            canvasPipDrag = {
                offsetX: pt.x - pipRect.posX,
                offsetY: pt.y - pipRect.posY,
                pipWidth: pipRect.pipWidth,
                pipHeight: pipRect.pipHeight
            };
            DOM.outputCanvas.style.cursor = 'grabbing';
            try { DOM.outputCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
    });

    DOM.outputCanvas?.addEventListener('pointermove', (e) => {
        if (!state.isCameraRunning || !state.cameraPipActive) {
            if (DOM.outputCanvas.style.cursor) DOM.outputCanvas.style.cursor = '';
            return;
        }
        const w = DOM.outputCanvas.width;
        const h = DOM.outputCanvas.height;
        const pt = clientToOutputCanvasCoords(e.clientX, e.clientY);
        if (canvasPipResize) {
            const s = canvasPipResize;
            const pad = 16;
            const dx = pt.x - s.startCursorX;
            const dy = pt.y - s.startCursorY;
            const candWFromX = s.startPipW + s.signX * dx;
            const candWFromY = (s.startPipH + s.signY * dy) / s.aspect;
            const candW = Math.abs(dx) >= Math.abs(dy / s.aspect) ? candWFromX : candWFromY;

            const maxW_X = s.signX > 0 ? (w - pad) - s.anchorX : s.anchorX - pad;
            const maxH_Y = s.signY > 0 ? (h - pad) - s.anchorY : s.anchorY - pad;
            const maxW_Y = maxH_Y / s.aspect;
            const minAllowedW = w * 0.10;
            const maxAllowedW = Math.max(minAllowedW, Math.min(w * 0.65, maxW_X, maxW_Y));

            const newPipW = Math.max(minAllowedW, Math.min(maxAllowedW, candW));
            const newPipH = newPipW * s.aspect;
            const newX = s.signX > 0 ? s.anchorX : (s.anchorX - newPipW);
            const newY = s.signY > 0 ? s.anchorY : (s.anchorY - newPipH);

            state.pipSize = Math.max(10, Math.min(65, Number(((newPipW / w) * 100).toFixed(1))));
            const roundedPct = Math.round(state.pipSize);
            if (DOM.pipSizeSlider) DOM.pipSizeSlider.value = String(roundedPct);
            if (DOM.pipSizeBadge) DOM.pipSizeBadge.textContent = `${roundedPct}%`;

            const usableW = Math.max(1, w - newPipW - pad * 2);
            const usableH = Math.max(1, h - newPipH - pad * 2);
            state.pipCustomPos = {
                normX: Math.max(0, Math.min(1, (newX - pad) / usableW)),
                normY: Math.max(0, Math.min(1, (newY - pad) / usableH))
            };
            state.pipPosition = 'custom';
            if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = 'custom';
            return;
        }
        if (canvasPipDrag) {
            const pad = 16;
            const usableW = Math.max(1, w - canvasPipDrag.pipWidth - pad * 2);
            const usableH = Math.max(1, h - canvasPipDrag.pipHeight - pad * 2);
            const clampedX = Math.max(pad, Math.min(pad + usableW, pt.x - canvasPipDrag.offsetX));
            const clampedY = Math.max(pad, Math.min(pad + usableH, pt.y - canvasPipDrag.offsetY));
            state.pipCustomPos = {
                normX: (clampedX - pad) / usableW,
                normY: (clampedY - pad) / usableH
            };
            state.pipPosition = 'custom';
            if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = 'custom';
            return;
        }
        const pipRect = getCameraMiniatureRect(w, h);
        const cornerHit = getPipCornerHit(pt, pipRect);
        if (cornerHit) {
            DOM.outputCanvas.style.cursor = cornerHit.cursor;
            return;
        }
        const inside = (
            pt.x >= pipRect.posX && pt.x <= pipRect.posX + pipRect.pipWidth &&
            pt.y >= pipRect.posY && pt.y <= pipRect.posY + pipRect.pipHeight
        );
        DOM.outputCanvas.style.cursor = inside ? 'grab' : '';
    });

    function endCanvasPipDrag(e) {
        if (!canvasPipDrag && !canvasPipResize) return;
        canvasPipDrag = null;
        canvasPipResize = null;
        DOM.outputCanvas.style.cursor = '';
        try {
            if (e && e.pointerId !== undefined) DOM.outputCanvas.releasePointerCapture(e.pointerId);
        } catch (_) {}
        syncFloatingPipState();
    }

    DOM.outputCanvas?.addEventListener('pointerup', endCanvasPipDrag);
    DOM.outputCanvas?.addEventListener('pointercancel', endCanvasPipDrag);

    // ==================== FACE EMOJI & IMAGE MASK LISTENERS ====================
    function clearActiveMaskSelections() {
        document.querySelectorAll('#emojiPickerGrid .emoji-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('#imageMaskGrid .image-mask-btn').forEach(b => b.classList.remove('active'));
    }

    function bindEmojiButton(btn) {
        btn.addEventListener('click', () => {
            clearActiveMaskSelections();
            btn.classList.add('active');
            state.emojiMaskType = 'emoji';
            state.selectedEmoji = btn.dataset.emoji;
            if (DOM.customEmojiInput) DOM.customEmojiInput.value = '';
            showToast(`Emoji seleccionado: ${state.selectedEmoji}`);
        });
    }

    function bindImageMaskButton(btn) {
        btn.addEventListener('click', () => {
            clearActiveMaskSelections();
            btn.classList.add('active');
            const imgEl = btn.querySelector('img');
            const src = btn.dataset.maskSrc || imgEl?.src || '';
            state.emojiMaskType = 'image';
            state.selectedMaskImageSrc = src;
            getMaskImage(src);
            showToast(`Máscara seleccionada: ${btn.title || 'Imagen'}`);
        });
    }

    function appendCustomEmojiButton(emojiStr, selectIt = false) {
        if (!DOM.emojiPickerGrid || !emojiStr) return;
        const existing = Array.from(DOM.emojiPickerGrid.querySelectorAll('.emoji-btn')).find(b => b.dataset.emoji === emojiStr);
        if (existing) {
            if (selectIt) existing.click();
            return;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'emoji-btn';
        btn.dataset.emoji = emojiStr;
        btn.title = `Personalizado: ${emojiStr}`;
        btn.textContent = emojiStr;
        bindEmojiButton(btn);
        DOM.emojiPickerGrid.appendChild(btn);
        if (selectIt) btn.click();
    }

    function appendCustomImageMaskButton(dataUrl, label = 'Máscara personalizada', selectIt = false) {
        if (!DOM.imageMaskGrid || !dataUrl) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'emoji-btn image-mask-btn';
        btn.title = label;
        btn.dataset.maskSrc = dataUrl;
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = label;
        btn.appendChild(img);
        bindImageMaskButton(btn);
        DOM.imageMaskGrid.appendChild(btn);
        if (selectIt) btn.click();
    }

    // Restore persisted custom emojis and uploaded image masks
    try {
        const savedEmojis = JSON.parse(localStorage.getItem('edmacam-custom-emojis') || '[]');
        if (Array.isArray(savedEmojis)) {
            savedEmojis.forEach(em => appendCustomEmojiButton(em, false));
        }
    } catch (_) {}

    try {
        const savedMasks = JSON.parse(localStorage.getItem('edmacam-custom-image-masks') || '[]');
        if (Array.isArray(savedMasks)) {
            savedMasks.forEach(m => {
                if (m && m.src) appendCustomImageMaskButton(m.src, m.name || 'Máscara guardada', false);
            });
        }
    } catch (_) {}

    DOM.emojiMaskToggle?.addEventListener('change', (e) => {
        state.emojiMaskActive = e.target.checked;
        DOM.emojiControls.style.display = state.emojiMaskActive ? 'flex' : 'none';
        DOM.quickEmojiBtn?.classList.toggle('btn-active-primary', state.emojiMaskActive);
        if (state.emojiMaskActive && !state.isFaceDetectorReady) {
            initFaceDetector();
        }
        if (state.emojiMaskActive && state.emojiLipSync && (!state.micStream || !state.audioAnalyser)) {
            setupMicrophone().catch(() => {});
        }
        showToast(state.emojiMaskActive ? `Máscara activa: ${state.emojiMaskType === 'image' ? 'Imagen' : state.selectedEmoji}` : 'Máscara desactivada');
    });

    DOM.emojiBtns?.forEach(bindEmojiButton);
    DOM.imageMaskBtns?.forEach(bindImageMaskButton);

    DOM.customEmojiInput?.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        if (val) {
            clearActiveMaskSelections();
            state.emojiMaskType = 'emoji';
            state.selectedEmoji = val;
        }
    });

    function saveCustomEmoji() {
        const val = DOM.customEmojiInput?.value?.trim();
        if (!val) {
            showToast('Escribe un emoji o texto primero', 'fa-circle-info');
            return;
        }
        appendCustomEmojiButton(val, true);
        try {
            const list = JSON.parse(localStorage.getItem('edmacam-custom-emojis') || '[]');
            const updated = Array.isArray(list) ? list : [];
            if (!updated.includes(val)) {
                updated.push(val);
                localStorage.setItem('edmacam-custom-emojis', JSON.stringify(updated));
            }
        } catch (_) {}
        if (DOM.customEmojiInput) DOM.customEmojiInput.value = '';
        showToast(`✅ Guardado: ${val}`);
    }

    DOM.saveCustomEmojiBtn?.addEventListener('click', saveCustomEmoji);
    DOM.customEmojiInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            saveCustomEmoji();
        }
    });

    DOM.uploadMaskImageBtn?.addEventListener('click', () => {
        DOM.maskImageFileInput?.click();
    });

    DOM.maskImageFileInput?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result;
            if (typeof dataUrl !== 'string') return;
            appendCustomImageMaskButton(dataUrl, file.name || 'Máscara subida', true);
            try {
                const list = JSON.parse(localStorage.getItem('edmacam-custom-image-masks') || '[]');
                const updated = Array.isArray(list) ? list : [];
                updated.push({ name: file.name || 'Máscara', src: dataUrl });
                // Keep storage within browser quota (~5MB)
                while (updated.length > 12) updated.shift();
                localStorage.setItem('edmacam-custom-image-masks', JSON.stringify(updated));
            } catch (_) {}
            showToast(`🎭 Máscara cargada: ${file.name}`);
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    });

    DOM.emojiSizeSlider?.addEventListener('input', (e) => {
        state.emojiScale = parseInt(e.target.value) / 100;
        DOM.emojiSizeBadge.textContent = `${e.target.value}%`;
    });

    DOM.emojiWidthSlider?.addEventListener('input', (e) => {
        state.emojiWidthScale = parseInt(e.target.value) / 100;
        if (DOM.emojiWidthBadge) DOM.emojiWidthBadge.textContent = `${e.target.value}%`;
    });

    DOM.emojiOffsetYSlider?.addEventListener('input', (e) => {
        state.emojiOffsetY = parseInt(e.target.value);
        DOM.emojiOffsetYBadge.textContent = `${state.emojiOffsetY}px`;
    });

    DOM.emojiAutoTrackToggle?.addEventListener('change', (e) => {
        state.emojiAutoTrack = e.target.checked;
        if (state.emojiAutoTrack && !state.isFaceDetectorReady) {
            initFaceDetector();
        }
        showToast(state.emojiAutoTrack ? 'Auto-seguimiento activado' : 'Posición fija');
    });

    DOM.emojiLipSyncToggle?.addEventListener('change', (e) => {
        state.emojiLipSync = e.target.checked;
        if (!state.emojiLipSync) {
            state.lipSyncLevel = 0;
        } else if (!state.micStream || !state.audioAnalyser) {
            setupMicrophone().catch(() => {});
        }
        showToast(state.emojiLipSync ? 'Movimiento de labios en vivo activado' : 'Movimiento de labios desactivado');
    });

    // Soundboard pads
    DOM.soundPads.forEach(pad => {
        pad.addEventListener('click', () => playSoundboardFX(pad.dataset.sound));
    });

    // Digital Zoom & Transform (Instant Hardware CSS Acceleration)
    if (DOM.zoomValBadge) {
        DOM.zoomValBadge.style.cursor = 'pointer';
        DOM.zoomValBadge.title = 'Click para restablecer a 1.0x (Calidad Nativa 100%)';
        DOM.zoomValBadge.addEventListener('click', () => {
            state.zoom = 1.0;
            if (DOM.zoomSlider) DOM.zoomSlider.value = '10';
            DOM.zoomValBadge.textContent = '1.0x Nativo';
            applyTransformToElements();
            showToast('Zoom restablecido a 1.0x (100% Calidad Nativa)', 'fa-magnifying-glass');
        });
    }

    DOM.zoomSlider?.addEventListener('input', (e) => {
        state.zoom = parseInt(e.target.value) / 10;
        DOM.zoomValBadge.textContent = state.zoom === 1.0 ? '1.0x Nativo' : `${state.zoom.toFixed(1)}x`;
        applyTransformToElements();
    });

    DOM.flipHBtn?.addEventListener('click', () => {
        state.flipH = !state.flipH;
        DOM.flipHBtn.classList.toggle('btn-active-primary', state.flipH);
        applyTransformToElements();
    });

    DOM.flipVBtn?.addEventListener('click', () => {
        state.flipV = !state.flipV;
        DOM.flipVBtn.classList.toggle('btn-active-primary', state.flipV);
        applyTransformToElements();
    });

    DOM.rotationSlider?.addEventListener('input', (e) => {
        state.rotation = parseInt(e.target.value);
        DOM.rotValBadge.textContent = `${state.rotation}°`;
        applyTransformToElements();
    });

    // Hardware Sensor Resolution & Device Live Switching
    DOM.resQualitySelect?.addEventListener('change', async () => {
        if (!state.isCameraRunning) return;
        const profile = getSelectedResolutionProfile();
        if (state.isIpCamera) {
            showToast(`Ajustando cámara móvil a ${profile.label === '4K' ? '1080p (máx. móvil) → salida 4K' : profile.label}...`, 'fa-mobile-screen');
            await sendMobileQualityCommand(profile.key);
            updateHudResolutionTag(
                profile.key === '2160' ? 3840 : state.targetWidth,
                profile.key === '2160' ? 2160 : state.targetHeight,
                state.cameraFps || 30
            );
        } else {
            showToast('Ajustando resolución del sensor...', 'fa-sliders');
            await startCamera();
        }
    });

    DOM.cameraDeviceSelect?.addEventListener('change', async (e) => {
        if (e.target.value && (e.target.value.startsWith('http://') || e.target.value.startsWith('https://'))) {
            if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = e.target.value;
            await connectIpCamera();
            return;
        }

        if (e.target.value === 'ip_camera_custom') {
            if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'block';
            DOM.ipCamUrlInput?.focus();
            showToast('Ingresa la URL de la cámara de tu móvil', 'fa-wifi');
            return;
        }

        if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'none';

        if (state.isCameraRunning) {
            showToast('Cambiando cámara...', 'fa-video');
            await startCamera();
        }
    });

    // ==================== AUTO-DISCOVERY LISTENER FOR MOBILE APP ====================
    if (window.electronAPI && window.electronAPI.onPhoneDiscovered) {
        window.electronAPI.onPhoneDiscovered(async (phone) => {
            if (!phone || !phone.url) return;

            // Add or update option in camera selector dropdown
            if (DOM.cameraDeviceSelect) {
                let existingOpt = Array.from(DOM.cameraDeviceSelect.options).find(o => o.value === phone.url);
                if (!existingOpt) {
                    const opt = document.createElement('option');
                    opt.value = phone.url;
                    opt.textContent = `📱 ${phone.name} (Auto-Conectado Wi-Fi: ${phone.ip})`;
                    DOM.cameraDeviceSelect.prepend(opt);
                }
            }

            if (DOM.ipCamUrlInput) {
                DOM.ipCamUrlInput.value = phone.url;
            }

            // Auto-connect if no camera is currently running
            if (!state.isCameraRunning && !state.hasAutoConnected) {
                state.hasAutoConnected = true;
                showToast(`📱 ${phone.name} detectado en tu red Wi-Fi. Conectando automáticamente...`, 'fa-bolt');
                if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = phone.url;
                await connectIpCamera();
            }
        });
    }

    // Refresh Camera Devices List
    DOM.refreshDevicesBtn?.addEventListener('click', async () => {
        await populateDevices();
        showToast('🔄 Lista de cámaras actualizada');
    });

    // Auto-detect when a phone or USB device is plugged in or connects
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', async () => {
            await populateDevices();
            showToast('📱 Dispositivo de video detectado', 'fa-mobile-screen');
        });
    }

    // Phone Camera Modal
    DOM.openPhoneCamModalBtn?.addEventListener('click', () => {
        DOM.phoneCamModal?.classList.add('active');
        updateMobileBridgeStatus();
    });
    DOM.closePhoneCamBtn?.addEventListener('click', () => {
        DOM.phoneCamModal?.classList.remove('active');
    });
    DOM.phoneCamModal?.addEventListener('click', (e) => {
        if (e.target === DOM.phoneCamModal) DOM.phoneCamModal.classList.remove('active');
    });

    // Mobile Bridge Real-Time Status Checker
    async function updateMobileBridgeStatus() {
        if (!window.electronAPI) return;

        // Check ADB USB devices
        if (window.electronAPI.checkAdbDevices && (DOM.adbStatusBadge || DOM.edmaUsbStatusBadge)) {
            try {
                const adb = await window.electronAPI.checkAdbDevices();
                if (adb.devices && adb.devices.length > 0) {
                    const devText = `<i class="fab fa-android" style="color: #22c55e;"></i> Cable USB: <span style="color: #22c55e; font-weight: 600;">Móvil Conectado (${adb.devices[0]})</span>`;
                    if (DOM.adbStatusBadge) DOM.adbStatusBadge.innerHTML = devText;
                    if (DOM.edmaUsbStatusBadge) DOM.edmaUsbStatusBadge.innerHTML = devText;
                } else {
                    const waitText = '<i class="fab fa-android" style="color: #94a3b8;"></i> Cable USB: <span style="color: #94a3b8;">Esperando conexión</span>';
                    if (DOM.adbStatusBadge) DOM.adbStatusBadge.innerHTML = waitText;
                    if (DOM.edmaUsbStatusBadge) DOM.edmaUsbStatusBadge.innerHTML = waitText;
                }
            } catch (_) { }
        }
    }

    // ==================== EDMACAM MOBILE USB & WI-FI LISTENERS ====================
    async function connectEdmaMobileUsb() {
        showToast('🔍 Detectando teléfono por cable USB...', 'fa-bolt');

        if (!window.electronAPI || !window.electronAPI.setupUsbBridge) {
            showToast('Función USB disponible solo en la app de escritorio instalada', 'fa-triangle-exclamation');
            return;
        }

        let bridgeResult;
        try {
            bridgeResult = await window.electronAPI.setupUsbBridge();
        } catch (e) {
            showToast('Error comunicando con ADB: ' + e.message, 'fa-triangle-exclamation');
            return;
        }

        if (!bridgeResult.success) {
            // Show specific, actionable error messages based on the failure step
            const errorMessages = {
                'adb_missing': '❌ No se encontró adb.exe. Instala Android SDK o verifica la ruta.',
                'no_device': '📱 No se detectó teléfono. Conecta el cable USB y activa Depuración USB en Ajustes > Opciones de desarrollador.',
                'unauthorized': '🔓 Teléfono detectado pero NO autorizado. Toca "Permitir siempre" en la pantalla de tu celular.',
                'forward_failed': '🔌 No se pudo crear el puente USB. Reconecta el cable e intenta de nuevo.',
                'apk_not_responding': '📲 Cable USB conectado correctamente pero la app EdmaCam Mobile no responde. Ábrela en tu celular.'
            };
            const msg = errorMessages[bridgeResult.step] || bridgeResult.error || 'Error desconocido de conexión USB';
            showToast(msg, 'fa-triangle-exclamation');

            // If the device is connected but APK not responding, still offer to install/launch APK
            if (bridgeResult.step === 'apk_not_responding' && bridgeResult.deviceConnected) {
                if (DOM.phoneCamModal) DOM.phoneCamModal.classList.add('active');
            }
            return;
        }

        // USB bridge is fully verified and APK is responding!
        showToast('⚡ Puente USB establecido. Conectando cámara de alta velocidad...', 'fa-circle-check');

        // Direct connect to USB forward stream
        if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = 'http://localhost:8080/video';
        if (DOM.phoneCamModal) DOM.phoneCamModal.classList.remove('active');
        if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'block';
        if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = 'ip_camera_custom';
        await connectIpCamera();
    }

    DOM.quickConnectUsbBtn?.addEventListener('click', () => {
        connectEdmaMobileUsb();
    });

    DOM.modalConnectUsbBtn?.addEventListener('click', () => {
        connectEdmaMobileUsb();
    });

    DOM.modalQuickWifiBtn?.addEventListener('click', () => {
        DOM.phoneCamModal?.classList.remove('active');
        if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'block';
        if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = 'ip_camera_custom';
        if (DOM.ipCamUrlInput && DOM.ipCamUrlInput.value.includes('localhost')) {
            DOM.ipCamUrlInput.value = '';
        }
        DOM.ipCamUrlInput?.focus();
        showToast('Escribe la IP que muestra tu celular en pantalla y pulsa Conectar', 'fa-wifi');
    });

    DOM.modalInstallApkBtn?.addEventListener('click', async () => {
        if (!window.electronAPI || !window.electronAPI.installMobileApk) {
            showToast('Disponible en la aplicación de escritorio instalable');
            return;
        }
        showToast('Instalando EdmaCamMobile.apk en tu teléfono móvil...', 'fa-spinner');
        try {
            const res = await window.electronAPI.installMobileApk();
            if (res.success) {
                showToast('✅ App instalada e iniciada en tu celular', 'fa-circle-check');
            } else {
                showToast('Error instalando APK: ' + (res.error || 'Verifica el cable USB'), 'fa-triangle-exclamation');
            }
        } catch (e) {
            showToast('Error al comunicar con ADB: ' + e.message, 'fa-triangle-exclamation');
        }
    });

    DOM.modalOpenApkFolderBtn?.addEventListener('click', async () => {
        if (window.electronAPI && window.electronAPI.openApkFolder) {
            await window.electronAPI.openApkFolder();
            showToast('Carpeta abierta con EdmaCamMobile.apk', 'fa-folder-open');
        } else {
            showToast('EdmaCamMobile.apk se encuentra en la carpeta del proyecto');
        }
    });

    // Windows 11 Mobile Devices settings launcher
    DOM.openWin11SettingsBtn?.addEventListener('click', () => {
        if (window.electronAPI && window.electronAPI.openExternal) {
            window.electronAPI.openExternal('ms-settings:mobile-devices');
            showToast('Abriendo Ajustes de Dispositivos Móviles en Windows 11...', 'fa-arrow-up-right-from-square');
        } else {
            showToast('Abre Configuración de Windows > Bluetooth y dispositivos > Dispositivos móviles');
        }
    });

    // Quick activate IP camera
    DOM.quickActivateIpCamBtn?.addEventListener('click', () => {
        DOM.phoneCamModal?.classList.remove('active');
        if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'block';
        if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = 'ip_camera_custom';
        DOM.ipCamUrlInput?.focus();
        showToast('Ingresa la URL dada por tu teléfono y presiona Conectar');
    });

    DOM.connectIpCamBtn?.addEventListener('click', () => {
        connectIpCamera();
    });

    DOM.audioDeviceSelect?.addEventListener('change', async () => {
        showToast('Cambiando micrófono...', 'fa-microphone');
        await setupMicrophone(DOM.audioDeviceSelect.value);
    });

    DOM.noiseCancelToggle?.addEventListener('change', async () => {
        showToast('Actualizando audio...', 'fa-sliders');
        await setupMicrophone(DOM.audioDeviceSelect?.value);
    });

    DOM.refreshAudioDevicesBtn?.addEventListener('click', async () => {
        showToast('Buscando micrófonos...', 'fa-rotate');
        await populateDevices();
        await setupMicrophone(DOM.audioDeviceSelect?.value);
    });

    // System Audio / External PC Sound Listeners
    DOM.systemAudioToggle?.addEventListener('change', async (e) => {
        if (e.target.checked) {
            const ok = await startSystemAudioCapture();
            if (!ok) e.target.checked = false;
        } else {
            stopSystemAudioCapture();
        }
    });

    DOM.systemAudioSourceSelect?.addEventListener('change', async (e) => {
        const val = e.target.value;
        if (state.audioCtx && typeof state.audioCtx.setSinkId === 'function') {
            try {
                await state.audioCtx.setSinkId(val === 'loopback' ? '' : val);
            } catch (_) {}
        }
        if (state.isSystemAudioActive) {
            await startSystemAudioCapture();
        }
    });

    DOM.systemAudioVolSlider?.addEventListener('input', (e) => {
        const val = parseInt(e.target.value) || 0;
        state.systemAudioVolume = val;
        if (DOM.systemAudioVolBadge) DOM.systemAudioVolBadge.textContent = `${val}%`;
        if (state.systemAudioGain && state.audioCtx) {
            state.systemAudioGain.gain.setValueAtTime(val / 100, state.audioCtx.currentTime);
        }
    });

    // Theme Switching Listeners
    DOM.themeToggleBtn?.addEventListener('click', () => {
        setTheme(state.theme === 'light' ? 'dark' : 'light');
    });
    DOM.themeDarkBtn?.addEventListener('click', () => setTheme('dark'));
    DOM.themeLightBtn?.addEventListener('click', () => setTheme('light'));

    // Action Bar Controls
    DOM.toggleCameraBtn?.addEventListener('click', () => {
        if (state.isCameraRunning) stopCamera();
        else startCamera();
    });

    function toggleMicMute() {
        state.isMicMuted = !state.isMicMuted;
        if (state.micStream) {
            state.micStream.getAudioTracks().forEach(track => track.enabled = !state.isMicMuted);
        }
        if (DOM.toggleMicBtn) {
            DOM.toggleMicBtn.classList.toggle('btn-active-danger', state.isMicMuted);
            const icon = DOM.toggleMicBtn.querySelector('i');
            if (icon) icon.className = state.isMicMuted ? 'fas fa-microphone-slash' : 'fas fa-microphone';
        }
        if (DOM.micStatusIcon) {
            DOM.micStatusIcon.className = state.isMicMuted ? 'fas fa-microphone-slash' : 'fas fa-microphone';
            DOM.micStatusIcon.style.color = state.isMicMuted ? 'var(--rec-red)' : 'var(--accent-emerald)';
        }
        const tabText = document.getElementById('tabVuLevelText');
        if (tabText && state.isMicMuted) tabText.textContent = 'Mute';
        showToast(state.isMicMuted ? 'Micrófono silenciado' : 'Micrófono activado', state.isMicMuted ? 'fa-microphone-slash' : 'fa-microphone');
    }

    DOM.toggleMicBtn?.addEventListener('click', toggleMicMute);
    DOM.headerVuMeter?.addEventListener('click', toggleMicMute);

    DOM.screenShareBtn?.addEventListener('click', toggleScreenShare);
    DOM.takeSnapshotBtn?.addEventListener('click', takeSnapshot);
    DOM.masterRecBtn?.addEventListener('click', toggleMasterRecording);
    DOM.masterPauseRecBtn?.addEventListener('click', togglePauseRecording);
    DOM.cycleRatioBtn?.addEventListener('click', cycleAspectRatio);

    DOM.quickPipBtn?.addEventListener('click', () => {
        setCameraPipActive(!state.cameraPipActive);
    });

    DOM.quickEmojiBtn?.addEventListener('click', () => {
        state.emojiMaskActive = !state.emojiMaskActive;
        DOM.emojiMaskToggle.checked = state.emojiMaskActive;
        DOM.emojiControls.style.display = state.emojiMaskActive ? 'flex' : 'none';
        DOM.quickEmojiBtn.classList.toggle('btn-active-primary', state.emojiMaskActive);
        if (state.emojiMaskActive && !state.isFaceDetectorReady) {
            initFaceDetector();
        }
        showToast(state.emojiMaskActive ? `Máscara activa: ${state.selectedEmoji}` : 'Máscara desactivada');
    });

    DOM.quickPrompterBtn?.addEventListener('click', () => {
        state.prompterActive = !state.prompterActive;
        DOM.prompterToggle.checked = state.prompterActive;
        DOM.prompterWindow.classList.toggle('active', state.prompterActive);
    });

    // Gallery Drawer Open/Close
    const toggleGallery = () => {
        DOM.galleryDrawer?.classList.toggle('active');
        if (DOM.galleryDrawer?.classList.contains('active')) renderGallery();
    };
    DOM.toggleGalleryBtn?.addEventListener('click', toggleGallery);
    DOM.quickGalleryBtn?.addEventListener('click', toggleGallery);
    DOM.closeGalleryBtn?.addEventListener('click', toggleGallery);
    DOM.clearGalleryBtn?.addEventListener('click', clearGallery);

    // Rule of Thirds Grid
    DOM.toggleGridBtn?.addEventListener('click', () => {
        DOM.thirdsGrid?.classList.toggle('active');
        DOM.toggleGridBtn.classList.toggle('active');
    });

    // Shortcuts Modal
    DOM.shortcutsBtn?.addEventListener('click', () => DOM.shortcutsModal?.classList.add('active'));
    DOM.closeShortcutsBtn?.addEventListener('click', () => DOM.shortcutsModal?.classList.remove('active'));
    DOM.shortcutsModal?.addEventListener('click', (e) => {
        if (e.target === DOM.shortcutsModal) DOM.shortcutsModal.classList.remove('active');
    });

    // Fullscreen
    DOM.fullscreenBtn?.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
            DOM.fullscreenBtn.innerHTML = '<i class="fas fa-compress"></i>';
        } else {
            document.exitFullscreen();
            DOM.fullscreenBtn.innerHTML = '<i class="fas fa-expand"></i>';
        }
    });

    // Virtual Camera Source Switcher (Solo Cámara / Pantalla)
    DOM.vcamSourceCameraBtn?.addEventListener('click', () => setVcamSource('camera'));
    DOM.vcamSourceScreenBtn?.addEventListener('click', () => setVcamSource('screen'));

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

        switch (e.key.toLowerCase()) {
            case ' ':
                e.preventDefault();
                if (state.isCameraRunning) stopCamera();
                else startCamera();
                break;
            case 'r':
                e.preventDefault();
                toggleMasterRecording();
                break;
            case 's':
                e.preventDefault();
                takeSnapshot();
                break;
            case 'k':
                e.preventDefault();
                DOM.quickPipBtn?.click();
                break;
            case 'e':
                e.preventDefault();
                DOM.quickEmojiBtn?.click();
                break;
            case 'p':
                e.preventDefault();
                toggleScreenShare();
                break;
            case 't':
                e.preventDefault();
                state.prompterActive = !state.prompterActive;
                if (DOM.prompterToggle) DOM.prompterToggle.checked = state.prompterActive;
                DOM.prompterWindow?.classList.toggle('active', state.prompterActive);
                break;
            case 'g':
                e.preventDefault();
                DOM.thirdsGrid?.classList.toggle('active');
                DOM.toggleGridBtn?.classList.toggle('active');
                break;
            case 'f':
                e.preventDefault();
                DOM.fullscreenBtn?.click();
                break;
            case 'm':
                e.preventDefault();
                DOM.toggleMicBtn?.click();
                break;
            case 'u':
                e.preventDefault();
                DOM.themeToggleBtn?.click();
                break;
        }
    });

    // Native Desktop Window Controls (Minimize, Maximize, Close)
    const winMinBtn = document.getElementById('winMinBtn');
    const winMaxBtn = document.getElementById('winMaxBtn');
    const winCloseBtn = document.getElementById('winCloseBtn');
    const winMaxIcon = document.getElementById('winMaxIcon');

    if (window.electronAPI && window.electronAPI.isElectron) {
        winMinBtn?.addEventListener('click', () => {
            window.electronAPI.minimizeWindow();
        });
        winMaxBtn?.addEventListener('click', async () => {
            const isMax = await window.electronAPI.maximizeWindow();
            if (winMaxIcon) {
                winMaxIcon.className = isMax ? 'far fa-clone' : 'far fa-square';
            }
        });
        winCloseBtn?.addEventListener('click', () => {
            window.electronAPI.closeWindow();
        });

        window.electronAPI.onPipVisibilityChanged?.((visible) => {
            state.isFloatingPipVisible = Boolean(visible);
            if (visible) lastPipFrameSent = 0;
        });

        window.electronAPI.onPipPositionChanged?.((pos) => {
            if (!pos) return;
            state.pipCustomPos = { normX: pos.normX, normY: pos.normY };
            state.pipPosition = 'custom';
            if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = 'custom';
        });

        window.electronAPI.onPipSizeAndPosChanged?.((data) => {
            if (!data) return;
            if (typeof data.pipSize === 'number') {
                state.pipSize = data.pipSize;
                const roundedPct = Math.round(data.pipSize);
                if (DOM.pipSizeSlider) DOM.pipSizeSlider.value = String(roundedPct);
                if (DOM.pipSizeBadge) DOM.pipSizeBadge.textContent = `${roundedPct}%`;
            }
            if (typeof data.normX === 'number' && typeof data.normY === 'number') {
                state.pipCustomPos = { normX: data.normX, normY: data.normY };
                state.pipPosition = 'custom';
                if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = 'custom';
            }
        });

        window.electronAPI.onPipStopRecording?.(() => {
            if (state.isRecording) stopRecording();
        });

        window.electronAPI.onPipTogglePauseRecording?.(() => {
            togglePauseRecording();
        });

        window.electronAPI.onWindowHiddenChanged?.((hidden) => {
            state.isMainWindowHidden = Boolean(hidden);
            refreshRenderTimersForVisibility();
            if (!hidden && state.isCameraRunning) {
                // Restaurar reproducción si Chromium pausó el elemento de video en segundo plano
                if (DOM.webcamVideo && DOM.webcamVideo.srcObject && DOM.webcamVideo.paused) {
                    DOM.webcamVideo.play().catch(() => {});
                }
                if (state.isScreenSharing && DOM.screenShareVideo && DOM.screenShareVideo.srcObject && DOM.screenShareVideo.paused) {
                    DOM.screenShareVideo.play().catch(() => {});
                }
                cancelAnimationFrame(state.animFrameId);
                clearTimeout(state.animFrameId);
                renderMasterLoop();
            }
        });
    } else {
        // Fallback in web browser mode
        winMinBtn?.style.setProperty('display', 'none');
        winCloseBtn?.style.setProperty('display', 'none');
        winMaxBtn?.addEventListener('click', () => {
            DOM.fullscreenBtn?.click();
        });
    }
}

// ==================== APP BOOTSTRAP ====================
async function initApp() {
    console.log('🚀 Initializing EdmaCam Pro 3.0...');
    cacheDOMElements();
    setupEventListeners();
    setTheme(state.theme, false);
    await initStorageSystem();
    initTeleprompter();

    // Auto-initialize audio system and microphone (e.g. M13)
    try {
        await setupMicrophone();
    } catch (e) {
        console.warn('Initial setupMicrophone:', e);
    }

    await populateDevices();
    updateSystemStatus('STANDBY', false);

    // Initialize AI models in background (non-blocking)
    initMediaPipeSegmentation();
    initFaceDetector();

    // Auto-connect virtual camera stream for Filmora
    startVirtualCamera();

    // OS level plug/unplug listener for microphones & cameras
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', async () => {
            console.log('🔄 Dispositivo de audio/video modificado en Windows');
            await populateDevices();
        });
    }

    showToast('EdmaCam Pro 3.0 listo - 60 FPS sin lag');
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
