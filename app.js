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
    micGain: 100,
    micStudioMode: false,
    micGateEnabled: false,
    micGateThresholdDb: -45,
    micLimiterEnabled: true,
    micMono: false,
    micMonitorEnabled: false,
    micMonitorVolume: 60,
    micDelayMs: 0,
    phoneMicDelayMs: 120,       // used instead of micDelayMs while the phone is the camera
    phoneMicDelayAuto: true,    // follow the measured phone delay when the phone app reports it
    phoneVideoDelayMs: null,    // measured capture-to-screen delay, null when unknown
    phoneForceMjpeg: false,     // prefer classic MJPEG over H.264 for diagnostics / compatibility
    mobileCodec: null,          // 'h264' | 'mjpeg'
    activeIpCameraUrl: '',      // actual URL currently streaming (USB localhost vs Wi-Fi IP)
    micEqPreset: 'natural',
    micEqLow: 0,
    micEqMid: 0,
    micEqHigh: 0,
    micVoiceFx: 'none',
    micDuckingEnabled: false,
    micDuckingAmount: 65,
    activeMixProfileId: 'voice_lead',
    mixVoiceTargetCenter: 70,
    mixSysTargetCenter: 28,
    audioMixProfiles: [],
    micMonoNode: null,
    micGainNode: null,
    micHighPassFilter: null,
    micCompressorNode: null,
    micDeEsserFilter: null,
    micEqLowFilter: null,
    micEqMidFilter: null,
    micEqHighFilter: null,
    micPreGateAnalyser: null,
    micGateGainNode: null,
    micFxToneFilter: null,
    micFxDelayNode: null,
    micFxFeedbackGain: null,
    micFxWetGain: null,
    micDelayNode: null,
    micLimiterNode: null,
    micMonitorGainNode: null,
    audioAnalyser: null,
    soundboardGain: null,
    recAudioDestination: null,
    silentDummyGain: null,
    vuMeterAnimFrame: null,

    // System / External Audio (PC, Videos, Redes Sociales)
    isSystemAudioActive: false,
    userEnabledSystemAudio: false,
    systemLoopbackDispStream: null,
    systemAudioStream: null,
    systemAudioSourceNode: null,
    systemAudioGain: null,
    systemAudioOutput: null,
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
    emojiHeightScale: 1.0,
    emojiOffsetY: 0,
    emojiAutoTrack: true,
    emojiLipSync: true,
    lipSyncLevel: 0,
    faceCurrent: null,  // where the mask is drawn, in frame heights { x, y, size, angle }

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
    transformTarget: 'main', // 'main' | 'pip' | 'both'
    zoom: 1.0,
    flipH: false,
    flipV: false,
    rotation: 0,
    centerStageEnabled: false,
    centerStagePanX: 0,
    centerStagePanY: 0,
    pipZoom: 1.0,
    pipFlipH: false,
    pipFlipV: false,
    pipRotation: 0,

    // Background System
    bgMode: 'none', // Default 'none' for instantaneous 0-lag camera feed!
    blurAmount: 12,
    animatedBgType: 'cyberpunk', // 'cyberpunk', 'neon', 'bokeh', 'particles'
    activeBgPreset: 'office',
    chromaKeyColor: '#00ff00',
    chromaTolerance: 45,
    chromaSmoothness: 15,
    chromaBgType: 'preset:cyber',
    isPickingChroma: false,
    gradientColors: ['#6366f1', '#a855f7'],
    solidBgColor: '#0f172a',
    customBgImage: null,
    customBgIsVideo: false,
    customBgObjectUrl: null,
    customBgWidthScale: 1.0,
    customBgHeightScale: 1.0,
    customBgFitMode: 'cover',

    // Screen Ring Light, Guides & Annotation
    ringLightEnabled: false,
    ringLightColor: '#ffffff',
    ringLightIntensity: 85,
    ringLightSize: 90,
    socialSafeGuide: false,
    recCountdownEnabled: false,
    studioSoundVolume: 25,
    isRecCountingDown: false,
    comparingOriginal: false,
    screenDrawActive: false,

    // Person Glow / Border
    glowEnabled: false,
    glowColor: '#06b6d4',
    glowWidth: 4,

    // Beauty & Filters
    beautyLevel: 0, // 0 to 100
    beautyGlow: 0, // 0 to 100
    beautyWarmth: 0, // 0 to 100
    beautyPreset: 'natural',
    activeLUT: 'none',
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    vignette: 0,

    // Overlays & Camera PiP (Miniature)
    lowerThirdsActive: false,
    ltColor: '#6366f1',
    ltAnimation: 'none',
    watermarkActive: false,
    watermarkOpacity: 0.85,
    watermarkSize: 15,
    watermarkPosition: 'top-right',
    watermarkPosX: 90,
    watermarkPosY: 12,
    watermarkRemoveBg: true,
    watermarkRawImage: null,
    watermarkImage: null,
    cameraPipActive: false, // In-Canvas Camera Miniature
    pipSize: 28,            // 15% to 55%
    pipShape: 'rounded',    // 'rounded', 'circle', 'rectangle', 'square', 'vertical'
    cameraPipShapes: {},    // Legacy mirror { [cameraId]: pipShape }
    cameraPipStyles: {},    // { [cameraId]: { pipShape, pipSize, pipPosition, pipCustomPos, pipBorderColor, pipBorderMode, pipBorderWidth, pipVoiceReactive, pipVoiceStyle } }
    pipPosition: 'bottom-right', // 'bottom-right', 'bottom-left', 'top-right', 'top-left', 'center', 'custom'
    pipCustomPos: null,     // { normX, normY } in [0..1] when dragged
    pipBorderColor: '#6366f1',
    pipBorderMode: 'solid', // 'solid', 'argb', 'cyber', 'pulse', 'none'
    pipBorderWidth: 4,
    pipRainbowBorder: false,
    pipVoiceReactive: false,
    pipVoiceStyle: 'border',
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
    customStorageFolder: localStorage.getItem('edmacam_custom_storage_folder') || localStorage.getItem('studio_custom_storage_folder') || '',
    alwaysPromptSave: (localStorage.getItem('edmacam_always_prompt_save') ?? localStorage.getItem('studio_always_prompt_save')) === 'true',
    preferredPrimaryCameraId: '',
    preferredAudioDeviceId: '',
    hasSavedAudioPref: false,
    hasSavedCameraPref: false,

    // Gallery
    mediaItems: [],

    // Live Stream Output (DirectShow / Media Foundation 'edmacam PRO' device for external apps)
    isOutputStreamRunning: false,
    outputStreamEnabled: localStorage.getItem('edmacam_output_enabled') !== 'false',
    anyDriverReady: null,
    streamBridgeError: '',
    outputWs: null,
    outputLastSent: 0,
    outputLastSentSeq: -1,
    outputSending: false,
    outputSource: 'camera', // 'camera' (Solo cámara con fondos y filtros) | 'screen' (Lienzo completo / pantalla compartida)
    cameraFrameSeq: 0,
    lastRenderedCamSeq: -1,
    lastRecordedCamSeq: -1,
    visualStateRev: 0,
    segmentationSeq: 0,
    lastRenderedVisualRev: -1,
    lastRecordedVisualRev: -1,

    // Scene Controller
    scenes: [],
    activeSceneId: null,
    lastScreenSceneId: null,
    lastCameraSceneId: null,
    editingSceneId: null,
    sceneShowScreen: true,
    floatingSceneMenuEnabled: localStorage.getItem('edmacam_floating_scene_menu') === 'true',
    availableVideoInputs: [],
    discoveredIpCameras: [],
    multiCamEnabled: false,
    activeExtraCameras: [],
    screenCrop: { enabled: false, x: 0, y: 0, w: 1, h: 1 },
    screenCropDim: true
};

// Offscreen canvas for high-accuracy, zero-lag AI inference
const aiInputCanvas = document.createElement('canvas');
aiInputCanvas.width = 320;
aiInputCanvas.height = 180;
const aiInputCtx = aiInputCanvas.getContext('2d', { willReadFrequently: true });

// Square crop around the face that the face detector looks at (see faceTracker.js)
const faceTracker = window.FaceTracker.createTracker();
const faceInputCanvas = document.createElement('canvas');
faceInputCanvas.width = 192;
faceInputCanvas.height = 192;
const faceInputCtx = faceInputCanvas.getContext('2d', { willReadFrequently: true });

// Downscaled canvas for GPU-accelerated mask feathering & edge anti-aliasing (<0.1ms vs 25ms at 1080p)
const smoothMaskCanvas = document.createElement('canvas');
smoothMaskCanvas.width = 320;
smoothMaskCanvas.height = 180;
const smoothMaskCtx = smoothMaskCanvas.getContext('2d');
smoothMaskCtx.imageSmoothingEnabled = true;
smoothMaskCtx.imageSmoothingQuality = 'medium';

// Downscaled canvas for ultra-fast cinematic bokeh background blur
const fastBlurCanvas = document.createElement('canvas');
fastBlurCanvas.width = 320;
fastBlurCanvas.height = 180;
const fastBlurCtx = fastBlurCanvas.getContext('2d');
fastBlurCtx.imageSmoothingEnabled = true;
fastBlurCtx.imageSmoothingQuality = 'medium';

// Offscreen background-only canvas (subject erased prior to blur so no subject halo bleeds outward)
const blurBgOnlyCanvas = document.createElement('canvas');
blurBgOnlyCanvas.width = 320;
blurBgOnlyCanvas.height = 180;
const blurBgOnlyCtx = blurBgOnlyCanvas.getContext('2d');
blurBgOnlyCtx.imageSmoothingEnabled = true;
blurBgOnlyCtx.imageSmoothingQuality = 'medium';

// Tiny 48x27 fill canvas for instant opaque background inpainting behind erased subject (avoids heavy blur(20px))
const blurFillCanvas = document.createElement('canvas');
blurFillCanvas.width = 48;
blurFillCanvas.height = 27;
const blurFillCtx = blurFillCanvas.getContext('2d');
blurFillCtx.imageSmoothingEnabled = true;
blurFillCtx.imageSmoothingQuality = 'low';

// Downscaled canvas for CPU-based chroma key (much less pixels = much faster)
const chromaCanvas = document.createElement('canvas');
chromaCanvas.width = 640;
chromaCanvas.height = 360;

// Dedicated 720p hardware-downscaled buffer for edmacam PRO stream bridge
let output720Canvas = null;
let output720Ctx = null;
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

    // Tabs & Panels & Scene Controller
    DOM.dockTabBtns = document.querySelectorAll('.dock-tab-btn');
    DOM.panelSections = document.querySelectorAll('.panel-section');
    DOM.sceneControllerBar = document.getElementById('sceneControllerBar');
    DOM.sceneBarChips = document.getElementById('sceneBarChips');
    DOM.quickSaveSceneBtn = document.getElementById('quickSaveSceneBtn');
    DOM.quickUpdateSceneBtn = document.getElementById('quickUpdateSceneBtn');
    DOM.manageScenesBtn = document.getElementById('manageScenesBtn');
    DOM.toggleFloatingSceneMenuBtn = document.getElementById('toggleFloatingSceneMenuBtn');
    DOM.floatingSceneMenuToggle = document.getElementById('floatingSceneMenuToggle');
    DOM.sceneControllerList = document.getElementById('sceneControllerList');
    DOM.newSceneNameInput = document.getElementById('newSceneNameInput');
    DOM.saveNewSceneBtn = document.getElementById('saveNewSceneBtn');
    DOM.resetScenesBtn = document.getElementById('resetScenesBtn');

    // Background Controls
    DOM.bgModeSelect = document.getElementById('bgModeSelect');
    DOM.blurControls = document.getElementById('blurControls');
    DOM.blurSlider = document.getElementById('blurSlider');
    DOM.blurValBadge = document.getElementById('blurValBadge');
    DOM.animatedBgControls = document.getElementById('animatedBgControls');
    DOM.presetBgControls = document.getElementById('presetBgControls');
    DOM.chromaControls = document.getElementById('chromaControls');
    DOM.chromaKeyColor = document.getElementById('chromaKeyColor');
    DOM.chromaEyedropperBtn = document.getElementById('chromaEyedropperBtn');
    DOM.chromaBgSelect = document.getElementById('chromaBgSelect');
    DOM.chromaUploadBgBtn = document.getElementById('chromaUploadBgBtn');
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
    DOM.customBgSizeControls = document.getElementById('customBgSizeControls');
    DOM.customBgFitSelect = document.getElementById('customBgFitSelect');
    DOM.customBgWidthSlider = document.getElementById('customBgWidthSlider');
    DOM.customBgWidthBadge = document.getElementById('customBgWidthBadge');
    DOM.customBgHeightSlider = document.getElementById('customBgHeightSlider');
    DOM.customBgHeightBadge = document.getElementById('customBgHeightBadge');
    DOM.customBgFitFrameBtn = document.getElementById('customBgFitFrameBtn');
    DOM.customBgResetBtn = document.getElementById('customBgResetBtn');

    // Glow
    DOM.glowControlCard = document.getElementById('glowControlCard');
    DOM.glowControlSubtitle = document.getElementById('glowControlSubtitle');
    DOM.glowToggle = document.getElementById('glowToggle');
    DOM.glowOptions = document.getElementById('glowOptions');
    DOM.glowColor = document.getElementById('glowColor');
    DOM.glowWidth = document.getElementById('glowWidth');
    DOM.glowWidthBadge = document.getElementById('glowWidthBadge');

    // Filters & Beauty
    DOM.beautyPresetBtns = document.querySelectorAll('[data-beauty-preset]');
    DOM.beautySlider = document.getElementById('beautySlider');
    DOM.beautyValBadge = document.getElementById('beautyValBadge');
    DOM.beautyGlowSlider = document.getElementById('beautyGlowSlider');
    DOM.beautyGlowBadge = document.getElementById('beautyGlowBadge');
    DOM.beautyWarmthSlider = document.getElementById('beautyWarmthSlider');
    DOM.beautyWarmthBadge = document.getElementById('beautyWarmthBadge');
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
    DOM.compareOriginalBtn = document.getElementById('compareOriginalBtn');
    DOM.ringLightToggle = document.getElementById('ringLightToggle');
    DOM.ringLightControls = document.getElementById('ringLightControls');
    DOM.ringLightColor = document.getElementById('ringLightColor');
    DOM.ringLightPresetBtns = document.querySelectorAll('.ringlight-preset-btn');
    DOM.ringLightIntensitySlider = document.getElementById('ringLightIntensitySlider');
    DOM.ringLightIntensityBadge = document.getElementById('ringLightIntensityBadge');
    DOM.ringLightSizeSlider = document.getElementById('ringLightSizeSlider');
    DOM.ringLightSizeBadge = document.getElementById('ringLightSizeBadge');
    DOM.socialSafeGuideToggle = document.getElementById('socialSafeGuideToggle');
    DOM.socialSafeGuideOverlay = document.getElementById('socialSafeGuideOverlay');
    DOM.countdownOverlay = document.getElementById('countdownOverlay');
    DOM.countdownNumber = document.getElementById('countdownNumber');

    // Overlays
    DOM.lowerThirdsToggle = document.getElementById('lowerThirdsToggle');
    DOM.lowerThirdsInputs = document.getElementById('lowerThirdsInputs');
    DOM.ltNameInput = document.getElementById('ltNameInput');
    DOM.ltRoleInput = document.getElementById('ltRoleInput');
    DOM.ltSocialInput = document.getElementById('ltSocialInput');
    DOM.ltColorInput = document.getElementById('ltColorInput');
    DOM.ltColorSwatches = document.querySelectorAll('.lt-color-swatch');
    DOM.ltAnimSelect = document.getElementById('ltAnimSelect');
    DOM.watermarkToggle = document.getElementById('watermarkToggle');
    DOM.watermarkInputs = document.getElementById('watermarkInputs');
    DOM.watermarkFileInput = document.getElementById('watermarkFileInput');
    DOM.wmOpacitySlider = document.getElementById('wmOpacitySlider');
    DOM.wmOpacityBadge = document.getElementById('wmOpacityBadge');
    DOM.wmSizeSlider = document.getElementById('wmSizeSlider');
    DOM.wmSizeBadge = document.getElementById('wmSizeBadge');
    DOM.wmPositionSelect = document.getElementById('wmPositionSelect');
    DOM.wmCustomPosControls = document.getElementById('wmCustomPosControls');
    DOM.wmPosXSlider = document.getElementById('wmPosXSlider');
    DOM.wmPosXBadge = document.getElementById('wmPosXBadge');
    DOM.wmPosYSlider = document.getElementById('wmPosYSlider');
    DOM.wmPosYBadge = document.getElementById('wmPosYBadge');
    DOM.wmRemoveBgToggle = document.getElementById('wmRemoveBgToggle');

    // Camera Miniature (PiP) Controls
    DOM.pipToggle = document.getElementById('pipToggle');
    DOM.pipControls = document.getElementById('pipControls');
    DOM.pipSizeSlider = document.getElementById('pipSizeSlider');
    DOM.pipSizeBadge = document.getElementById('pipSizeBadge');
    DOM.pipShapeSelect = document.getElementById('pipShapeSelect');
    DOM.pipShapeCamHint = document.getElementById('pipShapeCamHint');
    DOM.pipPositionSelect = document.getElementById('pipPositionSelect');
    DOM.pipBorderColor = document.getElementById('pipBorderColor');
    DOM.pipRainbowBorderBtn = document.getElementById('pipRainbowBorderBtn');
    DOM.pipBorderModeBtns = document.querySelectorAll('.pip-border-mode-btn');
    DOM.pipBorderWidthSlider = document.getElementById('pipBorderWidthSlider');
    DOM.pipBorderWidthBadge = document.getElementById('pipBorderWidthBadge');
    DOM.pipBorderWidthGroup = document.getElementById('pipBorderWidthGroup');
    DOM.pipVoiceReactiveGroup = document.getElementById('pipVoiceReactiveGroup');
    DOM.pipVoiceReactiveToggle = document.getElementById('pipVoiceReactiveToggle');
    DOM.pipVoiceStyleGroup = document.getElementById('pipVoiceStyleGroup');
    DOM.pipVoiceStyleCards = document.querySelectorAll('#pipVoiceStyleGrid .voice-viz-card');
    DOM.dockMultiCamGroup = document.getElementById('dockMultiCamGroup');
    DOM.dockMultiCamSubtitle = document.getElementById('dockMultiCamSubtitle');
    DOM.multiCamToggle = document.getElementById('multiCamToggle');
    DOM.pipRecModeFullBtn = document.getElementById('pipRecModeFullBtn');
    DOM.pipRecModeCameraBtn = document.getElementById('pipRecModeCameraBtn');
    DOM.pipRecModeSeparateBtn = document.getElementById('pipRecModeSeparateBtn');
    DOM.nativePipBtn = document.getElementById('nativePipBtn');
    DOM.screenCropToggle = document.getElementById('screenCropToggle');
    DOM.screenCropDimToggle = document.getElementById('screenCropDimToggle');
    DOM.screenCropSubtitle = document.getElementById('screenCropSubtitle');
    DOM.screenCropActions = document.getElementById('screenCropActions');
    DOM.openScreenCropBtn = document.getElementById('openScreenCropBtn');
    DOM.hideTaskbarCropBtn = document.getElementById('hideTaskbarCropBtn');
    DOM.resetScreenCropBtn = document.getElementById('resetScreenCropBtn');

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
    DOM.emojiHeightSlider = document.getElementById('emojiHeightSlider');
    DOM.emojiHeightBadge = document.getElementById('emojiHeightBadge');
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
    DOM.mixProfileChips = document.querySelectorAll('.mix-profile-chip');
    DOM.mixProfileSelect = document.getElementById('mixProfileSelect');
    DOM.saveMixProfileBtn = document.getElementById('saveMixProfileBtn');
    DOM.addMixProfileBtn = document.getElementById('addMixProfileBtn');
    DOM.deleteMixProfileBtn = document.getElementById('deleteMixProfileBtn');
    DOM.mixBalanceModeTag = document.getElementById('mixBalanceModeTag');
    DOM.mixVoiceGuideText = document.getElementById('mixVoiceGuideText');
    DOM.mixVoicePctLabel = document.getElementById('mixVoicePctLabel');
    DOM.mixVoiceGuideZone = document.getElementById('mixVoiceGuideZone');
    DOM.mixVoiceBarFill = document.getElementById('mixVoiceBarFill');
    DOM.mixSysGuideText = document.getElementById('mixSysGuideText');
    DOM.mixSysPctLabel = document.getElementById('mixSysPctLabel');
    DOM.mixSysGuideZone = document.getElementById('mixSysGuideZone');
    DOM.mixSysBarFill = document.getElementById('mixSysBarFill');
    DOM.mixBalanceStatusBadge = document.getElementById('mixBalanceStatusBadge');
    DOM.mixVoiceTargetSlider = document.getElementById('mixVoiceTargetSlider');
    DOM.mixVoiceTargetBadge = document.getElementById('mixVoiceTargetBadge');
    DOM.mixSysTargetSlider = document.getElementById('mixSysTargetSlider');
    DOM.mixSysTargetBadge = document.getElementById('mixSysTargetBadge');
    DOM.tabVuGuideZone = document.getElementById('tabVuGuideZone');
    DOM.systemVuGuideZone = document.getElementById('systemVuGuideZone');

    DOM.micGainSlider = document.getElementById('micGainSlider');
    DOM.micGainBadge = document.getElementById('micGainBadge');
    DOM.micStudioToggle = document.getElementById('micStudioToggle');
    DOM.micGateToggle = document.getElementById('micGateToggle');
    DOM.micGateControls = document.getElementById('micGateControls');
    DOM.micGateThresholdSlider = document.getElementById('micGateThresholdSlider');
    DOM.micGateThresholdBadge = document.getElementById('micGateThresholdBadge');
    DOM.micGateStatusDot = document.getElementById('micGateStatusDot');
    DOM.micLimiterToggle = document.getElementById('micLimiterToggle');
    DOM.micMonoToggle = document.getElementById('micMonoToggle');
    DOM.micMonitorToggle = document.getElementById('micMonitorToggle');
    DOM.micMonitorControls = document.getElementById('micMonitorControls');
    DOM.micMonitorVolSlider = document.getElementById('micMonitorVolSlider');
    DOM.micMonitorVolBadge = document.getElementById('micMonitorVolBadge');
    DOM.micDelaySlider = document.getElementById('micDelaySlider');
    DOM.micDelayBadge = document.getElementById('micDelayBadge');
    DOM.phoneMicDelayAutoToggle = document.getElementById('phoneMicDelayAutoToggle');
    DOM.phoneMicDelayStatus = document.getElementById('phoneMicDelayStatus');
    DOM.micEqPresetBtns = document.querySelectorAll('.eq-preset-btn');
    DOM.micEqLowSlider = document.getElementById('micEqLowSlider');
    DOM.micEqLowBadge = document.getElementById('micEqLowBadge');
    DOM.micEqMidSlider = document.getElementById('micEqMidSlider');
    DOM.micEqMidBadge = document.getElementById('micEqMidBadge');
    DOM.micEqHighSlider = document.getElementById('micEqHighSlider');
    DOM.micEqHighBadge = document.getElementById('micEqHighBadge');
    DOM.micVoiceFxSelect = document.getElementById('micVoiceFxSelect');
    DOM.micDuckingToggle = document.getElementById('micDuckingToggle');
    DOM.micDuckingControls = document.getElementById('micDuckingControls');
    DOM.micDuckingAmountSlider = document.getElementById('micDuckingAmountSlider');
    DOM.micDuckingAmountBadge = document.getElementById('micDuckingAmountBadge');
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
    DOM.tabAudioSection = document.getElementById('tab-audio');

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
    DOM.streamOutTopBadge = document.getElementById('streamOutTopBadge');
    DOM.streamOutTopDot = document.getElementById('streamOutTopDot');
    DOM.streamOutTopText = document.getElementById('streamOutTopText');
    DOM.streamSourceCameraBtn = document.getElementById('streamSourceCameraBtn');
    DOM.streamSourceScreenBtn = document.getElementById('streamSourceScreenBtn');
    DOM.ipCamControls = document.getElementById('ipCamControls');
    DOM.ipCamUrlInput = document.getElementById('ipCamUrlInput');
    DOM.connectIpCamBtn = document.getElementById('connectIpCamBtn');
    DOM.phoneForceMjpegToggle = document.getElementById('phoneForceMjpegToggle');
    DOM.phoneCodecStatus = document.getElementById('phoneCodecStatus');
    DOM.resQualitySelect = document.getElementById('resQualitySelect');
    DOM.hudResTag = document.getElementById('hudResTag');
    DOM.transformTargetMainBtn = document.getElementById('transformTargetMainBtn');
    DOM.transformTargetPipBtn = document.getElementById('transformTargetPipBtn');
    DOM.transformTargetBothBtn = document.getElementById('transformTargetBothBtn');
    DOM.zoomSlider = document.getElementById('zoomSlider');
    DOM.zoomValBadge = document.getElementById('zoomValBadge');
    DOM.flipHBtn = document.getElementById('flipHBtn');
    DOM.flipVBtn = document.getElementById('flipVBtn');
    DOM.rotationSlider = document.getElementById('rotationSlider');
    DOM.rotValBadge = document.getElementById('rotValBadge');
    DOM.centerStageToggle = document.getElementById('centerStageToggle');
    DOM.recCountdownToggle = document.getElementById('recCountdownToggle');
    DOM.studioSoundVolSlider = document.getElementById('studioSoundVolSlider');
    DOM.studioSoundVolBadge = document.getElementById('studioSoundVolBadge');
    DOM.hwSensorCard = document.getElementById('hwSensorCard');
    DOM.hwSensorHint = document.getElementById('hwSensorHint');
    DOM.hwSensorList = document.getElementById('hwSensorList');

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
    DOM.quickScreenDrawBtn = document.getElementById('quickScreenDrawBtn');
    DOM.quickGalleryBtn = document.getElementById('quickGalleryBtn');

    // Gallery Drawer & Modals
    DOM.galleryDrawer = document.getElementById('galleryDrawer');
    DOM.galleryGrid = document.getElementById('galleryGrid');
    DOM.galleryEmptyState = document.getElementById('galleryEmptyState');
    DOM.galleryCountBadge = document.getElementById('galleryCountBadge');
    DOM.galleryRefreshBtn = document.getElementById('galleryRefreshBtn');
    DOM.galleryRepairAllBtn = document.getElementById('galleryRepairAllBtn');
    DOM.galleryRepairBtnText = document.getElementById('galleryRepairBtnText');
    DOM.clearGalleryBtn = document.getElementById('clearGalleryBtn');
    DOM.closeGalleryBtn = document.getElementById('closeGalleryBtn');
    DOM.galleryPreviewModal = document.getElementById('galleryPreviewModal');
    DOM.galleryPreviewTitle = document.getElementById('galleryPreviewTitle');
    DOM.galleryPreviewBody = document.getElementById('galleryPreviewBody');
    DOM.closeGalleryPreviewBtn = document.getElementById('closeGalleryPreviewBtn');
    DOM.shortcutsModal = document.getElementById('shortcutsModal');
    DOM.closeShortcutsBtn = document.getElementById('closeShortcutsBtn');
    DOM.studioToast = document.getElementById('studioToast');
    DOM.toastMessage = document.getElementById('toastMessage');

    // Scene Editor Modal Controls
    DOM.sceneEditorModal = document.getElementById('sceneEditorModal');
    DOM.sceneEdModalTitle = document.getElementById('sceneEdModalTitle');
    DOM.closeSceneEdBtn = document.getElementById('closeSceneEdBtn');
    DOM.sceneEdNameInput = document.getElementById('sceneEdNameInput');
    DOM.sceneEdRatioSelect = document.getElementById('sceneEdRatioSelect');
    DOM.sceneEdBgModeSelect = document.getElementById('sceneEdBgModeSelect');
    DOM.sceneEdScreenToggle = document.getElementById('sceneEdScreenToggle');
    DOM.sceneEdPrimaryCamSelect = document.getElementById('sceneEdPrimaryCamSelect');
    DOM.sceneEdPipToggle = document.getElementById('sceneEdPipToggle');
    DOM.sceneEdPipOptions = document.getElementById('sceneEdPipOptions');
    DOM.sceneEdPipShapeSelect = document.getElementById('sceneEdPipShapeSelect');
    DOM.sceneEdPipPosSelect = document.getElementById('sceneEdPipPosSelect');
    DOM.sceneEdPipSizeSlider = document.getElementById('sceneEdPipSizeSlider');
    DOM.sceneEdPipSizeBadge = document.getElementById('sceneEdPipSizeBadge');
    DOM.sceneEdPipBorderSelect = document.getElementById('sceneEdPipBorderSelect');
    DOM.sceneEdPipBorderColor = document.getElementById('sceneEdPipBorderColor');
    DOM.sceneEdPipBorderColorHex = document.getElementById('sceneEdPipBorderColorHex');
    DOM.sceneEdPipBorderWidthGroup = document.getElementById('sceneEdPipBorderWidthGroup');
    DOM.sceneEdPipBorderWidthSlider = document.getElementById('sceneEdPipBorderWidthSlider');
    DOM.sceneEdPipBorderWidthBadge = document.getElementById('sceneEdPipBorderWidthBadge');
    DOM.sceneEdPipVoiceToggle = document.getElementById('sceneEdPipVoiceToggle');
    DOM.sceneEdPipVoiceStyleGroup = document.getElementById('sceneEdPipVoiceStyleGroup');
    DOM.sceneEdPipVoiceStyleSelect = document.getElementById('sceneEdPipVoiceStyleSelect');
    DOM.sceneEdMultiCamToggle = document.getElementById('sceneEdMultiCamToggle');
    DOM.sceneEdMultiCamOptions = document.getElementById('sceneEdMultiCamOptions');
    DOM.sceneEdAvailableCamsBadge = document.getElementById('sceneEdAvailableCamsBadge');
    DOM.sceneEdRefreshCamsBtn = document.getElementById('sceneEdRefreshCamsBtn');
    DOM.sceneEdAddExtraCamBtn = document.getElementById('sceneEdAddExtraCamBtn');
    DOM.sceneEdExtraCamsHint = document.getElementById('sceneEdExtraCamsHint');
    DOM.sceneEdCustomIpInput = document.getElementById('sceneEdCustomIpInput');
    DOM.sceneEdAddIpCamBtn = document.getElementById('sceneEdAddIpCamBtn');
    DOM.sceneEdExtraCamsList = document.getElementById('sceneEdExtraCamsList');
    DOM.sceneEdCancelBtn = document.getElementById('sceneEdCancelBtn');
    DOM.sceneEdSaveBtn = document.getElementById('sceneEdSaveBtn');
    DOM.sceneEdSaveLabel = document.getElementById('sceneEdSaveLabel');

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

// ==================== VOICE DELAY (LIP SYNC) ====================
// The phone's picture arrives later than the PC microphone, so its delay is kept apart from
// the one used with normal webcams.
const PHONE_DELAY_SAMPLES = 45;
const PHONE_DELAY_MIN_CHANGE_MS = 20;
const PHONE_DELAY_MIN_CHANGE_RECORDING_MS = 60; // moving the delay is audible, so avoid it mid-recording
let phoneDelaySamples = [];

function isPhoneDelayAutomatic() {
    return Boolean(state.isIpCamera && state.phoneMicDelayAuto && state.phoneVideoDelayMs !== null);
}

function getEffectiveMicDelayMs() {
    if (!state.isIpCamera) return Number(state.micDelayMs) || 0;
    return isPhoneDelayAutomatic() ? state.phoneVideoDelayMs : (Number(state.phoneMicDelayMs) || 0);
}

function syncMicDelayUI() {
    const ms = Math.round(getEffectiveMicDelayMs());
    if (DOM.micDelaySlider) DOM.micDelaySlider.value = String(ms);
    if (DOM.micDelayBadge) DOM.micDelayBadge.textContent = isPhoneDelayAutomatic() ? `${ms} ms (auto)` : `${ms} ms`;
    if (DOM.phoneMicDelayAutoToggle) DOM.phoneMicDelayAutoToggle.checked = state.phoneMicDelayAuto;
    if (DOM.phoneMicDelayStatus) {
        DOM.phoneMicDelayStatus.textContent = (state.isIpCamera && state.phoneVideoDelayMs === null)
            ? 'Sin medición: actualiza la app del teléfono a la 1.7 o ajusta el valor a mano'
            : 'Mide el retraso de la cámara del teléfono y ajusta tu voz sola';
    }
}

function syncPhoneCodecUI() {
    if (DOM.phoneForceMjpegToggle) DOM.phoneForceMjpegToggle.checked = Boolean(state.phoneForceMjpeg);
    if (!DOM.phoneCodecStatus) return;
    if (state.isIpCamera && state.isCameraRunning && state.mobileCodec === 'h264') {
        DOM.phoneCodecStatus.textContent = 'Activo: H.264 (hardware) — activa esto para cambiar a MJPEG';
    } else if (state.isIpCamera && state.isCameraRunning && state.mobileCodec === 'mjpeg') {
        DOM.phoneCodecStatus.textContent = state.phoneForceMjpeg
            ? 'Activo: MJPEG (modo compatible forzado)'
            : (phoneH264Disabled
                ? 'Activo: MJPEG (respaldo tras fallo de H.264 en este PC)'
                : 'Activo: MJPEG (compatible)');
    } else if (state.phoneForceMjpeg) {
        DOM.phoneCodecStatus.textContent = 'Modo compatible activo: se usará MJPEG al conectar';
    } else {
        DOM.phoneCodecStatus.textContent = 'Si hay lag o desfase con H.264, actívalo para usar MJPEG';
    }
}

function resetPhoneVideoDelay() {
    phoneDelaySamples = [];
    state.phoneVideoDelayMs = null;
    syncMicDelayUI();
    applyMicProcessingSettings();
}

/** Call when a phone frame has just been drawn. */
function trackPhoneVideoDelay(captureEpochMs) {
    if (!Number.isFinite(captureEpochMs)) return;
    const delay = Date.now() - captureEpochMs;
    if (delay < 0 || delay > 2000) return;
    phoneDelaySamples.push(delay);
    if (phoneDelaySamples.length < PHONE_DELAY_SAMPLES) return;
    const median = phoneDelaySamples.sort((a, b) => a - b)[PHONE_DELAY_SAMPLES >> 1];
    phoneDelaySamples = [];

    // The microphone has its own small capture delay, which already covers part of the gap
    const micLatencyMs = (Number(state.micStream?.getAudioTracks?.()[0]?.getSettings?.().latency) || 0.01) * 1000;
    const next = Math.max(0, Math.min(450, Math.round(median - micLatencyMs)));
    const minChange = state.isRecording ? PHONE_DELAY_MIN_CHANGE_RECORDING_MS : PHONE_DELAY_MIN_CHANGE_MS;
    if (state.phoneVideoDelayMs !== null && Math.abs(next - state.phoneVideoDelayMs) < minChange) return;
    state.phoneVideoDelayMs = next;
    syncMicDelayUI();
    applyMicProcessingSettings();
}

function applyMicProcessingSettings() {
    if (!state.audioCtx) return;
    const now = state.audioCtx.currentTime;
    const gainVal = Math.max(0, Math.min(2.5, (Number(state.micGain ?? 100) || 0) / 100));
    if (state.micGainNode) {
        state.micGainNode.gain.setTargetAtTime(gainVal, now, 0.02);
    }
    if (state.micMonoNode) {
        try {
            state.micMonoNode.channelCount = state.micMono ? 1 : 2;
            state.micMonoNode.channelCountMode = state.micMono ? 'explicit' : 'max';
            state.micMonoNode.channelInterpretation = 'speakers';
        } catch (_) {}
    }
    if (state.micHighPassFilter) {
        state.micHighPassFilter.type = state.micStudioMode ? 'highpass' : 'allpass';
        state.micHighPassFilter.frequency.setValueAtTime(85, now);
    }
    if (state.micCompressorNode) {
        if (state.micStudioMode) {
            state.micCompressorNode.threshold.setTargetAtTime(-22, now, 0.02);
            state.micCompressorNode.knee.setTargetAtTime(12, now, 0.02);
            state.micCompressorNode.ratio.setTargetAtTime(4, now, 0.02);
            state.micCompressorNode.attack.setTargetAtTime(0.004, now, 0.02);
            state.micCompressorNode.release.setTargetAtTime(0.18, now, 0.02);
        } else {
            state.micCompressorNode.threshold.setTargetAtTime(0, now, 0.02);
            state.micCompressorNode.ratio.setTargetAtTime(1, now, 0.02);
        }
    }
    if (state.micDeEsserFilter) {
        state.micDeEsserFilter.type = 'peaking';
        state.micDeEsserFilter.frequency.setValueAtTime(6800, now);
        state.micDeEsserFilter.Q.setValueAtTime(2.0, now);
        state.micDeEsserFilter.gain.setTargetAtTime(state.micLimiterEnabled ? -4.5 : 0, now, 0.02);
    }
    if (state.micEqLowFilter) {
        state.micEqLowFilter.gain.setTargetAtTime(Number(state.micEqLow) || 0, now, 0.02);
    }
    if (state.micEqMidFilter) {
        state.micEqMidFilter.gain.setTargetAtTime(Number(state.micEqMid) || 0, now, 0.02);
    }
    if (state.micEqHighFilter) {
        state.micEqHighFilter.gain.setTargetAtTime(Number(state.micEqHigh) || 0, now, 0.02);
    }
    if (state.micGateGainNode && !state.micGateEnabled) {
        state.micGateGainNode.gain.setTargetAtTime(1.0, now, 0.02);
    }
    if (state.micFxToneFilter && state.micFxDelayNode && state.micFxFeedbackGain && state.micFxWetGain) {
        const fx = state.micVoiceFx || 'none';
        if (fx === 'phone') {
            state.micFxToneFilter.type = 'bandpass';
            state.micFxToneFilter.frequency.setValueAtTime(1250, now);
            state.micFxToneFilter.Q.setValueAtTime(1.6, now);
            state.micFxWetGain.gain.setTargetAtTime(0, now, 0.02);
            state.micFxFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
        } else if (fx === 'radio') {
            state.micFxToneFilter.type = 'bandpass';
            state.micFxToneFilter.frequency.setValueAtTime(1650, now);
            state.micFxToneFilter.Q.setValueAtTime(0.65, now);
            state.micFxWetGain.gain.setTargetAtTime(0, now, 0.02);
            state.micFxFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
        } else if (fx === 'room') {
            state.micFxToneFilter.type = 'allpass';
            state.micFxDelayNode.delayTime.setValueAtTime(0.065, now);
            state.micFxFeedbackGain.gain.setTargetAtTime(0.24, now, 0.02);
            state.micFxWetGain.gain.setTargetAtTime(0.30, now, 0.02);
        } else if (fx === 'stadium') {
            state.micFxToneFilter.type = 'allpass';
            state.micFxDelayNode.delayTime.setValueAtTime(0.24, now);
            state.micFxFeedbackGain.gain.setTargetAtTime(0.42, now, 0.02);
            state.micFxWetGain.gain.setTargetAtTime(0.45, now, 0.02);
        } else {
            state.micFxToneFilter.type = 'allpass';
            state.micFxFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
            state.micFxWetGain.gain.setTargetAtTime(0, now, 0.02);
        }
    }
    if (state.micDelayNode) {
        const delaySec = Math.max(0, Math.min(0.45, getEffectiveMicDelayMs() / 1000));
        state.micDelayNode.delayTime.setTargetAtTime(delaySec, now, 0.015);
    }
    if (state.micLimiterNode) {
        if (state.micLimiterEnabled) {
            state.micLimiterNode.threshold.setTargetAtTime(-1.5, now, 0.02);
            state.micLimiterNode.knee.setTargetAtTime(0, now, 0.02);
            state.micLimiterNode.ratio.setTargetAtTime(20, now, 0.02);
            state.micLimiterNode.attack.setTargetAtTime(0.001, now, 0.02);
            state.micLimiterNode.release.setTargetAtTime(0.06, now, 0.02);
        } else {
            state.micLimiterNode.threshold.setTargetAtTime(0, now, 0.02);
            state.micLimiterNode.ratio.setTargetAtTime(1, now, 0.02);
        }
    }
    if (state.micMonitorGainNode) {
        const monitorBlockedByLoopback = Boolean(state.isRecording && state.isSystemAudioActive);
        const monGain = (state.micMonitorEnabled && !monitorBlockedByLoopback)
            ? Math.max(0, Math.min(1, (Number(state.micMonitorVolume ?? 60) || 0) / 100))
            : 0;
        state.micMonitorGainNode.gain.setTargetAtTime(monGain, now, 0.015);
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
        [
            state.micMonoNode, state.micHighPassFilter, state.micCompressorNode,
            state.micDeEsserFilter, state.micEqLowFilter, state.micEqMidFilter,
            state.micEqHighFilter, state.micGainNode, state.micGateGainNode,
            state.micFxToneFilter, state.micFxDelayNode, state.micFxFeedbackGain,
            state.micFxWetGain, state.micDelayNode, state.micLimiterNode,
            state.micMonitorGainNode
        ].forEach((node) => {
            if (node) { try { node.disconnect(); } catch (_) {} }
        });

        state.micSourceNode = state.audioCtx.createMediaStreamSource(stream);
        state.micMonoNode = state.audioCtx.createGain();
        state.micHighPassFilter = state.audioCtx.createBiquadFilter();
        state.micHighPassFilter.frequency.value = 85;
        state.micHighPassFilter.Q.value = 0.7;

        state.micCompressorNode = state.audioCtx.createDynamicsCompressor();
        state.micDeEsserFilter = state.audioCtx.createBiquadFilter();

        state.micEqLowFilter = state.audioCtx.createBiquadFilter();
        state.micEqLowFilter.type = 'lowshelf';
        state.micEqLowFilter.frequency.value = 160;

        state.micEqMidFilter = state.audioCtx.createBiquadFilter();
        state.micEqMidFilter.type = 'peaking';
        state.micEqMidFilter.frequency.value = 1200;
        state.micEqMidFilter.Q.value = 0.9;

        state.micEqHighFilter = state.audioCtx.createBiquadFilter();
        state.micEqHighFilter.type = 'highshelf';
        state.micEqHighFilter.frequency.value = 5500;

        state.micGainNode = state.audioCtx.createGain();

        if (!state.micPreGateAnalyser) {
            state.micPreGateAnalyser = state.audioCtx.createAnalyser();
            state.micPreGateAnalyser.fftSize = 256;
            state.micPreGateAnalyser.smoothingTimeConstant = 0.25;
        }

        state.micGateGainNode = state.audioCtx.createGain();
        state.micFxToneFilter = state.audioCtx.createBiquadFilter();
        state.micFxDelayNode = state.audioCtx.createDelay(0.5);
        state.micFxFeedbackGain = state.audioCtx.createGain();
        state.micFxWetGain = state.audioCtx.createGain();
        state.micDelayNode = state.audioCtx.createDelay(0.5);
        state.micLimiterNode = state.audioCtx.createDynamicsCompressor();
        state.micMonitorGainNode = state.audioCtx.createGain();

        applyMicProcessingSettings();

        if (!state.audioAnalyser) {
            state.audioAnalyser = state.audioCtx.createAnalyser();
            state.audioAnalyser.fftSize = 256;
            state.audioAnalyser.smoothingTimeConstant = 0.25;
        }

        // Pre-gate vocal processing chain
        state.micSourceNode.connect(state.micMonoNode);
        state.micMonoNode.connect(state.micHighPassFilter);
        state.micHighPassFilter.connect(state.micCompressorNode);
        state.micCompressorNode.connect(state.micDeEsserFilter);
        state.micDeEsserFilter.connect(state.micEqLowFilter);
        state.micEqLowFilter.connect(state.micEqMidFilter);
        state.micEqMidFilter.connect(state.micEqHighFilter);
        state.micEqHighFilter.connect(state.micGainNode);

        // Pre-gate analyser tap drives Noise Gate & Auto-Ducking without locking closed
        state.micGainNode.connect(state.micPreGateAnalyser);

        // Gate -> Tone FX -> Dry + Wet Echo -> Sync Delay -> Anti-Clip Limiter
        state.micGainNode.connect(state.micGateGainNode);
        state.micGateGainNode.connect(state.micFxToneFilter);
        state.micFxToneFilter.connect(state.micDelayNode);
        state.micFxToneFilter.connect(state.micFxDelayNode);
        state.micFxDelayNode.connect(state.micFxFeedbackGain);
        state.micFxFeedbackGain.connect(state.micFxDelayNode);
        state.micFxDelayNode.connect(state.micFxWetGain);
        state.micFxWetGain.connect(state.micDelayNode);
        state.micDelayNode.connect(state.micLimiterNode);

        // Final processed outputs
        state.micLimiterNode.connect(state.audioAnalyser);

        if (!state.recAudioDestination) {
            state.recAudioDestination = state.audioCtx.createMediaStreamDestination();
            if (state.soundboardGain) state.soundboardGain.connect(state.recAudioDestination);
        }
        state.micLimiterNode.connect(state.recAudioDestination);

        state.micLimiterNode.connect(state.micMonitorGainNode);
        state.micMonitorGainNode.connect(state.audioCtx.destination);

        // Clave Web Audio: Crear nodo de bombeo a destino con ganancia 0.0 para que Chromium
        // procese las muestras del micrófono de forma continua hacia los analizadores sin sonar en los parlantes
        if (!state.silentDummyGain) {
            state.silentDummyGain = state.audioCtx.createGain();
            state.silentDummyGain.gain.value = 0.0;
            state.silentDummyGain.connect(state.audioCtx.destination);
        }
        state.micLimiterNode.connect(state.silentDummyGain);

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
// The recording volume goes up to 400%, so a peak limiter follows it to keep loud videos from clipping.
const SYSTEM_LIMITER_THRESHOLD_DB = -3;
const SYSTEM_LIMITER_RATIO = 20;

/** Builds gain -> limiter -> output once; `systemAudioOutput` is the PC sound exactly as it is recorded. */
function ensureSystemAudioChain() {
    if (state.systemAudioGain) return;
    const ctx = state.audioCtx;
    state.systemAudioGain = ctx.createGain();

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = SYSTEM_LIMITER_THRESHOLD_DB;
    limiter.knee.value = 0;
    limiter.ratio.value = SYSTEM_LIMITER_RATIO;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.15;

    // DynamicsCompressorNode always adds makeup gain (0.6 of the full-range reduction); undo it so
    // sound below the threshold keeps the level chosen on the slider.
    const makeupDb = -SYSTEM_LIMITER_THRESHOLD_DB * (1 - 1 / SYSTEM_LIMITER_RATIO) * 0.6;
    state.systemAudioOutput = ctx.createGain();
    state.systemAudioOutput.gain.value = Math.pow(10, -makeupDb / 20);

    state.systemAudioGain.connect(limiter);
    limiter.connect(state.systemAudioOutput);
}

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

        ensureSystemAudioChain();
        state.systemAudioGain.gain.setValueAtTime((state.systemAudioVolume / 100), state.audioCtx.currentTime);
        state.systemAudioSourceNode.connect(state.systemAudioGain);

        // Mezclar con el micrófono en el destino maestro de grabación
        if (!state.recAudioDestination) {
            state.recAudioDestination = state.audioCtx.createMediaStreamDestination();
        }
        state.systemAudioOutput.connect(state.recAudioDestination);

        // Analizador dedicado para la barra de nivel del audio del PC / videos
        if (!state.systemAudioAnalyser) {
            state.systemAudioAnalyser = state.audioCtx.createAnalyser();
            state.systemAudioAnalyser.fftSize = 256;
            state.systemAudioAnalyser.smoothingTimeConstant = 0.25;
        }
        state.systemAudioOutput.connect(state.systemAudioAnalyser);

        // Bombeo continuo en segundo plano a ganancia 0 para mantener despierto el reloj PCM de HDMI/AMD
        if (!state.silentDummyGain) {
            state.silentDummyGain = state.audioCtx.createGain();
            state.silentDummyGain.gain.value = 0.0;
            state.silentDummyGain.connect(state.audioCtx.destination);
        }
        state.systemAudioOutput.connect(state.silentDummyGain);

        state.isSystemAudioActive = true;
        if (DOM.systemAudioToggle) DOM.systemAudioToggle.checked = true;
        if (DOM.systemAudioControls) DOM.systemAudioControls.style.display = 'flex';
        applyMicProcessingSettings();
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
            const screenTracks = state.screenStream.getAudioTracks().filter(t => t.readyState === 'live');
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
        try {
            const sharedScreenTracks = new Set(state.screenStream ? state.screenStream.getAudioTracks() : []);
            state.systemAudioStream.getTracks().forEach((t) => {
                if (!sharedScreenTracks.has(t)) t.stop();
            });
        } catch (_) {}
        state.systemAudioStream = null;
    }
    if (state.systemAudioSourceNode) {
        try { state.systemAudioSourceNode.disconnect(); } catch (_) {}
        state.systemAudioSourceNode = null;
    }
    state.isSystemAudioActive = false;
    applyMicProcessingSettings();
    if (DOM.systemVuBarFill) DOM.systemVuBarFill.style.width = '0%';
    if (DOM.systemVuLevelText) DOM.systemVuLevelText.textContent = '0%';
    if (!silent) showToast('Audio del sistema desactivado');
}

// Below this level the loopback is treated as silent; digital silence is exactly 0.
const SYSTEM_AUDIO_SIGNAL_FLOOR = 0.0005;
// Keep showing "signal" through short gaps between words or songs.
const SYSTEM_AUDIO_SILENCE_HOLD_MS = 1200;
let systemAudioMeterBuf = null;
let systemAudioLastSignalAt = -Infinity;

/** True only while the running recorder holds the live track that carries the PC sound. */
function isSystemAudioReachingRecorder() {
    if (state.mediaRecorder?.state !== 'recording') return false;
    const mixTrack = state.recAudioDestination?.stream.getAudioTracks()[0];
    return Boolean(mixTrack?.readyState === 'live' && state.mediaRecorder.stream.getTracks().includes(mixTrack));
}

/**
 * PC sound as it enters the recording mix (after volume and ducking), for the floating menu.
 * status: 'off' | 'lost' | 'zero' (volume at 0) | 'silent' | 'signal'
 */
function readSystemAudioMeter(now) {
    const result = { status: 'off', level: 0, recording: false };
    if (!state.isSystemAudioActive) return result;

    const recorderRunning = state.mediaRecorder?.state === 'recording';
    const reachesRecorder = isSystemAudioReachingRecorder();
    const captureAlive = Boolean(
        state.systemAudioSourceNode
        && state.systemAudioAnalyser
        && state.audioCtx?.state === 'running'
        && state.systemAudioStream?.getAudioTracks()[0]?.readyState === 'live'
    );
    if (!captureAlive || (recorderRunning && !reachesRecorder)) {
        result.status = 'lost';
        return result;
    }
    result.recording = reachesRecorder;
    if (Number(state.systemAudioVolume) === 0) {
        result.status = 'zero';
        return result;
    }

    if (!systemAudioMeterBuf || systemAudioMeterBuf.length !== state.systemAudioAnalyser.fftSize) {
        systemAudioMeterBuf = new Float32Array(state.systemAudioAnalyser.fftSize);
    }
    state.systemAudioAnalyser.getFloatTimeDomainData(systemAudioMeterBuf);
    let sumSquares = 0;
    let peak = 0;
    for (let i = 0; i < systemAudioMeterBuf.length; i++) {
        const sample = systemAudioMeterBuf[i];
        peak = Math.max(peak, Math.abs(sample));
        sumSquares += sample * sample;
    }
    if (peak > SYSTEM_AUDIO_SIGNAL_FLOOR) {
        systemAudioLastSignalAt = now;
        const energy = (Math.sqrt(sumSquares / systemAudioMeterBuf.length) * 0.7) + (peak * 0.3);
        result.level = Math.min(100, Math.round(Math.pow(energy * 3.0, 0.72) * 100));
    }
    result.status = (now - systemAudioLastSignalAt) <= SYSTEM_AUDIO_SILENCE_HOLD_MS ? 'signal' : 'silent';
    return result;
}

let micDspIntervalId = null;
let micPreGateBuf = null;
let micVuTimeBuf = null;

function startVUMeterLoop() {
    if (!state.audioAnalyser && !state.systemAudioAnalyser) return;
    const timeData = new Uint8Array(state.audioAnalyser ? state.audioAnalyser.fftSize : 256);
    const sysTimeData = new Uint8Array(256);
    micVuTimeBuf = timeData;
    if (!micPreGateBuf || micPreGateBuf.length !== (state.micPreGateAnalyser ? state.micPreGateAnalyser.fftSize : 256)) {
        micPreGateBuf = new Uint8Array(state.micPreGateAnalyser ? state.micPreGateAnalyser.fftSize : 256);
    }

    let lastDomUpdate = 0;
    let lastMicText = '';
    let lastMicWidth = '';
    let lastSysText = '';
    let lastSysWidth = '';
    let lastGateOpen = null;
    let gateLastOpenAt = 0;
    let lastVoiceActiveAt = 0;
    let lastDuckActive = null;
    let lastMixBadgeAt = 0;
    let lastMixBadgeText = '';
    let lastMixVoiceW = '';
    let lastMixSysW = '';
    let heldMicPeakPct = 0;
    let heldMicPeakAt = 0;
    let heldSysPeakPct = 0;
    let heldSysPeakAt = 0;

    let lastFloatMicSendAt = 0;
    let lastFloatMicSentLevel = -1;
    let lastFloatMicSentMuted = null;
    let lastFloatMicSentActive = null;
    let lastFloatSysReadAt = 0;
    let lastFloatSysSentAt = 0;
    let lastFloatSysSentKey = '';

    // Background-safe DSP loop (25ms interval): NEVER freezes when main window is minimized/occluded during PiP+Desktop recording
    if (micDspIntervalId) clearInterval(micDspIntervalId);
    micDspIntervalId = setInterval(() => {
        const now = performance.now();
        if (state.audioCtx && state.audioCtx.state === 'suspended') {
            state.audioCtx.resume().catch(() => {});
        }

        // Read audio analyser only when an animated voice feature or visible floating scene bar needs it
        const needsMicTelemetry = Boolean(state.pipVoiceReactive || state.emojiMaskActive || state.floatingSceneMenuEnabled);
        let liveMicPercent = 0;
        const hasLiveMic = Boolean(state.micStream && !state.isMicMuted && state.audioAnalyser);
        if (!needsMicTelemetry || !hasLiveMic) {
            state.lipSyncLevel = 0;
        } else {
            state.audioAnalyser.getByteTimeDomainData(micVuTimeBuf);
            let sumSquares = 0;
            let peak = 0;
            for (let i = 0; i < micVuTimeBuf.length; i++) {
                const sample = (micVuTimeBuf[i] - 128) / 128;
                const abs = Math.abs(sample);
                if (abs > peak) peak = abs;
                sumSquares += sample * sample;
            }
            const rms = Math.sqrt(sumSquares / micVuTimeBuf.length);
            let rawLip = 0;
            if (peak > 0.005) {
                const energy = (rms * 0.7) + (peak * 0.3);
                liveMicPercent = Math.min(100, Math.round(Math.pow(energy * 3.0, 0.72) * 100));
                if (liveMicPercent > 2) {
                    rawLip = Math.min(1, Math.pow(liveMicPercent / 48, 0.72));
                }
            }
            if (state.pipVoiceReactive || state.emojiMaskActive) {
                const smoothFactor = rawLip > state.lipSyncLevel ? 0.65 : 0.35;
                state.lipSyncLevel = state.lipSyncLevel * (1 - smoothFactor) + rawLip * smoothFactor;
            } else {
                state.lipSyncLevel = 0;
            }
        }

        if (state.floatingSceneMenuEnabled && window.electronAPI?.sendFloatingSceneMicLevel) {
            const micActive = Boolean(state.micStream && state.audioAnalyser);
            const micMuted = Boolean(state.isMicMuted);
            const stateChanged = (micMuted !== lastFloatMicSentMuted || micActive !== lastFloatMicSentActive);
            const levelChanged = Math.abs(liveMicPercent - lastFloatMicSentLevel) >= 1;
            if (stateChanged || (levelChanged && (now - lastFloatMicSendAt) >= 55) || (now - lastFloatMicSendAt) >= 350) {
                lastFloatMicSendAt = now;
                lastFloatMicSentLevel = liveMicPercent;
                lastFloatMicSentMuted = micMuted;
                lastFloatMicSentActive = micActive;
                window.electronAPI.sendFloatingSceneMicLevel({
                    level: micMuted || !micActive ? 0 : liveMicPercent,
                    muted: micMuted,
                    active: micActive
                });
            }
        }

        if (state.floatingSceneMenuEnabled && window.electronAPI?.sendFloatingSceneSystemLevel && (now - lastFloatSysReadAt) >= 55) {
            lastFloatSysReadAt = now;
            const meter = readSystemAudioMeter(now);
            const key = `${meter.status}|${meter.level}|${meter.recording}`;
            // The slow repeat refreshes a menu window that was opened again
            if (key !== lastFloatSysSentKey || (now - lastFloatSysSentAt) >= 1000) {
                lastFloatSysSentKey = key;
                lastFloatSysSentAt = now;
                window.electronAPI.sendFloatingSceneSystemLevel(meter);
            }
        }

        // Noise Gate & Auto-Ducking driven by pre-gate voice energy (immune to rAF pause)
        if (state.micStream && !state.isMicMuted && state.micPreGateAnalyser && state.audioCtx && (state.micGateEnabled || (state.micDuckingEnabled && state.isSystemAudioActive))) {
            state.micPreGateAnalyser.getByteTimeDomainData(micPreGateBuf);
            let preSum = 0;
            for (let i = 0; i < micPreGateBuf.length; i++) {
                const s = (micPreGateBuf[i] - 128) / 128;
                preSum += s * s;
            }
            const preRms = Math.sqrt(preSum / micPreGateBuf.length);
            const preDb = preRms > 0.0001 ? (20 * Math.log10(preRms)) : -90;
            const threshDb = Number(state.micGateThresholdDb ?? -45);
            const audioNow = state.audioCtx.currentTime;

            if (state.micGateEnabled && state.micGateGainNode) {
                if (preDb >= threshDb) gateLastOpenAt = now;
                // Smooth 380ms hold + fast 4ms attack prevents cutting off soft syllables or pauses
                const gateOpen = (now - gateLastOpenAt) <= 380;
                if (gateOpen !== lastGateOpen) {
                    lastGateOpen = gateOpen;
                    state.micGateGainNode.gain.setTargetAtTime(gateOpen ? 1.0 : 0.015, audioNow, gateOpen ? 0.004 : 0.095);
                    if (DOM.micGateStatusDot) {
                        DOM.micGateStatusDot.style.background = gateOpen ? '#22c55e' : '#64748b';
                    }
                }
            } else if (lastGateOpen !== null) {
                lastGateOpen = null;
                if (DOM.micGateStatusDot) DOM.micGateStatusDot.style.background = '#64748b';
            }

            if (state.micDuckingEnabled && state.isSystemAudioActive && state.systemAudioGain) {
                const voiceThresh = state.micGateEnabled ? threshDb : -46;
                if (preDb >= voiceThresh) lastVoiceActiveAt = now;
                const duckActive = (now - lastVoiceActiveAt) <= 380;
                if (duckActive !== lastDuckActive) {
                    lastDuckActive = duckActive;
                    const baseGain = (Number(state.systemAudioVolume ?? 80) || 0) / 100;
                    const duckPct = Math.max(0.2, Math.min(0.9, (Number(state.micDuckingAmount ?? 65) || 65) / 100));
                    const targetSysGain = duckActive ? (baseGain * (1 - duckPct)) : baseGain;
                    state.systemAudioGain.gain.setTargetAtTime(targetSysGain, audioNow, duckActive ? 0.06 : 0.35);
                }
            } else if (lastDuckActive) {
                lastDuckActive = false;
                if (state.systemAudioGain) {
                    state.systemAudioGain.gain.setTargetAtTime((Number(state.systemAudioVolume ?? 80) || 0) / 100, state.audioCtx.currentTime, 0.15);
                }
            }
        } else {
            if (lastGateOpen !== null) {
                lastGateOpen = null;
                if (DOM.micGateStatusDot) DOM.micGateStatusDot.style.background = '#64748b';
            }
            if (lastDuckActive) {
                lastDuckActive = false;
                if (state.systemAudioGain && state.audioCtx) {
                    state.systemAudioGain.gain.setTargetAtTime((Number(state.systemAudioVolume ?? 80) || 0) / 100, state.audioCtx.currentTime, 0.15);
                }
            }
        }
    }, 25);

    function updateVU() {
        const now = performance.now();
        if ((now - lastDomUpdate) < 65) {
            state.vuMeterAnimFrame = requestAnimationFrame(updateVU);
            return;
        }
        lastDomUpdate = now;

        const isAudioTabVisible = Boolean(!DOM.tabAudioSection || DOM.tabAudioSection.classList.contains('active'));

        // 1. Vumeter del micrófono
        let micText = 'Inactivo';
        let micWidth = '0%';
        let micPercent = 0;
        if (!state.micStream || state.isMicMuted || !state.audioAnalyser) {
            micText = state.isMicMuted ? 'Mute' : 'Inactivo';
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
            if (peak > 0.005) {
                const energy = (rms * 0.7) + (peak * 0.3);
                micPercent = Math.min(100, Math.round(Math.pow(energy * 3.0, 0.72) * 100));
            }
            micWidth = `${micPercent}%`;
            micText = micPercent > 0 ? `${micPercent}%` : '0%';
        }

        if (micWidth !== lastMicWidth) {
            lastMicWidth = micWidth;
            if (DOM.vuBarFill) DOM.vuBarFill.style.width = micWidth;
            if (isAudioTabVisible && DOM.tabVuBarFill) DOM.tabVuBarFill.style.width = micWidth;
        }

        if (isAudioTabVisible) {
            if (DOM.tabVuBarFill && DOM.tabVuBarFill.style.width !== micWidth) {
                DOM.tabVuBarFill.style.width = micWidth;
            }
            if (micText !== lastMicText) {
                lastMicText = micText;
                if (DOM.tabVuLevelText) DOM.tabVuLevelText.textContent = micText;
            }
            if (micWidth !== lastMixVoiceW) {
                lastMixVoiceW = micWidth;
                if (DOM.mixVoiceBarFill) DOM.mixVoiceBarFill.style.width = micWidth;
                if (DOM.mixVoicePctLabel) DOM.mixVoicePctLabel.textContent = micText;
            }

            // 2. Vumeter del audio del sistema / videos
            let sysWidth = '0%';
            let sysText = '0%';
            let sysPercent = 0;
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
                if (sysPeak > 0.005) {
                    const energy = (sysRms * 0.7) + (sysPeak * 0.3);
                    sysPercent = Math.min(100, Math.round(Math.pow(energy * 3.0, 0.72) * 100));
                }
                sysWidth = `${sysPercent}%`;
                sysText = sysPercent > 0 ? `${sysPercent}%` : '0%';
            }
            if (sysWidth !== lastSysWidth) {
                lastSysWidth = sysWidth;
                if (DOM.systemVuBarFill) DOM.systemVuBarFill.style.width = sysWidth;
            }
            if (sysText !== lastSysText) {
                lastSysText = sysText;
                if (DOM.systemVuLevelText) DOM.systemVuLevelText.textContent = sysText;
            }
            if (sysWidth !== lastMixSysW) {
                lastMixSysW = sysWidth;
                if (DOM.mixSysBarFill) DOM.mixSysBarFill.style.width = sysWidth;
                if (DOM.mixSysPctLabel) DOM.mixSysPctLabel.textContent = sysText;
            }

            if (micPercent >= heldMicPeakPct || (now - heldMicPeakAt) > 450) {
                heldMicPeakPct = micPercent;
                heldMicPeakAt = now;
            }
            if (sysPercent >= heldSysPeakPct || (now - heldSysPeakAt) > 450) {
                heldSysPeakPct = sysPercent;
                heldSysPeakAt = now;
            }

            if (DOM.mixBalanceStatusBadge && (now - lastMixBadgeAt) >= 160) {
                lastMixBadgeAt = now;
                const vc = Math.max(35, Math.min(90, Number(state.mixVoiceTargetCenter ?? 70)));
                const sc = Math.max(10, Math.min(85, Number(state.mixSysTargetCenter ?? 28)));
                const vMin = Math.max(15, vc - 15);
                const vMax = Math.min(98, vc + 15);
                const sMin = Math.max(5, sc - 14);
                const sMax = Math.min(95, sc + 14);

                let statusMsg = `🎙️ Guía activa: Voz ${vMin}–${vMax}% • Video PC ${sMin}–${sMax}%`;
                let statusColor = '#cbd5e1';
                let statusBg = 'rgba(255,255,255,0.05)';

                if (heldSysPeakPct > 2) {
                    if (sMax < vMin && heldSysPeakPct > sMax && heldSysPeakPct >= heldMicPeakPct - 5) {
                        statusMsg = `⚠️ Video PC (${heldSysPeakPct}%) compite con tu voz (${heldMicPeakPct}%): baja el video`;
                        statusColor = '#fde68a';
                        statusBg = 'rgba(245, 158, 11, 0.16)';
                    } else if (heldMicPeakPct >= vMin && heldSysPeakPct <= sMax) {
                        statusMsg = `✅ Mezcla ideal: tu voz (${heldMicPeakPct}%) destaca sobre el video (${heldSysPeakPct}%)`;
                        statusColor = '#86efac';
                        statusBg = 'rgba(34, 197, 94, 0.16)';
                    } else if (heldSysPeakPct > sMax) {
                        statusMsg = `🔊 Video PC por encima de tu guía (${heldSysPeakPct}% > ${sMax}%)`;
                        statusColor = '#fde68a';
                        statusBg = 'rgba(245, 158, 11, 0.14)';
                    } else {
                        statusMsg = `🎛️ Mezcla: Voz ${heldMicPeakPct}% | Video PC ${heldSysPeakPct}%`;
                        statusColor = '#7dd3fc';
                        statusBg = 'rgba(56, 189, 248, 0.14)';
                    }
                } else if (heldMicPeakPct > vMax) {
                    statusMsg = `⚠️ Voz muy fuerte (${heldMicPeakPct}% > ${vMax}%): baja ganancia`;
                    statusColor = '#fde68a';
                    statusBg = 'rgba(245, 158, 11, 0.16)';
                } else if (heldMicPeakPct >= vMin) {
                    statusMsg = `✅ Voz en zona ideal (${heldMicPeakPct}%)`;
                    statusColor = '#86efac';
                    statusBg = 'rgba(34, 197, 94, 0.14)';
                } else if (heldMicPeakPct > 3) {
                    statusMsg = `🔉 Voz algo baja (${heldMicPeakPct}% < ${vMin}%): sube ganancia del micro`;
                    statusColor = '#7dd3fc';
                    statusBg = 'rgba(56, 189, 248, 0.12)';
                }

                if (statusMsg !== lastMixBadgeText) {
                    lastMixBadgeText = statusMsg;
                    DOM.mixBalanceStatusBadge.textContent = statusMsg;
                    DOM.mixBalanceStatusBadge.style.color = statusColor;
                    DOM.mixBalanceStatusBadge.style.background = statusBg;
                }
            }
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
    snapshot: new Audio('assets/audio/snapshot.wav')
};

function playSoftStudioTone(notes, masterGain = 0.25) {
    if (masterGain <= 0.002) return;
    try {
        if (!state.audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) state.audioCtx = new AC();
        }
        const ctx = state.audioCtx;
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        const baseNow = ctx.currentTime;
        for (const n of notes) {
            const startAt = baseNow + (n.offset || 0);
            const dur = n.dur || 0.09;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = n.type || 'sine';
            osc.frequency.setValueAtTime(n.freq, startAt);
            if (n.endFreq) {
                osc.frequency.exponentialRampToValueAtTime(n.endFreq, startAt + dur);
            }
            const peak = Math.max(0.001, Math.min(0.28, (n.gain || 0.22) * masterGain));
            g.gain.setValueAtTime(0.0001, startAt);
            g.gain.linearRampToValueAtTime(peak, startAt + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

            // Connect strictly to local output (never to recAudioDestination)
            osc.connect(g);
            g.connect(ctx.destination);
            osc.start(startAt);
            osc.stop(startAt + dur + 0.015);
        }
    } catch (_) {}
}

function playStudioAudio(name) {
    try {
        const volNorm = Math.max(0, Math.min(1, (Number(state.studioSoundVolume ?? 25) || 0) / 100));
        if (volNorm <= 0.005) return;

        if (name === 'countdown') {
            playSoftStudioTone([{ freq: 523.25, endFreq: 493.88, dur: 0.085, gain: 0.22 }], volNorm);
            return;
        }
        if (name === 'countdownGo' || name === 'recordStart') {
            playSoftStudioTone([
                { freq: 587.33, dur: 0.075, gain: 0.20, offset: 0 },
                { freq: 880.0, dur: 0.13, gain: 0.24, offset: 0.065 }
            ], volNorm);
            return;
        }
        if (name === 'recordStop') {
            playSoftStudioTone([
                { freq: 659.25, endFreq: 493.88, dur: 0.14, gain: 0.20, offset: 0 }
            ], volNorm);
            return;
        }

        const sound = studioAudio[name];
        if (sound) {
            sound.currentTime = 0;
            sound.volume = Math.min(0.65, volNorm * 0.6);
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
                    state.segmentationSeq++;
                    state.visualStateRev++;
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

let faceSearchArea = null;
let faceSearchFrameAt = 0;

/** Copies to the detector's canvas the part of the camera frame where the face should be. */
function drawFaceSearchArea(videoSource) {
    const frameW = DOM.outputCanvas.width || 1280;
    const frameH = DOM.outputCanvas.height || 720;
    const inputSize = faceInputCanvas.width;
    faceSearchFrameAt = getCameraFrameTime();
    faceSearchArea = faceTracker.searchArea(faceSearchFrameAt, frameW / frameH);

    const scale = inputSize / (faceSearchArea.side * frameH);
    faceInputCtx.setTransform(1, 0, 0, 1, 0, 0);
    faceInputCtx.fillStyle = '#000';
    faceInputCtx.fillRect(0, 0, inputSize, inputSize);
    faceInputCtx.translate(inputSize / 2, inputSize / 2);
    faceInputCtx.scale(scale, scale);
    faceInputCtx.rotate(-faceSearchArea.angle);
    faceInputCtx.translate(-faceSearchArea.x * frameH, -faceSearchArea.y * frameH);
    drawVideoCover(faceInputCtx, videoSource, 0, 0, frameW, frameH);
}

function onFaceDetectionResults(results) {
    if (!faceSearchArea) return;
    const faces = (results?.detections || [])
        .map(d => window.FaceTracker.fromSearchArea(faceSearchArea, d))
        .filter(Boolean);
    if (faces.length === 0) {
        faceTracker.miss();
        return;
    }

    // With several faces, stay with the one closest to the face being followed
    const previous = faceTracker.at(faceSearchFrameAt);
    const distance = (f) => Math.hypot(f.x - previous.x, f.y - previous.y);
    const face = previous ? faces.reduce((a, b) => (distance(b) < distance(a) ? b : a)) : faces[0];
    faceTracker.push(face, faceSearchFrameAt);

    if (state.centerStageEnabled) {
        const normX = face.x * (DOM.outputCanvas.height || 720) / (DOM.outputCanvas.width || 1280);
        const normY = face.y;
        const effZoom = Math.max(1.32, state.zoom || 1.0);
        const maxPan = Math.max(0, 0.5 - (0.5 / effZoom));
        const targetPanX = Math.max(-maxPan, Math.min(maxPan, 0.5 - normX));
        const targetPanY = Math.max(-maxPan, Math.min(maxPan, 0.44 - normY));
        const nextPanX = state.centerStagePanX + (targetPanX - state.centerStagePanX) * 0.14;
        const nextPanY = state.centerStagePanY + (targetPanY - state.centerStagePanY) * 0.14;
        if (Math.abs(nextPanX - state.centerStagePanX) > 0.002 || Math.abs(nextPanY - state.centerStagePanY) > 0.002) {
            state.centerStagePanX = nextPanX;
            state.centerStagePanY = nextPanY;
            applyTransformToElements();
        }
    }
}

// ==================== DECOUPLED ADAPTIVE BACKGROUND AI (ZERO CAMERA LAG) ====================
let aiLoopTimer = null;
let lastAiCameraSeq = -1;
let faceAiCostMs = 10;
const FACE_AI_MIN_INTERVAL_MS = 28;  // follows every frame of a 30 FPS camera
const FACE_AI_POLL_MS = 6;

/** Wait before the next detection: every camera frame if this PC keeps up, fewer if it does not. */
function getFaceAiDelay(startedAt, didWork) {
    if (!didWork) return FACE_AI_POLL_MS;
    const spent = performance.now() - startedAt;
    faceAiCostMs += (Math.min(60, spent) - faceAiCostMs) * 0.2;
    return Math.max(FACE_AI_POLL_MS, Math.max(FACE_AI_MIN_INTERVAL_MS, faceAiCostMs * 2.5) - spent);
}

async function runAdaptiveAILoop() {
    if (!state.isCameraRunning) {
        aiLoopTimer = setTimeout(runAdaptiveAILoop, 250);
        return;
    }

    const needsSegmentation = (state.bgMode !== 'none' && state.bgMode !== 'chroma');
    const needsFaceTracking = Boolean((state.emojiMaskActive && state.emojiAutoTrack) || state.centerStageEnabled);

    // If no AI feature is active, sleep and do ZERO computation! Keeps camera 100% fluent at 60 FPS
    if (!needsSegmentation && !needsFaceTracking) {
        aiLoopTimer = setTimeout(runAdaptiveAILoop, 200);
        return;
    }

    if (needsSegmentation && !state.isMediaPipeReady) {
        initMediaPipeSegmentation();
    }
    if (needsFaceTracking && !state.isFaceDetectorReady && !isFaceDetectorInitializing) {
        initFaceDetector();
    }

    const videoSource = getActiveVideoSource();
    const isReady = videoSource && (
        (videoSource instanceof HTMLCanvasElement && videoSource.width > 0) ||
        (videoSource.readyState !== undefined && videoSource.readyState >= 2)
    );
    const hasNewFrame = state.cameraFrameSeq === 0 || state.cameraFrameSeq !== lastAiCameraSeq;

    const startedAt = performance.now();
    const canWork = isReady && hasNewFrame && !state.isAIWorking;
    if (canWork) {
        state.isAIWorking = true;
        lastAiCameraSeq = state.cameraFrameSeq;
        try {
            // Copied first, so that the face matches the frame it is timed against
            const runFaceTracking = needsFaceTracking && state.isFaceDetectorReady && state.faceDetector;
            if (runFaceTracking) drawFaceSearchArea(videoSource);

            // 1. Segmentation (run only if virtual background or blur active)
            if (needsSegmentation && state.isMediaPipeReady && state.selfieSegmentation) {
                drawVideoCover(aiInputCtx, videoSource, 0, 0, aiInputCanvas.width, aiInputCanvas.height);
                await state.selfieSegmentation.send({ image: aiInputCanvas });
            }

            // 2. Face Tracking (run if emoji mask active)
            if (runFaceTracking) {
                await state.faceDetector.send({ image: faceInputCanvas });
            }
        } catch (e) {
            console.warn('[Adaptive AI Loop Warning]:', e);
        } finally {
            state.isAIWorking = false;
        }
    }

    const delay = needsFaceTracking ? getFaceAiDelay(startedAt, canWork) : (needsSegmentation ? 45 : 200);
    aiLoopTimer = setTimeout(runAdaptiveAILoop, delay);
}

// Start adaptive AI loop
runAdaptiveAILoop();

// ==================== CAMERA & STREAM LIFECYCLE ====================
function normalizeIpCameraUrl(rawInput) {
    let raw = String(rawInput || '').trim();
    if (!raw) return '';
    if (!raw.startsWith('http://') && !raw.startsWith('https://')) {
        raw = 'http://' + raw;
    }
    try {
        const u = new URL(raw);
        if (!u.port) u.port = '8080';
        if (u.pathname === '/' || !u.pathname) u.pathname = '/video';
        return u.toString();
    } catch (_) {
        if (!raw.endsWith('/video') && !raw.endsWith('/mjpeg') && !raw.endsWith('/frame')) {
            raw = raw.replace(/\/+$/, '') + '/video';
        }
        return raw;
    }
}

const IP_CAMERA_TTL_MS = 10000;

function isUsbCameraUrl(rawUrl) {
    const s = String(rawUrl || '');
    return s.includes('localhost') || s.includes('127.0.0.1');
}

function removeDiscoveredIpCamera(rawUrl) {
    const url = normalizeIpCameraUrl(rawUrl);
    if (!url) return;
    state.discoveredIpCameras = (state.discoveredIpCameras || []).filter(c => c.deviceId !== url);
    if (DOM.cameraDeviceSelect) {
        const prevVal = DOM.cameraDeviceSelect.value;
        const opt = Array.from(DOM.cameraDeviceSelect.options).find(o => o.value === url);
        if (opt) opt.remove();
        if (prevVal && prevVal !== url && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === prevVal)) {
            DOM.cameraDeviceSelect.value = prevVal;
        }
    }
}

function pruneUnavailableIpCameras() {
    const now = Date.now();
    const activeUrl = (state.isCameraRunning && state.isIpCamera && state.activeIpCameraUrl)
        ? normalizeIpCameraUrl(state.activeIpCameraUrl)
        : '';
    state.discoveredIpCameras = (state.discoveredIpCameras || []).filter((c) => {
        if (!c || !c.deviceId) return false;
        if (activeUrl && c.deviceId === activeUrl) return true;
        if (isUsbCameraUrl(c.deviceId)) return false;
        return Number.isFinite(c.lastSeen) && (now - c.lastSeen) <= IP_CAMERA_TTL_MS;
    });
}

function registerDiscoveredIpCamera(rawUrl, customLabel = '', opts = {}) {
    const url = normalizeIpCameraUrl(rawUrl);
    if (!url) return null;
    const isUsbTunnel = isUsbCameraUrl(url);
    const label = customLabel || (isUsbTunnel ? `📱 Móvil Cable USB (${url})` : `📱 Móvil Wi-Fi (${url})`);
    const markSeen = opts.live !== false;
    const existing = state.discoveredIpCameras.find(c => c.deviceId === url);
    if (existing) {
        if (customLabel) existing.label = customLabel;
        if (markSeen) existing.lastSeen = Date.now();
        if (DOM.cameraDeviceSelect) {
            const opt = Array.from(DOM.cameraDeviceSelect.options).find(o => o.value === url);
            if (opt && customLabel && opt.textContent !== customLabel) opt.textContent = customLabel;
        }
        return existing;
    }
    const entry = { deviceId: url, url, label, isIp: true, lastSeen: markSeen ? Date.now() : 0 };
    state.discoveredIpCameras.push(entry);

    if (DOM.cameraDeviceSelect) {
        const prevVal = DOM.cameraDeviceSelect.value;
        const alreadyInSelect = Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === url);
        if (!alreadyInSelect) {
            const opt = document.createElement('option');
            opt.value = url;
            opt.textContent = label;
            const customOpt = Array.from(DOM.cameraDeviceSelect.options).find(o => o.value === 'ip_camera_custom');
            if (customOpt) DOM.cameraDeviceSelect.insertBefore(opt, customOpt);
            else DOM.cameraDeviceSelect.appendChild(opt);
            if (prevVal && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === prevVal)) {
                DOM.cameraDeviceSelect.value = prevVal;
            }
        }
    }
    return entry;
}

function getAllAvailableCameras() {
    pruneUnavailableIpCameras();
    const seen = new Set();
    const list = [];
    const add = (cam) => {
        if (!cam || !cam.deviceId || seen.has(cam.deviceId)) return;
        seen.add(cam.deviceId);
        list.push(cam);
    };
    (state.availableVideoInputs || []).forEach(add);
    (state.discoveredIpCameras || []).forEach(add);
    return list;
}

const VALID_PIP_SHAPES = new Set(['rounded', 'vertical', 'circle', 'rectangle', 'square']);
const VALID_PIP_POSITIONS = new Set(['bottom-right', 'bottom-left', 'top-right', 'top-left', 'center', 'custom']);
const VALID_PIP_BORDER_MODES = new Set(['solid', 'argb', 'cyber', 'pulse', 'none']);
const VALID_PIP_VOICE_STYLES = new Set(['border', 'wave-rays', 'eq-blocks', 'dot-rays', 'dash-bars', 'dot-ring', 'pixel-matrix']);

function normalizeCameraShapeKey(rawId) {
    const s = String(rawId || '').trim();
    if (!s || s === 'ip_camera_custom') return '';
    if (s.startsWith('http://') || s.startsWith('https://')) {
        return normalizeIpCameraUrl(s);
    }
    return s;
}

function getCameraLabelForShapeHint(cameraId) {
    const key = normalizeCameraShapeKey(cameraId);
    if (!key) return '';
    const match = getAllAvailableCameras().find(c => normalizeCameraShapeKey(c.deviceId) === key);
    const label = (match?.label || key).trim();
    return label.length > 36 ? `${label.slice(0, 33)}...` : label;
}

function sanitizePipStylePatch(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    if (VALID_PIP_SHAPES.has(raw.pipShape)) out.pipShape = raw.pipShape;
    if (Number.isFinite(Number(raw.pipSize))) {
        out.pipSize = Math.max(10, Math.min(65, Math.round(Number(raw.pipSize))));
    }
    if (VALID_PIP_POSITIONS.has(raw.pipPosition)) out.pipPosition = raw.pipPosition;
    if ('pipCustomPos' in raw) {
        if (raw.pipCustomPos && Number.isFinite(raw.pipCustomPos.normX) && Number.isFinite(raw.pipCustomPos.normY)) {
            out.pipCustomPos = {
                normX: Math.max(0, Math.min(1, raw.pipCustomPos.normX)),
                normY: Math.max(0, Math.min(1, raw.pipCustomPos.normY))
            };
        } else if (raw.pipCustomPos === null) {
            out.pipCustomPos = null;
        }
    }
    if (typeof raw.pipBorderColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.pipBorderColor.trim())) {
        out.pipBorderColor = raw.pipBorderColor.trim().toLowerCase();
    }
    if (VALID_PIP_BORDER_MODES.has(raw.pipBorderMode)) out.pipBorderMode = raw.pipBorderMode;
    if (Number.isFinite(Number(raw.pipBorderWidth))) {
        out.pipBorderWidth = Math.max(2, Math.min(10, Math.round(Number(raw.pipBorderWidth))));
    }
    if (typeof raw.pipVoiceReactive === 'boolean') out.pipVoiceReactive = raw.pipVoiceReactive;
    if (VALID_PIP_VOICE_STYLES.has(raw.pipVoiceStyle)) out.pipVoiceStyle = raw.pipVoiceStyle;
    return out;
}

function cloneCameraPipStylesMap(map) {
    const out = {};
    if (!map || typeof map !== 'object') return out;
    for (const [k, v] of Object.entries(map)) {
        const key = normalizeCameraShapeKey(k);
        const clean = sanitizePipStylePatch(v);
        if (key && Object.keys(clean).length > 0) {
            if (clean.pipCustomPos) clean.pipCustomPos = { ...clean.pipCustomPos };
            out[key] = clean;
        }
    }
    return out;
}

function getSavedCameraPipStyle(cameraId) {
    const key = normalizeCameraShapeKey(cameraId);
    if (!key) return {};
    const fromStyles = (state.cameraPipStyles && typeof state.cameraPipStyles === 'object')
        ? sanitizePipStylePatch(state.cameraPipStyles[key])
        : {};
    if (!fromStyles.pipShape && state.cameraPipShapes && VALID_PIP_SHAPES.has(state.cameraPipShapes[key])) {
        fromStyles.pipShape = state.cameraPipShapes[key];
    }
    return fromStyles;
}

function getSavedCameraPipShape(cameraId) {
    return getSavedCameraPipStyle(cameraId).pipShape || '';
}

function getPipStyleTargetCameraId() {
    return getActivePrimaryCameraId() || DOM.cameraDeviceSelect?.value || state.preferredPrimaryCameraId || '';
}

function updatePipShapeCamHint() {
    if (!DOM.pipShapeCamHint) return;
    const key = normalizeCameraShapeKey(getPipStyleTargetCameraId());
    if (!key) {
        DOM.pipShapeCamHint.textContent = 'El estilo de miniatura se guarda por cámara.';
        return;
    }
    const label = getCameraLabelForShapeHint(key);
    const hasSaved = Object.keys(getSavedCameraPipStyle(key)).length > 0;
    DOM.pipShapeCamHint.textContent = hasSaved
        ? `Estilo guardado para: ${label}`
        : `Se guardará para: ${label}`;
}

function saveCameraPipStyle(cameraId, patch) {
    const key = normalizeCameraShapeKey(cameraId);
    const clean = sanitizePipStylePatch(patch);
    if (!key || Object.keys(clean).length === 0) return;
    if (!state.cameraPipStyles || typeof state.cameraPipStyles !== 'object') {
        state.cameraPipStyles = {};
    }
    if (!state.cameraPipShapes || typeof state.cameraPipShapes !== 'object') {
        state.cameraPipShapes = {};
    }
    state.cameraPipStyles[key] = {
        ...sanitizePipStylePatch(state.cameraPipStyles[key]),
        ...clean
    };
    if (clean.pipShape) {
        state.cameraPipShapes[key] = clean.pipShape;
    }
    updatePipShapeCamHint();
    scheduleSaveStudioPrefs();
}

function saveCameraPipShape(cameraId, shape) {
    saveCameraPipStyle(cameraId, { pipShape: shape });
}

function applySavedStyleForCamera(cameraId) {
    const saved = getSavedCameraPipStyle(cameraId);
    let changed = false;
    if (saved.pipShape && saved.pipShape !== state.pipShape) {
        state.pipShape = saved.pipShape;
        if (DOM.pipShapeSelect) DOM.pipShapeSelect.value = saved.pipShape;
        changed = true;
    }
    if (Number.isFinite(saved.pipSize) && saved.pipSize !== state.pipSize) {
        state.pipSize = saved.pipSize;
        if (DOM.pipSizeSlider) DOM.pipSizeSlider.value = String(saved.pipSize);
        if (DOM.pipSizeBadge) DOM.pipSizeBadge.textContent = `${saved.pipSize}%`;
        changed = true;
    }
    if (saved.pipPosition && saved.pipPosition !== state.pipPosition) {
        state.pipPosition = saved.pipPosition;
        if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = saved.pipPosition;
        changed = true;
    }
    if ('pipCustomPos' in saved) {
        state.pipCustomPos = saved.pipCustomPos ? { ...saved.pipCustomPos } : null;
        changed = true;
    } else if (saved.pipPosition && saved.pipPosition !== 'custom' && state.pipCustomPos) {
        state.pipCustomPos = null;
        changed = true;
    }
    if (saved.pipBorderColor && saved.pipBorderColor !== state.pipBorderColor) {
        state.pipBorderColor = saved.pipBorderColor;
        if (DOM.pipBorderColor) DOM.pipBorderColor.value = saved.pipBorderColor;
        changed = true;
    }
    if (saved.pipBorderMode && saved.pipBorderMode !== state.pipBorderMode) {
        state.pipBorderMode = saved.pipBorderMode;
        state.pipRainbowBorder = (saved.pipBorderMode === 'argb');
        refreshPipBorderUIFn?.();
        changed = true;
    }
    if (Number.isFinite(saved.pipBorderWidth) && saved.pipBorderWidth !== state.pipBorderWidth) {
        state.pipBorderWidth = saved.pipBorderWidth;
        if (DOM.pipBorderWidthSlider) DOM.pipBorderWidthSlider.value = String(saved.pipBorderWidth);
        if (DOM.pipBorderWidthBadge) DOM.pipBorderWidthBadge.textContent = `${saved.pipBorderWidth}px`;
        changed = true;
    }
    if (typeof saved.pipVoiceReactive === 'boolean' && saved.pipVoiceReactive !== state.pipVoiceReactive) {
        state.pipVoiceReactive = saved.pipVoiceReactive;
        if (DOM.pipVoiceReactiveToggle) DOM.pipVoiceReactiveToggle.checked = saved.pipVoiceReactive;
        if (DOM.pipVoiceStyleGroup) DOM.pipVoiceStyleGroup.style.display = saved.pipVoiceReactive ? 'flex' : 'none';
        if (saved.pipVoiceReactive && (!state.micStream || !state.audioAnalyser)) {
            setupMicrophone().catch(() => {});
        }
        changed = true;
    }
    if (saved.pipVoiceStyle && saved.pipVoiceStyle !== state.pipVoiceStyle) {
        state.pipVoiceStyle = saved.pipVoiceStyle;
        DOM.pipVoiceStyleCards?.forEach((card) => {
            card.classList.toggle('active', card.dataset.voiceStyle === saved.pipVoiceStyle);
        });
        changed = true;
    }
    if (changed) {
        state.visualStateRev++;
        syncFloatingPipState();
    }
    updatePipShapeCamHint();
}

function applySavedShapeForCamera(cameraId) {
    applySavedStyleForCamera(cameraId);
}

function getActivePrimaryCameraId() {
    if (state.isIpCamera) {
        return normalizeIpCameraUrl(state.activeIpCameraUrl || DOM.ipCamUrlInput?.value || '');
    }
    return DOM.cameraDeviceSelect?.value || '';
}

async function populateDevices(triggerMicSetup = false) {
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter(d => d.kind === 'videoinput' && !/edmacam\s*pro|unity\s*video/i.test(d.label || ''));
        state.availableVideoInputs = videoInputs.map((device, index) => {
            const lbl = device.label || `Cámara ${index + 1}`;
            const isPhone = /edmacam|phone|móvil|movil|android|iphone/i.test(lbl);
            return {
                deviceId: device.deviceId,
                label: isPhone ? `📱 ${lbl} (Teléfono Móvil)` : lbl
            };
        });

        if (DOM.cameraDeviceSelect) {
            pruneUnavailableIpCameras();
            const currentVal = DOM.cameraDeviceSelect.value;
            const activeIpUrl = (state.isCameraRunning && state.isIpCamera && state.activeIpCameraUrl)
                ? normalizeIpCameraUrl(state.activeIpCameraUrl)
                : '';
            DOM.cameraDeviceSelect.innerHTML = '';
            (state.discoveredIpCameras || []).forEach((ipCam) => {
                const opt = document.createElement('option');
                opt.value = ipCam.deviceId;
                opt.textContent = ipCam.label;
                DOM.cameraDeviceSelect.appendChild(opt);
            });
            state.availableVideoInputs.forEach((cam) => {
                const opt = document.createElement('option');
                opt.value = cam.deviceId;
                opt.textContent = cam.label;
                DOM.cameraDeviceSelect.appendChild(opt);
            });

            // Option to connect custom Wi-Fi IP Camera
            const ipOpt = document.createElement('option');
            ipOpt.value = 'ip_camera_custom';
            ipOpt.textContent = '📡 Conectar Teléfono por Wi-Fi (URL IP)...';
            DOM.cameraDeviceSelect.appendChild(ipOpt);

            if (videoInputs.length === 0 && (state.discoveredIpCameras || []).length === 0) {
                const noCamOpt = document.createElement('option');
                noCamOpt.value = '';
                noCamOpt.textContent = 'Sin cámaras disponibles (Usa cámara de teléfono)';
                DOM.cameraDeviceSelect.prepend(noCamOpt);
            }

            const hasOption = (val) => Boolean(val && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === val));

            // PRIORITY ORDER for camera selection:
            // 1. User's current manual selection (highest priority)
            // 2. Currently running phone camera (USB or Wi-Fi)
            // 3. Saved preference from previous session (only if actually available)
            // 4. Never silently jump to another camera if the user had already chosen one
            if (hasOption(currentVal)) {
                DOM.cameraDeviceSelect.value = currentVal;
            } else if (hasOption(activeIpUrl)) {
                DOM.cameraDeviceSelect.value = activeIpUrl;
            } else if (hasOption(state.preferredPrimaryCameraId)) {
                DOM.cameraDeviceSelect.value = state.preferredPrimaryCameraId;
            } else if (state.hasSavedCameraPref && state.preferredPrimaryCameraId) {
                const missingOpt = document.createElement('option');
                missingOpt.value = '';
                missingOpt.textContent = 'Selecciona una cámara disponible...';
                DOM.cameraDeviceSelect.prepend(missingOpt);
                DOM.cameraDeviceSelect.value = '';
            }
            updatePipShapeCamHint();
        }

        if (DOM.audioDeviceSelect) {
            const currentAudio = DOM.audioDeviceSelect.value;
            const preferredAudio = state.hasSavedAudioPref ? state.preferredAudioDeviceId : '';
            const targetAudio = currentAudio || preferredAudio;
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

                if (targetAudio && device.deviceId === targetAudio) {
                    opt.selected = true;
                    selectedOptFound = true;
                }

                DOM.audioDeviceSelect.appendChild(opt);
            });

            // Auto-select M13 if found and no specific choice was saved/made
            if (selectedOptFound) {
                DOM.audioDeviceSelect.value = targetAudio;
            } else if (state.hasSavedAudioPref && state.preferredAudioDeviceId === '' && !currentAudio) {
                DOM.audioDeviceSelect.value = '';
            } else if (m13DeviceId && !targetAudio) {
                DOM.audioDeviceSelect.value = m13DeviceId;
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
let activeMobileStreamToken = null;
let connectIpSeq = 0;
let activeUsbPhoneIp = '';

function isSameWifiPhoneUrl(rawUrl, wifiIp) {
    if (!rawUrl || !wifiIp) return false;
    try {
        const u = new URL(rawUrl.startsWith('http') ? rawUrl : `http://${rawUrl}`);
        return u.hostname === wifiIp;
    } catch (_) {
        return false;
    }
}

async function connectIpCamera(options = {}) {
    const myConnectSeq = ++connectIpSeq;
    let rawInput = (options && options.urlOverride) || DOM.ipCamUrlInput?.value?.trim();
    if (!rawInput) {
        showToast('Ingresa la URL del teléfono (ej: http://192.168.0.X:8080/video)', 'fa-triangle-exclamation');
        return false;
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

    const isUsb = isUsbCameraUrl(url);

    try {
        let nextUsbPhoneIp = '';
        if (isUsb) {
            showToast('Activando túnel USB de alta velocidad...', 'fa-bolt');
            if (window.electronAPI && window.electronAPI.setupUsbBridge) {
                const bridgeRes = await window.electronAPI.setupUsbBridge();
                if (myConnectSeq !== connectIpSeq) return false;
                if (bridgeRes && bridgeRes.success === false) {
                    removeDiscoveredIpCamera(url);
                    showToast(bridgeRes.error || 'No se pudo conectar por cable USB', 'fa-triangle-exclamation');
                    return false;
                }
                nextUsbPhoneIp = String(bridgeRes?.apkInfo?.wifiIp || '').trim();
            }
            await new Promise(r => setTimeout(r, 600));
            if (myConnectSeq !== connectIpSeq) return false;
        } else {
            showToast('Conectando a cámara del teléfono...', 'fa-wifi');
        }

        // Stop current stream if running (preserve this connect attempt's sequence)
        stopCamera({ preserveConnectSeq: true });
        state.activeIpCameraUrl = url;
        state.isIpUsbCamera = Boolean(isUsb);
        activeUsbPhoneIp = isUsb ? nextUsbPhoneIp : '';
        activeMobileStreamToken = -1;

        const initProfile = getSelectedResolutionProfile();
        await sendMobileQualityCommand(initProfile.key, url);
        if (myConnectSeq !== connectIpSeq) return false;
        if (initProfile.key !== '720') {
            await new Promise(r => setTimeout(r, 220));
            if (myConnectSeq !== connectIpSeq) return false;
        }

        if (mjpegAnimId) {
            cancelNextStreamLoop();
            mjpegAnimId = null;
        }

        if (!mjpegCanvas) {
            mjpegCanvas = document.createElement('canvas');
            mjpegCanvas.width = 1280;
            mjpegCanvas.height = 720;
            mjpegCtx = mjpegCanvas.getContext('2d', { alpha: false, willReadFrequently: false });
        }
        mjpegCtx.imageSmoothingEnabled = true;
        mjpegCtx.imageSmoothingQuality = 'high';

        if (mjpegImg) {
            mjpegImg.src = '';
            mjpegImg.onload = null;
            mjpegImg.onerror = null;
        }

        const updateMjpegCanvasDims = (w, h) => {
            if (!w || !h) return;
            if (mjpegCanvas.width !== w || mjpegCanvas.height !== h) {
                mjpegCanvas.width = w;
                mjpegCanvas.height = h;
                mjpegCtx.imageSmoothingEnabled = true;
                mjpegCtx.imageSmoothingQuality = 'high';
                state.targetWidth = w;
                state.targetHeight = h;
                [DOM.outputCanvas, DOM.maskCanvas, DOM.bgCanvas].forEach(c => {
                    if (c) { c.width = state.targetWidth; c.height = state.targetHeight; }
                });
                [DOM.outputCtx, DOM.bgCtx].forEach(c => {
                    if (c) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; }
                });
                const subW = 320;
                const subH = Math.round((subW * state.targetHeight) / state.targetWidth) || 180;
                aiInputCanvas.width = subW;
                aiInputCanvas.height = subH;
                smoothMaskCanvas.width = subW;
                smoothMaskCanvas.height = subH;
                fastBlurCanvas.width = subW;
                fastBlurCanvas.height = subH;
                const chromaH = Math.round((chromaCanvas.width * state.targetHeight) / state.targetWidth) || 360;
                chromaCanvas.height = chromaH;
            }
        };

        ensureMobileDirectListeners(updateMjpegCanvasDims);

        let usingNativeDirectStream = false;
        if (window.electronAPI && window.electronAPI.startMobileStream) {
            phoneH264Player?.reset();
            const directRes = await window.electronAPI.startMobileStream(url, { h264: await canDecodePhoneH264() });
            if (myConnectSeq !== connectIpSeq) return false;
            if (directRes && directRes.success) {
                usingNativeDirectStream = true;
                state.mobileCodec = directRes.codec;
                state.useDirectMobileStream = true;
                activeMobileStreamToken = (directRes.streamToken !== undefined) ? directRes.streamToken : null;
            }
        }

        if (usingNativeDirectStream) {
            activeStreamLoopFn = null;
            mjpegCanvas.width = 1280;
            mjpegCanvas.height = 720;
            state.targetWidth = 1280;
            state.targetHeight = 720;
            [DOM.outputCanvas, DOM.maskCanvas, DOM.bgCanvas].forEach(c => {
                if (c) { c.width = state.targetWidth; c.height = state.targetHeight; }
            });
            [DOM.outputCtx, DOM.bgCtx].forEach(ctx => {
                if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
            });
            if (DOM.maskCtx) { DOM.maskCtx.imageSmoothingEnabled = true; DOM.maskCtx.imageSmoothingQuality = 'medium'; }
            const subW = 320;
            const subH = Math.round((subW * state.targetHeight) / state.targetWidth) || 180;
            aiInputCanvas.width = subW;
            aiInputCanvas.height = subH;
            smoothMaskCanvas.width = subW;
            smoothMaskCanvas.height = subH;
            fastBlurCanvas.width = subW;
            fastBlurCanvas.height = subH;
            chromaCanvas.height = Math.round((chromaCanvas.width * state.targetHeight) / state.targetWidth) || 360;
        } else {
            state.useDirectMobileStream = false;
            mjpegImg = new Image();
            mjpegImg.crossOrigin = 'anonymous';
            mjpegImg.src = url;

            // Poll for first frame decode (naturalWidth > 0) — USB may need extra time
            const maxPolls = isUsb ? 50 : (options.requireSignal ? 12 : 30);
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
                        setTimeout(() => {
                            if (state.isCameraRunning && myConnectSeq === connectIpSeq && state.activeIpCameraUrl === url && mjpegImg) {
                                mjpegImg.src = url;
                            }
                        }, 500);
                    }
                } catch (_) {}
            }

            if (myConnectSeq !== connectIpSeq) return false;
            if (options.requireSignal && !frameReady) {
                if (mjpegImg) mjpegImg.src = '';
                mjpegImg = null;
                state.activeIpCameraUrl = '';
                state.isIpUsbCamera = false;
                activeUsbPhoneIp = '';
                activeMobileStreamToken = null;
                removeDiscoveredIpCamera(url);
                return false;
            }
            if (!frameReady) {
                if (mjpegImg) mjpegImg.src = '';
                mjpegImg = null;
                state.activeIpCameraUrl = '';
                state.isIpUsbCamera = false;
                activeUsbPhoneIp = '';
                activeMobileStreamToken = null;
                removeDiscoveredIpCamera(url);
                showToast('La cámara del teléfono no responde en ' + url, 'fa-triangle-exclamation');
                return false;
            }

            const streamWidth = mjpegImg.naturalWidth || 1280;
            const streamHeight = mjpegImg.naturalHeight || 720;
            updateMjpegCanvasDims(streamWidth, streamHeight);

            let isFetchingFrame = false;
            let ipFrameCount = 0;
            let lastIpFpsCheck = performance.now();
            let lastIpBlitAt = 0;
            const frameUrl = url.replace(/\/video|\/mjpeg/i, '/frame');

            async function streamLoop() {
                if (!state.isCameraRunning) return;
                const nowMs = performance.now();
                lastMjpegLoopTime = nowMs;

                if (mjpegImg && mjpegImg.naturalWidth > 0) {
                    if ((nowMs - lastIpBlitAt) >= 14) {
                        lastIpBlitAt = nowMs;
                        updateMjpegCanvasDims(mjpegImg.naturalWidth, mjpegImg.naturalHeight);
                        mjpegCtx.drawImage(mjpegImg, 0, 0, mjpegCanvas.width, mjpegCanvas.height);
                        state.cameraFrameSeq++;
                        ipFrameCount++;
                        if (nowMs - lastIpFpsCheck >= 900) {
                            state.cameraFps = Math.round((ipFrameCount * 1000) / (nowMs - lastIpFpsCheck));
                            ipFrameCount = 0;
                            lastIpFpsCheck = nowMs;
                            updateFpsUI(state.cameraFps);
                        }
                        if (!isRenderingMasterFrame) {
                            renderMasterLoop(true);
                        }
                    }
                } else if (!isFetchingFrame) {
                    isFetchingFrame = true;
                    try {
                        const res = await fetch(frameUrl, { cache: 'no-store' });
                        if (res.ok) {
                            const blob = await res.blob();
                            const bitmap = await createImageBitmap(blob);
                            updateMjpegCanvasDims(bitmap.width, bitmap.height);
                            mjpegCtx.drawImage(bitmap, 0, 0, mjpegCanvas.width, mjpegCanvas.height);
                            bitmap.close();
                            state.cameraFrameSeq++;
                        }
                    } catch (_) {
                    } finally {
                        isFetchingFrame = false;
                    }
                }

                if (state.isCameraRunning) {
                    scheduleStreamLoop(streamLoop);
                }
            }

            activeStreamLoopFn = streamLoop;
            scheduleStreamLoop(streamLoop);
        }

        state.webcamStream = null;
        if (DOM.webcamVideo) {
            DOM.webcamVideo.srcObject = null;
            DOM.webcamVideo.src = '';
        }
        state.isIpCamera = true;
        state.isCameraRunning = true;
        registerDiscoveredIpCamera(url, '', { live: true });
        if (DOM.cameraDeviceSelect && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === url)) {
            DOM.cameraDeviceSelect.value = url;
        }
        if (!options.skipCameraShapeRestore) {
            applySavedShapeForCamera(url);
        } else {
            updatePipShapeCamHint();
        }
        resetPhoneVideoDelay();
        state.cameraFrameSeq++;
        state.lastRenderedCamSeq = -1;
        if (state.multiCamEnabled && state.activeExtraCameras.length > 0) {
            syncExtraCameraStreams(state.activeExtraCameras);
        }

        // Ensure PC microphone (e.g. M13) is active when phone is used as camera
        if (!state.micStream) {
            setupMicrophone().catch(e => console.warn('setupMicrophone phone connect:', e));
        }

        updateDisplayMode();
        updateCameraUI(true);
        updateHudResolutionTag(state.targetWidth, state.targetHeight, 30);

        updateSystemStatus(isUsb ? 'EN VIVO - TELÉFONO USB' : 'EN VIVO - TELÉFONO WI-FI', true);
        const codecLabel = state.mobileCodec === 'h264' ? ' (H.264)' : (state.mobileCodec === 'mjpeg' ? ' (MJPEG)' : '');
        syncPhoneCodecUI();
        showToast((isUsb ? '⚡ Teléfono conectado por cable USB' : '📱 Teléfono conectado por Wi-Fi') + codecLabel, 'fa-circle-check');

        cancelNextMasterRender();
        renderMasterLoop();
        syncDirectMobileBridgeMode();
        startRealFpsTracker();
        syncFloatingPipState();
        state.isIpUsbCamera = Boolean(isUsb);
        syncHardwareSensorUI();

        if (!state.isOutputStreamRunning) {
            startOutputStreamBridge();
        }
        return true;
    } catch (err) {
        console.error('IP Cam connect error:', err);
        if (myConnectSeq === connectIpSeq) {
            state.activeIpCameraUrl = '';
            state.isIpUsbCamera = false;
            activeUsbPhoneIp = '';
            activeMobileStreamToken = null;
            removeDiscoveredIpCamera(url);
        }
        showToast('Error de conexión: ' + (err.message || 'Verifica la IP o el cable USB'), 'fa-triangle-exclamation');
        return false;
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

async function sendMobileQualityCommand(qualityKey, urlOverride = '') {
    const rawUrl = String(urlOverride || state.activeIpCameraUrl || DOM.ipCamUrlInput?.value || '').trim();
    if (!rawUrl) return false;
    const mobileQuality = ['2160', '1080', '720', '480'].includes(qualityKey) ? qualityKey : '720';
    const jpegQ = (mobileQuality === '2160' || mobileQuality === '1080') ? 70 : 80;
    try {
        const u = new URL(rawUrl.startsWith('http') ? rawUrl : `http://${rawUrl}`);
        const ctrlUrl = `${u.origin}/control?quality=${mobileQuality}&jpeg=${jpegQ}`;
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

async function startCamera(options = {}) {
    const skipCameraShapeRestore = Boolean(options && options.skipCameraShapeRestore);
    try {
        updateSystemStatus('INICIANDO CÁMARA...', false);

        // Reset IP camera and screen share state when starting local USB webcam
        connectIpSeq++;
        activeMobileStreamToken = null;
        activeUsbPhoneIp = '';
        state.isIpCamera = false;
        state.useDirectMobileStream = false;
        state.mobileCodec = null;
        state.activeIpCameraUrl = '';
        resetPhoneVideoDelay();
        syncPhoneCodecUI();
        if (window.electronAPI && window.electronAPI.stopMobileStream) {
            window.electronAPI.stopMobileStream(false).catch(() => {});
        }
        syncDirectMobileBridgeMode();
        state.isScreenSharing = false;
        if (state.screenStream) {
            try { state.screenStream.getTracks().forEach(t => t.stop()); } catch (_) {}
            state.screenStream = null;
        }
        DOM.screenShareBtn?.classList.remove('btn-active-primary');
        if (mjpegAnimId) {
            cancelNextStreamLoop();
            mjpegAnimId = null;
        }
        activeStreamLoopFn = null;

        // Stop previous stream cleanly
        if (state.webcamStream) {
            state.webcamStream.getTracks().forEach(t => t.stop());
            state.webcamStream = null;
        }

        const rawSelectedId = DOM.cameraDeviceSelect?.value || '';
        const deviceId = (rawSelectedId && !rawSelectedId.startsWith('http://') && !rawSelectedId.startsWith('https://') && rawSelectedId !== 'ip_camera_custom')
            ? rawSelectedId
            : null;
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
        [DOM.outputCtx, DOM.bgCtx].forEach(ctx => {
            if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
        });
        if (DOM.maskCtx) { DOM.maskCtx.imageSmoothingEnabled = true; DOM.maskCtx.imageSmoothingQuality = 'medium'; }

        // Adapt AI & feathering offscreen buffers to exact camera aspect ratio
        const subW = 320;
        const subH = Math.round((subW * state.targetHeight) / state.targetWidth) || 180;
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
        state.cameraFrameSeq++;
        state.lastRenderedCamSeq = -1;
        if (!skipCameraShapeRestore) {
            applySavedShapeForCamera(deviceId || nativeSettings.deviceId || settings.deviceId || '');
        } else {
            updatePipShapeCamHint();
        }
        if (state.multiCamEnabled && state.activeExtraCameras.length > 0) {
            syncExtraCameraStreams(state.activeExtraCameras);
        }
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

        cancelNextMasterRender();
        renderMasterLoop();
        syncDirectMobileBridgeMode();
        startRealFpsTracker();
        syncFloatingPipState();
        state.isIpUsbCamera = false;
        syncHardwareSensorUI();
        refreshHardwareSensorControls(videoTrack);

        if (!state.isOutputStreamRunning) {
            startOutputStreamBridge();
        }

        populateDevices();
        return true;
    } catch (err) {
        console.error('Start camera error:', err);
        updateSystemStatus('ERROR CÁMARA', false);
        showToast('Error de cámara: ' + err.message, 'fa-circle-exclamation');
        return false;
    }
}

const HW_SENSOR_SPEC = [
    { key: 'brightness', label: 'Brillo del Sensor', icon: 'fa-sun' },
    { key: 'contrast', label: 'Contraste del Sensor', icon: 'fa-circle-half-stroke' },
    { key: 'saturation', label: 'Saturación del Sensor', icon: 'fa-droplet' },
    { key: 'sharpness', label: 'Nitidez del Lente', icon: 'fa-wand-magic-sparkles' },
    { key: 'exposureCompensation', label: 'Compensación Exposición', icon: 'fa-plus-minus', modeKey: 'exposureMode', manualMode: 'manual' },
    { key: 'colorTemperature', label: 'Balance Blancos (K)', icon: 'fa-temperature-half', modeKey: 'whiteBalanceMode', manualMode: 'manual' },
    { key: 'focusDistance', label: 'Enfoque Manual', icon: 'fa-bullseye', modeKey: 'focusMode', manualMode: 'manual' },
    { key: 'zoom', label: 'Zoom Óptico Hardware', icon: 'fa-magnifying-glass-plus' }
];

function clearHardwareSensorControls(msg = 'Inicia tu cámara para detectar controles reales de exposición, enfoque o balance de blancos soportados por tu lente.') {
    if (DOM.hwSensorHint) DOM.hwSensorHint.textContent = msg;
    if (DOM.hwSensorList) DOM.hwSensorList.innerHTML = '';
}

function syncHardwareSensorUI() {
    if (!state.isCameraRunning) {
        clearHardwareSensorControls();
        return;
    }
    if (state.isIpCamera) {
        clearHardwareSensorControls(
            state.isIpUsbCamera
                ? 'Cámara del móvil conectada por USB: los ajustes físicos de lente/enfoque se controlan desde el teléfono.'
                : 'Cámara del móvil conectada por Wi-Fi: los ajustes físicos de lente/enfoque se controlan desde el teléfono.'
        );
        return;
    }
    const activeTrack = state.webcamStream?.getVideoTracks?.()[0] || null;
    refreshHardwareSensorControls(activeTrack);
}

function refreshHardwareSensorControls(track) {
    if (!DOM.hwSensorList || !DOM.hwSensorHint) return;
    DOM.hwSensorList.innerHTML = '';
    if (!track || typeof track.getCapabilities !== 'function') {
        clearHardwareSensorControls('Tu navegador o driver actual no expone ajustes físicos del lente.');
        return;
    }

    let caps = {};
    let settings = {};
    try {
        caps = track.getCapabilities() || {};
        settings = (typeof track.getSettings === 'function' ? track.getSettings() : {}) || {};
    } catch (_) {
        clearHardwareSensorControls('Esta cámara no reporta controles físicos UVC configurables.');
        return;
    }

    const supported = HW_SENSOR_SPEC.filter((spec) => {
        const cap = caps[spec.key];
        return cap && typeof cap === 'object' && Number.isFinite(cap.min) && Number.isFinite(cap.max) && cap.max > cap.min;
    });

    if (supported.length === 0) {
        clearHardwareSensorControls('Esta cámara usa control totalmente automático en Windows (sin controles UVC expuestos).');
        return;
    }

    DOM.hwSensorHint.textContent = `${supported.length} control(es) físico(s) detectado(s) en tu lente:`;
    const initialDefaults = {};

    for (const spec of supported) {
        const cap = caps[spec.key];
        const step = Number.isFinite(cap.step) && cap.step > 0 ? cap.step : ((cap.max - cap.min) / 100);
        const curVal = Number.isFinite(settings[spec.key]) ? settings[spec.key] : ((cap.min + cap.max) / 2);
        initialDefaults[spec.key] = curVal;

        const group = document.createElement('div');
        group.className = 'slider-group';
        const decimals = step < 1 ? 1 : 0;

        const labelRow = document.createElement('div');
        labelRow.className = 'slider-label';
        const titleSpan = document.createElement('span');
        const titleIcon = document.createElement('i');
        titleIcon.className = `fas ${spec.icon}`;
        titleSpan.append(titleIcon, document.createTextNode(` ${spec.label}`));
        const badge = document.createElement('span');
        badge.className = 'slider-val-badge';
        badge.textContent = Number(curVal).toFixed(decimals);
        labelRow.append(titleSpan, badge);

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'pro-slider';
        slider.min = String(cap.min);
        slider.max = String(cap.max);
        slider.step = String(step);
        slider.value = String(curVal);

        slider.addEventListener('input', async (e) => {
            const nextVal = parseFloat(e.target.value);
            badge.textContent = Number(nextVal).toFixed(decimals);
            const adv = { [spec.key]: nextVal };
            if (spec.modeKey && Array.isArray(caps[spec.modeKey]) && caps[spec.modeKey].includes(spec.manualMode)) {
                adv[spec.modeKey] = spec.manualMode;
            }
            try {
                await track.applyConstraints({ advanced: [adv] });
            } catch (_) {
                try { await track.applyConstraints(adv); } catch (__) {}
            }
        });

        group.append(labelRow, slider);
        DOM.hwSensorList.appendChild(group);
    }

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'action-btn';
    resetBtn.style.cssText = 'width: 100%; justify-content: center; font-size: 0.76rem; margin-top: 2px;';
    resetBtn.innerHTML = '<i class="fas fa-rotate-left"></i> Restaurar Sensor Automático';
    resetBtn.addEventListener('click', async () => {
        const adv = {};
        for (const spec of supported) {
            if (spec.modeKey && Array.isArray(caps[spec.modeKey]) && caps[spec.modeKey].includes('continuous')) {
                adv[spec.modeKey] = 'continuous';
            } else if (Number.isFinite(initialDefaults[spec.key])) {
                adv[spec.key] = initialDefaults[spec.key];
            }
        }
        try { await track.applyConstraints({ advanced: [adv] }); } catch (_) {}
        setTimeout(() => refreshHardwareSensorControls(track), 120);
        showToast('Controles físicos del sensor restaurados');
    });
    DOM.hwSensorList.appendChild(resetBtn);
}


function stopCamera(options = {}) {
    if (!options || !options.preserveConnectSeq) {
        connectIpSeq++;
    }
    activeMobileStreamToken = null;
    activeUsbPhoneIp = '';
    stopRealFpsTracker();
    stopAllExtraCameraStreams();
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

    cancelNextMasterRender();
    cancelNextStreamLoop();
    activeStreamLoopFn = null;
    DOM.outputCtx.clearRect(0, 0, DOM.outputCanvas.width, DOM.outputCanvas.height);
    DOM.outputCanvas.style.filter = '';
    DOM.webcamVideo.style.filter = '';
    DOM.webcamVideo.style.opacity = '0';
    state.lastFilterString = '';

    state.isIpCamera = false;
    state.useDirectMobileStream = false;
    state.mobileCodec = null;
    state.activeIpCameraUrl = '';
    phoneH264Player?.reset();
    resetPhoneVideoDelay();
    syncPhoneCodecUI();
    state.isCameraRunning = false;
    if (window.electronAPI && window.electronAPI.stopMobileStream) {
        window.electronAPI.stopMobileStream(state.outputStreamEnabled !== false).catch(() => {});
    }
    syncDirectMobileBridgeMode();
    clearHardwareSensorControls();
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
function findMatchingSceneForScreen(wantScreen) {
    if (!Array.isArray(state.scenes) || state.scenes.length === 0) return null;
    const preferredId = wantScreen ? state.lastScreenSceneId : state.lastCameraSceneId;
    if (preferredId) {
        const pref = state.scenes.find(s => s.id === preferredId && Boolean(s.config?.isScreenSharing) === Boolean(wantScreen));
        if (pref) return pref;
    }
    return state.scenes.find(s => Boolean(s.config?.isScreenSharing) === Boolean(wantScreen)) || null;
}

function syncActiveSceneHighlightToMode(wantScreen) {
    if (!Array.isArray(state.scenes) || state.scenes.length === 0) return;
    const current = state.scenes.find(s => s.id === state.activeSceneId);
    if (current) {
        if (current.config?.isScreenSharing) state.lastScreenSceneId = current.id;
        else state.lastCameraSceneId = current.id;
    }
    if (current && Boolean(current.config?.isScreenSharing) === Boolean(wantScreen)) {
        return;
    }
    const match = findMatchingSceneForScreen(wantScreen);
    state.activeSceneId = match ? match.id : null;
    saveScenesToStorage();
    renderSceneControllerUI();
}

async function toggleScreenShare(options = {}) {
    const opts = (options && typeof options === 'object' && !('target' in options)) ? options : {};
    const skipRecModeSync = Boolean(opts.skipRecModeSync);
    const silent = Boolean(opts.silent);

    if (state.isScreenSharing) {
        if (state.screenStream) {
            state.screenStream.getTracks().forEach(t => t.stop());
            state.screenStream = null;
        }
        if (DOM.screenShareVideo) DOM.screenShareVideo.srcObject = null;
        state.isScreenSharing = false;
        state.sceneShowScreen = false;
        state.cameraPipActive = false;
        if (DOM.pipToggle) DOM.pipToggle.checked = false;
        if (DOM.pipControls) DOM.pipControls.style.display = 'none';
        DOM.screenShareBtn?.classList.remove('btn-active-primary');
        DOM.quickPipBtn?.classList.remove('btn-active-primary');
        DOM.nativePipBtn?.classList.remove('btn-active-primary');
        syncFloatingPipState();
        updateDisplayMode();

        if (!skipRecModeSync && !state.isRecording) {
            state.pipRecMode = 'camera';
            state.outputSource = 'camera';
            try { localStorage.setItem('edmacam-pip-rec-mode', state.pipRecMode); } catch (_) {}
            syncActiveSceneHighlightToMode(false);
            syncDockControlsFromState();
            scheduleSaveStudioPrefs();
        }

        if (state.userEnabledSystemAudio && DOM.systemAudioToggle?.checked) {
            // Reanudar loopback solo si el usuario activó explícitamente Audio del Sistema
            startSystemAudioCapture().catch(() => {});
        } else {
            stopSystemAudioCapture(true);
            if (DOM.systemAudioToggle) DOM.systemAudioToggle.checked = false;
            if (DOM.systemAudioControls) DOM.systemAudioControls.style.display = 'none';
        }

        if (!silent) showToast('Captura de escritorio finalizada');
        return true;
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
            state.sceneShowScreen = true;

            // Conectar directamente el audio del escritorio/YouTube al motor de grabación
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

            if (!skipRecModeSync && !state.isRecording) {
                if (state.pipRecMode === 'camera') {
                    state.pipRecMode = 'full';
                    try { localStorage.setItem('edmacam-pip-rec-mode', state.pipRecMode); } catch (_) {}
                }
                state.outputSource = 'screen';
                syncActiveSceneHighlightToMode(true);
                syncDockControlsFromState();
                scheduleSaveStudioPrefs();
            }

            const videoTrack = state.screenStream.getVideoTracks()[0];
            if (videoTrack) {
                videoTrack.onended = () => {
                    if (state.isScreenSharing) toggleScreenShare();
                };
            }
            syncFloatingPipState();
            updateDisplayMode();
            if (!silent) showToast('🖥️ Escritorio activo con miniatura flotante (arrastrable)', 'fa-desktop');
            return true;
        } catch (err) {
            console.warn('Screen share error or cancelled:', err);
            if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
                showToast('Error al capturar pantalla: ' + err.message, 'fa-triangle-exclamation');
            } else {
                showToast('Captura de pantalla cancelada');
            }
            return false;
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

// ==================== CHROMA KEY & CUSTOM BACKGROUND SIZING ====================
function drawCustomBgImage(targetCtx, img, w, h) {
    targetCtx.save();
    targetCtx.fillStyle = '#0f172a';
    targetCtx.fillRect(0, 0, w, h);

    const iw = img.naturalWidth || img.videoWidth || img.width || 0;
    const ih = img.naturalHeight || img.videoHeight || img.height || 0;
    if (!iw || !ih) {
        targetCtx.restore();
        return;
    }

    const scaleW = Math.max(0.1, Math.min(2.0, Number(state.customBgWidthScale) || 1.0));
    const scaleH = Math.max(0.1, Math.min(2.0, Number(state.customBgHeightScale) || 1.0));
    const mode = state.customBgFitMode || 'cover';

    let baseW = w;
    let baseH = h;
    if (mode !== 'stretch') {
        const srcRatio = iw / ih;
        const dstRatio = w / Math.max(1, h);
        if (mode === 'contain') {
            if (srcRatio > dstRatio) {
                baseW = w;
                baseH = w / srcRatio;
            } else {
                baseH = h;
                baseW = h * srcRatio;
            }
        } else {
            // 'cover': fills frame proportionally, then scales X/Y independently via Width/Height sliders
            if (srcRatio > dstRatio) {
                baseH = h;
                baseW = h * srcRatio;
            } else {
                baseW = w;
                baseH = w / srcRatio;
            }
        }
    }

    const drawW = baseW * scaleW;
    const drawH = baseH * scaleH;
    const drawX = (w - drawW) / 2;
    const drawY = (h - drawH) / 2;
    targetCtx.drawImage(img, drawX, drawY, drawW, drawH);
    targetCtx.restore();
}

function drawChromaReplacementBg(targetCtx, w, h) {
    const mode = String(state.chromaBgType || 'preset:cyber');
    if (mode.startsWith('preset:')) {
        drawPresetBackground(targetCtx, w, h, mode.slice(7));
        return;
    }
    if (mode.startsWith('animated:')) {
        drawProceduralBackground(targetCtx, w, h, mode.slice(9));
        return;
    }
    if (mode === 'gradient') {
        const grad = targetCtx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, state.gradientColors?.[0] || '#6366f1');
        grad.addColorStop(1, state.gradientColors?.[1] || '#a855f7');
        targetCtx.fillStyle = grad;
        targetCtx.fillRect(0, 0, w, h);
        return;
    }
    if (mode === 'color') {
        targetCtx.fillStyle = state.solidBgColor || '#0f172a';
        targetCtx.fillRect(0, 0, w, h);
        return;
    }
    if (mode === 'custom' && state.customBgImage) {
        drawCustomBgImage(targetCtx, state.customBgImage, w, h);
        return;
    }
    drawPresetBackground(targetCtx, w, h, 'cyber');
}

function drawStageBackground(targetCtx, w, h, liveFilter, activeVideoSource, bypassWhenPip = false) {
    switch (state.bgMode) {
        case 'none':
            if (!bypassWhenPip) {
                targetCtx.save();
                if (liveFilter !== 'none') targetCtx.filter = liveFilter;
                if (activeVideoSource) drawVideoCover(targetCtx, activeVideoSource, 0, 0, w, h);
                targetCtx.restore();
            } else {
                const bgGrad = targetCtx.createLinearGradient(0, 0, w, h);
                bgGrad.addColorStop(0, '#0f172a');
                bgGrad.addColorStop(1, '#020617');
                targetCtx.fillStyle = bgGrad;
                targetCtx.fillRect(0, 0, w, h);
            }
            break;

        case 'blur':
            updateFastBlurCanvas(liveFilter);
            targetCtx.drawImage(fastBlurCanvas, 0, 0, w, h);
            break;

        case 'animated':
            drawProceduralBackground(targetCtx, w, h, state.animatedBgType);
            break;

        case 'presets':
            drawPresetBackground(targetCtx, w, h, state.activeBgPreset);
            break;

        case 'gradient': {
            const grad = targetCtx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, state.gradientColors[0]);
            grad.addColorStop(1, state.gradientColors[1]);
            targetCtx.fillStyle = grad;
            targetCtx.fillRect(0, 0, w, h);
            break;
        }

        case 'color':
            targetCtx.fillStyle = state.solidBgColor;
            targetCtx.fillRect(0, 0, w, h);
            break;

        case 'custom':
            if (state.customBgImage) {
                drawCustomBgImage(targetCtx, state.customBgImage, w, h);
            } else {
                targetCtx.fillStyle = '#0f172a';
                targetCtx.fillRect(0, 0, w, h);
            }
            break;

        case 'chroma':
            drawChromaReplacementBg(targetCtx, w, h);
            break;
    }
}

function applyChromaKeyPassFast(sourceVideo, outCtx, outWidth, outHeight) {
    const aspect = outWidth / Math.max(1, outHeight);
    const cw = aspect >= 1 ? 360 : Math.max(200, Math.round(360 * aspect));
    const ch = aspect >= 1 ? Math.max(200, Math.round(360 / aspect)) : 360;
    if (chromaCanvas.width !== cw || chromaCanvas.height !== ch) {
        chromaCanvas.width = cw;
        chromaCanvas.height = ch;
    }

    chromaCtx.clearRect(0, 0, cw, ch);
    drawVideoCover(chromaCtx, sourceVideo, 0, 0, cw, ch);
    const imgData = chromaCtx.getImageData(0, 0, cw, ch);
    const data = imgData.data;

    const hex = String(state.chromaKeyColor || '#00ff00').replace('#', '');
    const keyR = parseInt(hex.substring(0, 2), 16) || 0;
    const keyG = parseInt(hex.substring(2, 4), 16) || 0;
    const keyB = parseInt(hex.substring(4, 6), 16) || 0;

    const keyY = (77 * keyR + 150 * keyG + 29 * keyB) >> 8;
    const keyCb = (-43 * keyR - 85 * keyG + 128 * keyB) >> 8;
    const keyCr = (128 * keyR - 107 * keyG - 21 * keyB) >> 8;
    const isChromaticKey = (keyCb * keyCb + keyCr * keyCr) > 256; // Hue chroma vs dark/gray backdrop
    const isGreenDominant = isChromaticKey && (keyG > keyR + 18) && (keyG > keyB + 18);
    const isBlueDominant = isChromaticKey && (keyB > keyR + 18) && (keyB > keyG + 18);

    const tol = isChromaticKey ? (state.chromaTolerance * 1.45) : (state.chromaTolerance * 1.35);
    const smooth = Math.max(1, state.chromaSmoothness * 1.4);
    const tolSq = tol * tol;
    const edgeSq = (tol + smooth) * (tol + smooth);

    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const y = (77 * r + 150 * g + 29 * b) >> 8;
        const cb = (-43 * r - 85 * g + 128 * b) >> 8;
        const cr = (128 * r - 107 * g - 21 * b) >> 8;

        const dCb = cb - keyCb;
        const dCr = cr - keyCr;
        const dY = y - keyY;
        const cDistSq = dCb * dCb + dCr * dCr;
        const distSq = isChromaticKey
            ? (cDistSq + ((10 * dY * dY) >> 7))
            : (((218 * dY * dY) >> 8) + ((460 * cDistSq) >> 8));

        if (distSq <= tolSq) {
            data[i + 3] = 0;
        } else if (distSq < edgeSq) {
            const dist = Math.sqrt(distSq);
            const alphaNorm = Math.min(1, Math.max(0, (dist - tol) / smooth));
            data[i + 3] = Math.round(alphaNorm * 255);
            // Gentle spill suppression on edge pixels
            if (isGreenDominant) {
                const maxRB = Math.max(r, b);
                if (g > maxRB) data[i + 1] = Math.round(maxRB + (g - maxRB) * alphaNorm);
            } else if (isBlueDominant) {
                const maxRG = Math.max(r, g);
                if (b > maxRG) data[i + 2] = Math.round(maxRG + (b - maxRG) * alphaNorm);
            }
        }
    }
    chromaCtx.putImageData(imgData, 0, 0);
    if (state.glowEnabled) {
        outCtx.save();
        outCtx.shadowColor = state.glowColor;
        outCtx.shadowBlur = Math.min(8, state.glowWidth * 1.5);
        outCtx.drawImage(chromaCanvas, 0, 0, outWidth, outHeight);
        outCtx.restore();
    }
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

// ==================== UNIVERSAL ASPECT-RATIO CONTAIN PAINTER ====================
// Shows full source with letterbox/pillarbox (black bars) to preserve complete content without cropping
function drawVideoContain(targetCtx, source, dx, dy, dw, dh) {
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
        
        // Fill background with black bars
        targetCtx.fillStyle = '#07090e';
        targetCtx.fillRect(dx, dy, dw, dh);
        
        if (Math.abs(srcRatio - dstRatio) < 0.04) {
            // Perfect match: Draw full frame directly
            targetCtx.drawImage(source, 0, 0, srcW, srcH, dx, dy, dw, dh);
            return;
        }
        
        // Contain mode: adjust destination to fit entire source
        let fitW = dw, fitH = dh, fitX = dx, fitY = dy;
        if (srcRatio > dstRatio) {
            // Source is wider: letterbox top/bottom
            fitW = dw;
            fitH = dw / srcRatio;
            fitY = dy + (dh - fitH) / 2;
        } else {
            // Source is taller: pillarbox left/right
            fitH = dh;
            fitW = dh * srcRatio;
            fitX = dx + (dw - fitW) / 2;
        }
        
        targetCtx.drawImage(source, 0, 0, srcW, srcH, fitX, fitY, fitW, fitH);
    } catch (_) {
        try { targetCtx.drawImage(source, dx, dy, dw, dh); } catch (e) {}
    }
}

// ==================== ZERO-LAG GPU TRANSFORM & BYPASS SYSTEM ====================
// Digital Zoom, Flips, and Rotation are handled by the GPU compositor via CSS 3D Transforms
// on the raw hardware video element, ensuring 0ms latency even in 1080p mode!
function getEffectiveMainFraming() {
    const baseZoom = Number(state.zoom) || 1.0;
    const zoom = state.centerStageEnabled ? Math.max(baseZoom, 1.32) : baseZoom;
    const maxPan = state.centerStageEnabled ? Math.max(0, 0.5 - (0.5 / zoom)) : 0;
    const panX = state.centerStageEnabled ? Math.max(-maxPan, Math.min(maxPan, Number(state.centerStagePanX) || 0)) : 0;
    const panY = state.centerStageEnabled ? Math.max(-maxPan, Math.min(maxPan, Number(state.centerStagePanY) || 0)) : 0;
    return { zoom, panX, panY };
}

function applyTransformToElements() {
    const framing = getEffectiveMainFraming();
    const scaleX = framing.zoom * (state.flipH ? -1 : 1);
    const scaleY = framing.zoom * (state.flipV ? -1 : 1);
    const rot = state.rotation;

    const isNeutral = (framing.zoom === 1.0 && framing.panX === 0 && framing.panY === 0 && !state.flipH && !state.flipV && rot === 0);
    const transformStr = isNeutral
        ? 'none'
        : `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}) rotate(${rot}deg) translate(${(framing.panX * 100).toFixed(2)}%, ${(framing.panY * 100).toFixed(2)}%) translateZ(0)`;

    if (DOM.webcamVideo && DOM.webcamVideo.style.transform !== transformStr) {
        DOM.webcamVideo.style.transform = transformStr;
        DOM.webcamVideo.style.transformOrigin = 'center center';
    }
    state.visualStateRev++;
}

function isMultiCamActive() {
    return Boolean(state.multiCamEnabled && Array.isArray(state.activeExtraCameras) && state.activeExtraCameras.length > 0);
}

// ============================================================================
// ARCHITECTURE LOCK (ZERO-LAG GPU PASSTHROUGH) — DO NOT REGRESS
// Preview passthrough MUST stay decoupled from `isOutputStreamRunning` and
// `isRecording`. Only canvas-only overlays/virtual-bg/PiP/screen should return
// true here. Filters/LUTs/zoom/rotation run natively on `<video>` via GPU CSS.
// ============================================================================
function needsCanvasStageDisplay() {
    return Boolean(
        state.isIpCamera ||
        state.bgMode !== 'none' ||
        state.emojiMaskActive ||
        state.cameraPipActive ||
        isMultiCamActive() ||
        (state.isScreenSharing && state.sceneShowScreen) ||
        state.lowerThirdsActive ||
        state.watermarkActive ||
        state.vignette > 0
    );
}

// Returns true if any visual effect is active that requires canvas rendering.
function needsCanvasRendering() {
    return needsCanvasStageDisplay();
}

// Ultra-fast background-only bokeh blur at 1/4 resolution (excludes subject before blurring so no halo bleeds out)
let lastFastBlurKey = '';
function updateFastBlurCanvas(liveFilter) {
    const src = getActiveVideoSource();
    if (!src) return;
    const bw = fastBlurCanvas.width;
    const bh = fastBlurCanvas.height;
    const frameKey = state.isIpCamera ? Math.floor(performance.now() / 28) : state.cameraFrameSeq;
    const blurKey = `${frameKey}|${state.segmentationSeq}|${state.segmentationMask ? 1 : 0}|${state.blurAmount}|${liveFilter}|${bw}x${bh}`;
    if (blurKey === lastFastBlurKey) return;
    lastFastBlurKey = blurKey;

    if (blurBgOnlyCanvas.width !== bw || blurBgOnlyCanvas.height !== bh) {
        blurBgOnlyCanvas.width = bw;
        blurBgOnlyCanvas.height = bh;
    }

    const scaledBlur = Math.max(2, Math.round(state.blurAmount / 3));
    const filterCss = (liveFilter !== 'none') ? `blur(${scaledBlur}px) ${liveFilter}` : `blur(${scaledBlur}px)`;

    // 1. Capture raw frame into blurBgOnlyCanvas and erase the person (+ margin) before any blur runs
    blurBgOnlyCtx.clearRect(0, 0, bw, bh);
    drawVideoCover(blurBgOnlyCtx, src, 0, 0, bw, bh);

    if (state.segmentationMask) {
        blurBgOnlyCtx.save();
        blurBgOnlyCtx.globalCompositeOperation = 'destination-out';
        blurBgOnlyCtx.filter = 'blur(3.5px)';
        blurBgOnlyCtx.drawImage(state.segmentationMask, 0, 0, bw, bh);
        blurBgOnlyCtx.restore();

        // 2. Tiny 48x27 opaque color-bleed fill behind erased subject (1,296 px vs two heavy blur(20px) passes)
        const fw = blurFillCanvas.width;
        const fh = blurFillCanvas.height;
        blurFillCtx.clearRect(0, 0, fw, fh);
        blurFillCtx.save();
        blurFillCtx.filter = 'blur(3px)';
        blurFillCtx.drawImage(blurBgOnlyCanvas, 0, 0, fw, fh);
        blurFillCtx.filter = 'none';
        blurFillCtx.globalCompositeOperation = 'destination-over';
        blurFillCtx.drawImage(blurFillCanvas, 0, 0, fw, fh);
        blurFillCtx.drawImage(blurFillCanvas, 0, 0, fw, fh);
        blurFillCtx.fillStyle = '#0f172a';
        blurFillCtx.fillRect(0, 0, fw, fh);
        blurFillCtx.restore();

        // 3. Draw soft fill base + single background blur pass (zero subject halo at ~10x lower GPU cost)
        fastBlurCtx.clearRect(0, 0, bw, bh);
        fastBlurCtx.save();
        if (liveFilter !== 'none') fastBlurCtx.filter = liveFilter;
        fastBlurCtx.drawImage(blurFillCanvas, 0, 0, bw, bh);
        fastBlurCtx.filter = filterCss;
        fastBlurCtx.drawImage(blurBgOnlyCanvas, 0, 0, bw, bh);
        fastBlurCtx.restore();
    } else {
        // Fallback while MediaPipe finishes initializing: draw full frame slightly edge-extended
        const bleed = scaledBlur * 2;
        fastBlurCtx.clearRect(0, 0, bw, bh);
        fastBlurCtx.save();
        fastBlurCtx.filter = filterCss;
        fastBlurCtx.drawImage(blurBgOnlyCanvas, -bleed, -bleed, bw + bleed * 2, bh + bleed * 2);
        fastBlurCtx.restore();
    }
}

// Returns the unified CSS filter string for live GPU canvas baking &Passthrough
function getLiveFilterString() {
    if (state.comparingOriginal) return 'none';
    let filterParts = [];
    if (state.brightness !== 100) filterParts.push(`brightness(${state.brightness}%)`);
    if (state.contrast !== 100) filterParts.push(`contrast(${state.contrast}%)`);
    if (state.saturation !== 100) filterParts.push(`saturate(${state.saturation}%)`);
    if (state.temperature !== 0) filterParts.push(`hue-rotate(${state.temperature * 0.4}deg)`);
    if (state.beautyLevel > 0) {
        // Refined GPU skin smoothing without over-blurring facial features
        const blurPx = Math.max(0.2, (state.beautyLevel * 0.018)).toFixed(2);
        const contrastComp = (100 + state.beautyLevel * 0.05).toFixed(1);
        filterParts.push(`blur(${blurPx}px) contrast(${contrastComp}%)`);
    }
    if ((state.beautyGlow || 0) > 0) {
        const g = state.beautyGlow;
        const brightPct = (100 + g * 0.18).toFixed(1);
        const contrastPct = (100 + g * 0.06).toFixed(1);
        filterParts.push(`brightness(${brightPct}%) contrast(${contrastPct}%)`);
    }
    if ((state.beautyWarmth || 0) > 0) {
        const w = state.beautyWarmth;
        const sepiaPct = (w * 0.14).toFixed(1);
        const satPct = (100 + w * 0.22).toFixed(1);
        const hueDeg = (-w * 0.04).toFixed(1);
        filterParts.push(`sepia(${sepiaPct}%) saturate(${satPct}%) hue-rotate(${hueDeg}deg)`);
    }

    switch (state.activeLUT) {
        case 'iphone-vivid': filterParts.push('saturate(124%) contrast(108%) brightness(105%)'); break;
        case 'tiktok-glow': filterParts.push('brightness(108%) contrast(104%) saturate(118%) sepia(8%)'); break;
        case 'daylight': filterParts.push('brightness(107%) contrast(105%) saturate(112%) hue-rotate(4deg)'); break;
        case 'moody': filterParts.push('contrast(122%) saturate(92%) brightness(96%)'); break;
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
        state.beautyLevel > 0 ||
        (state.beautyGlow || 0) > 0 ||
        (state.beautyWarmth || 0) > 0
    );
    const transformActive = (
        state.zoom !== 1 ||
        state.flipH ||
        state.flipV ||
        state.rotation !== 0 ||
        state.pipZoom !== 1 ||
        state.pipFlipH ||
        state.pipFlipV ||
        state.pipRotation !== 0
    );
    return (
        state.bgMode !== 'none' ||
        state.emojiMaskActive ||
        state.cameraPipActive ||
        isMultiCamActive() ||
        state.isScreenSharing ||
        state.lowerThirdsActive ||
        state.watermarkActive ||
        state.vignette > 0 ||
        filterActive ||
        transformActive ||
        (state.isOutputStreamRunning && state.outputStreamEnabled) ||
        state.isRecording
    );
}

// Controls whether external 'edmacam PRO' output sends clean Full-Frame Camera or Screen Capture
function setOutputSource(source) {
    state.outputSource = source;
    if (DOM.streamSourceCameraBtn && DOM.streamSourceScreenBtn) {
        if (source === 'camera') {
            DOM.streamSourceCameraBtn.style.background = '#6366f1';
            DOM.streamSourceCameraBtn.style.color = '#ffffff';
            DOM.streamSourceCameraBtn.style.fontWeight = '600';
            DOM.streamSourceScreenBtn.style.background = 'transparent';
            DOM.streamSourceScreenBtn.style.color = '#94a3b8';
            DOM.streamSourceScreenBtn.style.fontWeight = '500';

            if (state.isScreenSharing) {
                toggleScreenShare();
            }
            showToast('📷 edmacam PRO: Transmitiendo SOLO tu cámara con efectos', 'fa-video');
        } else {
            DOM.streamSourceScreenBtn.style.background = '#6366f1';
            DOM.streamSourceScreenBtn.style.color = '#ffffff';
            DOM.streamSourceScreenBtn.style.fontWeight = '600';
            DOM.streamSourceCameraBtn.style.background = 'transparent';
            DOM.streamSourceCameraBtn.style.color = '#94a3b8';
            DOM.streamSourceCameraBtn.style.fontWeight = '500';
            showToast('🖥️ edmacam PRO: Transmitiendo pantalla compartida con miniatura', 'fa-desktop');
        }
    }
    scheduleSaveStudioPrefs();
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

function syncRingLightOverlay() {
    if (!window.electronAPI?.updateRingLight) return;
    window.electronAPI.updateRingLight({
        enabled: Boolean(state.ringLightEnabled),
        color: state.ringLightColor || '#ffffff',
        intensity: Number.isFinite(state.ringLightIntensity) ? state.ringLightIntensity : 85,
        size: Number.isFinite(state.ringLightSize) ? state.ringLightSize : 90
    });
}

function syncCustomBgVideoPlayback() {
    if (!state.customBgIsVideo || !state.customBgImage || typeof state.customBgImage.play !== 'function') return;
    const isUsingCustomBg = Boolean(
        state.isCameraRunning &&
        (state.bgMode === 'custom' || (state.bgMode === 'chroma' && state.chromaBgType === 'custom'))
    );
    if (isUsingCustomBg) {
        if (state.customBgImage.paused) state.customBgImage.play().catch(() => {});
    } else {
        if (!state.customBgImage.paused) state.customBgImage.pause();
    }
}

// Cached display state to eliminate DOM thrashing and style recalculations
let currentDisplayMode = '';
function updateDisplayMode() {
    syncCropDim();
    if (!DOM.webcamVideo || !DOM.outputCanvas) return;
    state.visualStateRev++;

    if (!state.isCameraRunning) {
        if (currentDisplayMode !== 'stopped') {
            currentDisplayMode = 'stopped';
            DOM.webcamVideo.style.opacity = '0';
            DOM.outputCanvas.style.opacity = '0';
        }
        return;
    }

    const canHardwareBypass = Boolean(!needsCanvasStageDisplay());

    if (canHardwareBypass) {
        currentDisplayMode = 'bypass';
        DOM.webcamVideo.style.display = 'block';
        DOM.webcamVideo.style.zIndex = '2';
        DOM.webcamVideo.style.opacity = '1';
        DOM.outputCanvas.style.zIndex = '1';
        DOM.outputCanvas.style.opacity = '0';
        applyLiveFilter(DOM.webcamVideo);
    } else {
        currentDisplayMode = 'running';
        DOM.outputCanvas.style.display = 'block';
        DOM.outputCanvas.style.zIndex = '2';
        DOM.outputCanvas.style.opacity = '1';
        DOM.outputCanvas.style.filter = '';

        DOM.webcamVideo.style.display = state.isIpCamera ? 'none' : 'block';
        DOM.webcamVideo.style.zIndex = '1';
        DOM.webcamVideo.style.opacity = '0';
        DOM.webcamVideo.style.filter = '';
        if (!state.isIpCamera && DOM.webcamVideo.srcObject && DOM.webcamVideo.paused) {
            DOM.webcamVideo.play().catch(() => {});
        }
    }

    if (typeof syncCustomBgVideoPlayback === 'function') syncCustomBgVideoPlayback();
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
        updateSystemStatus(`EN VIVO - ${state.targetWidth}×${state.targetHeight}`, true);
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
    if (!videoEl || state.isIpCamera) return;

    if ('requestVideoFrameCallback' in videoEl) {
        const onFrame = (now, metadata) => {
            if (!state.isCameraRunning) return;
            state.cameraFrameSeq++;
            state.cameraFrameCount++;
            const hiddenBridgeActive = Boolean((state.isMainWindowHidden || document.hidden) && state.isOutputStreamRunning && state.outputStreamEnabled);
            if ((currentDisplayMode === 'running' || state.isRecording || hiddenBridgeActive) && !isRenderingMasterFrame) {
                queueMicrotask(() => {
                    const stillHiddenBridge = Boolean((state.isMainWindowHidden || document.hidden) && state.isOutputStreamRunning && state.outputStreamEnabled);
                    if (state.isCameraRunning && (currentDisplayMode === 'running' || state.isRecording || stillHiddenBridge) && !isRenderingMasterFrame) {
                        renderMasterLoop(true);
                    }
                });
            }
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

let lastCutoutKey = '';
function updatePersonCutout(w, h, liveFilter, activeVideoSource) {
    if (!state.segmentationMask || !activeVideoSource) return;
    if (DOM.bgCanvas && (DOM.bgCanvas.width !== w || DOM.bgCanvas.height !== h)) {
        DOM.bgCanvas.width = w;
        DOM.bgCanvas.height = h;
        lastCutoutKey = '';
    }
    const frameKey = state.isIpCamera ? Math.floor(performance.now() / 28) : state.cameraFrameSeq;
    const cutoutKey = `${frameKey}|${state.segmentationSeq}|${liveFilter}|${w}x${h}|${activeVideoSource === DOM.webcamVideo ? 'wc' : 'alt'}`;
    if (cutoutKey === lastCutoutKey) return;
    lastCutoutKey = cutoutKey;

    const smW = smoothMaskCanvas.width;
    const smH = smoothMaskCanvas.height;
    smoothMaskCtx.clearRect(0, 0, smW, smH);
    smoothMaskCtx.filter = 'blur(1.2px)';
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
let isRenderingMasterFrame = false;
function drawBypassFrameToCanvas(targetCtx, w, h, sourceVideo, liveFilter) {
    if (!targetCtx || !sourceVideo) return;
    const framing = getEffectiveMainFraming();
    const hasTransform = (framing.zoom !== 1.0 || framing.panX !== 0 || framing.panY !== 0 || state.flipH || state.flipV || state.rotation !== 0);
    targetCtx.save();
    if (liveFilter !== 'none') targetCtx.filter = liveFilter;
    if (hasTransform) {
        targetCtx.fillStyle = '#000000';
        targetCtx.fillRect(0, 0, w, h);
        targetCtx.translate(w / 2, h / 2);
        targetCtx.scale(framing.zoom, framing.zoom);
        if (state.flipH) targetCtx.scale(-1, 1);
        if (state.flipV) targetCtx.scale(1, -1);
        if (state.rotation !== 0) targetCtx.rotate((state.rotation * Math.PI) / 180);
        if (framing.panX !== 0 || framing.panY !== 0) {
            targetCtx.translate(framing.panX * w, framing.panY * h);
        }
        drawVideoCover(targetCtx, sourceVideo, -w / 2, -h / 2, w, h);
    } else {
        drawVideoCover(targetCtx, sourceVideo, 0, 0, w, h);
    }
    targetCtx.restore();
}

let mobileDirectListenersAttached = false;
let mobilePreviewDecoding = false;
let mobileDimsUpdater = null;
let lastDirectBridgeSig = '';

let phoneH264Player = null;
let phoneH264Disabled = false; // set when this PC could not decode the phone's stream

async function canDecodePhoneH264() {
    return Boolean(!state.phoneForceMjpeg && !phoneH264Disabled && window.PhoneH264 && window.electronAPI?.onMobileH264 && await window.PhoneH264.isSupported());
}

function finishPhoneFrame(captureEpochMs) {
    state.cameraFrameSeq++;
    if (!isRenderingMasterFrame) {
        renderMasterLoop(true);
    }
    trackPhoneVideoDelay(captureEpochMs);
}

/** Draws a decoded frame applying the rotation and mirror chosen on the phone. */
function drawPhoneVideoFrame(frame, meta) {
    if (!state.isCameraRunning || !state.isIpCamera || !state.useDirectMobileStream || !mjpegCtx) return;
    const w = frame.displayWidth;
    const h = frame.displayHeight;
    const sideways = meta.rotation === 90 || meta.rotation === 270;
    mobileDimsUpdater?.(sideways ? h : w, sideways ? w : h);
    if (meta.rotation === 0 && !meta.mirror) {
        mjpegCtx.drawImage(frame, 0, 0, mjpegCanvas.width, mjpegCanvas.height);
    } else {
        mjpegCtx.save();
        mjpegCtx.translate(mjpegCanvas.width / 2, mjpegCanvas.height / 2);
        if (meta.mirror) mjpegCtx.scale(-1, 1);
        mjpegCtx.rotate((meta.rotation * Math.PI) / 180);
        mjpegCtx.drawImage(frame, -w / 2, -h / 2, w, h);
        mjpegCtx.restore();
    }
    finishPhoneFrame(meta.captureEpochMs);
}

async function switchPhoneToJpeg(err) {
    console.warn('No se pudo decodificar el H.264 del teléfono, se usa JPEG:', err);
    phoneH264Disabled = true;
    if (!state.isIpCamera || !state.isCameraRunning) {
        syncPhoneCodecUI();
        return;
    }
    const myConnectSeq = connectIpSeq;
    activeMobileStreamToken = -1;
    const res = await window.electronAPI.startMobileStream(state.activeIpCameraUrl || DOM.ipCamUrlInput?.value || '', { h264: false });
    if (myConnectSeq !== connectIpSeq) return;
    if (res?.success) {
        state.mobileCodec = res.codec;
        activeMobileStreamToken = (res.streamToken !== undefined) ? res.streamToken : null;
    }
    syncDirectMobileBridgeMode();
    syncPhoneCodecUI();
}

function ensurePhoneH264Listeners() {
    if (!window.PhoneH264 || !window.electronAPI?.onMobileH264) return;
    phoneH264Player = window.PhoneH264.createPlayer({
        onFrame: drawPhoneVideoFrame,
        onKeyFrameNeeded: () => window.electronAPI.requestMobileKeyFrame(),
        onFatal: switchPhoneToJpeg
    });
    window.electronAPI.onMobileH264((packet) => {
        if (activeMobileStreamToken !== null && packet?.streamToken != null && packet.streamToken !== activeMobileStreamToken) {
            return;
        }
        phoneH264Player.push(packet);
    });
    window.electronAPI.onMobileCodec((codec, meta) => {
        if (meta && meta.streamToken !== undefined && meta.streamToken !== null) {
            activeMobileStreamToken = meta.streamToken;
        }
        if (codec !== 'h264') {
            phoneH264Player?.reset();
        }
        state.mobileCodec = codec;
        syncDirectMobileBridgeMode();
        syncPhoneCodecUI();
    });
}

function ensureMobileDirectListeners(updateDimsFn) {
    mobileDimsUpdater = updateDimsFn;
    if (mobileDirectListenersAttached) return;
    if (!window.electronAPI || !window.electronAPI.onMobileFrame) return;
    mobileDirectListenersAttached = true;
    ensurePhoneH264Listeners();

    window.electronAPI.onMobileFrame(async (jpegBytes, meta) => {
        if (activeMobileStreamToken !== null && meta?.streamToken != null && meta.streamToken !== activeMobileStreamToken) {
            window.electronAPI.ackMobilePreviewFrame?.();
            return;
        }
        if (!state.isCameraRunning || !state.isIpCamera || !state.useDirectMobileStream) {
            window.electronAPI.ackMobilePreviewFrame?.();
            return;
        }
        const canSkipPreviewDecode = Boolean(
            state.isMainWindowHidden &&
            !state.isRecording &&
            !state.cameraPipActive &&
            syncDirectMobileBridgeMode()
        );
        if (mobilePreviewDecoding || canSkipPreviewDecode) {
            window.electronAPI.ackMobilePreviewFrame?.();
            return;
        }
        mobilePreviewDecoding = true;
        try {
            const blob = new Blob([jpegBytes], { type: 'image/jpeg' });
            const bitmap = await createImageBitmap(blob);
            if (mobileDimsUpdater) mobileDimsUpdater(bitmap.width, bitmap.height);
            if (mjpegCtx && mjpegCanvas) {
                mjpegCtx.drawImage(bitmap, 0, 0, mjpegCanvas.width, mjpegCanvas.height);
            }
            bitmap.close();
            finishPhoneFrame(meta?.captureEpochMs);
        } catch (_) {
        } finally {
            mobilePreviewDecoding = false;
            window.electronAPI.ackMobilePreviewFrame?.();
        }
    });

    window.electronAPI.onMobileStats?.((stats) => {
        if (!state.isCameraRunning || !state.isIpCamera || !state.useDirectMobileStream) return;
        state.cameraFps = Number(stats?.fps || 0);
        updateFpsUI(state.cameraFps);
    });
}

function syncDirectMobileBridgeMode() {
    const canDirect = Boolean(
        state.isIpCamera &&
        state.isCameraRunning &&
        state.useDirectMobileStream &&
        state.mobileCodec !== 'h264' && // the bridge only understands JPEG
        state.outputStreamEnabled &&
        !checkHasActiveEffects() &&
        !state.isScreenSharing &&
        !state.lowerThirdsActive &&
        !state.watermarkActive &&
        state.vignette === 0 &&
        !isMultiCamActive() &&
        !state.cameraPipActive &&
        getLiveFilterString() === 'none' &&
        Number(state.zoom || 1) === 1 &&
        Number(state.panX || 0) === 0 &&
        Number(state.panY || 0) === 0 &&
        !state.flipV
    );

    const cfg = {
        directOutput: canDirect,
        rotationDeg: Number(state.rotation || 0),
        mirrorH: Boolean(state.flipH),
        fitMode: 'cover',
        outputEnabled: state.outputStreamEnabled !== false
    };
    const sig = `${cfg.directOutput}|${cfg.rotationDeg}|${cfg.mirrorH}|${cfg.outputEnabled}`;
    if (sig !== lastDirectBridgeSig) {
        lastDirectBridgeSig = sig;
        window.electronAPI?.setMobileTransform?.(cfg);
    }
    return canDirect;
}

// ============================================================================
// ARCHITECTURE LOCK (BRIDGE & RECORDING SCHEDULING) — DO NOT REGRESS
// 1. NEVER call `.toBlob()` on `DOM.outputCanvas` directly (always copy to
//    offscreen `output720Canvas` first so display compositor texture never stalls).
// 2. Keep bridge dispatch capped at >=33ms (30 FPS) and >=66ms (15 FPS) while
//    recording, skipped whenever `cameraFrameSeq` has not advanced.
// 3. NEVER put `state.isRecording` into `hasContinuousRedraw` or redraw
//    `recordingCanvas` on duplicate camera frames.
// ============================================================================
function dispatchBridgeFrame(sourceCanvasOrVideo, liveFilter, useBypassDraw) {
    if (syncDirectMobileBridgeMode()) {
        return;
    }
    if (!(state.isOutputStreamRunning && state.outputStreamEnabled && state.outputWs && state.outputWs.readyState === WebSocket.OPEN && !state.outputSending)) {
        return;
    }
    if (state.outputWs.bufferedAmount > 131072) return;
    const nowMs = performance.now();
    const minBridgeIntervalMs = state.isRecording ? 100 : 28;
    if (nowMs - state.outputLastSent < minBridgeIntervalMs) return;

    state.outputLastSent = nowMs;
    state.outputLastSentSeq = state.cameraFrameSeq;
    state.outputSending = true;

    if (!output720Canvas) {
        output720Canvas = document.createElement('canvas');
        output720Canvas.width = 1280;
        output720Canvas.height = 720;
        output720Ctx = output720Canvas.getContext('2d', { alpha: false });
        output720Ctx.imageSmoothingEnabled = true;
        output720Ctx.imageSmoothingQuality = 'low';
    }

    if (useBypassDraw) {
        drawBypassFrameToCanvas(output720Ctx, 1280, 720, sourceCanvasOrVideo, liveFilter);
    } else {
        const srcW = sourceCanvasOrVideo.width;
        const srcH = sourceCanvasOrVideo.height;
        const targetW = 1280;
        const targetH = 720;
        const srcAspect = srcW / Math.max(1, srcH);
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
            output720Ctx.clearRect(0, 0, targetW, targetH);
        }
        output720Ctx.drawImage(sourceCanvasOrVideo, drawX, drawY, drawW, drawH);
    }

    output720Canvas.toBlob((blob) => {
        state.outputSending = false;
        if (blob && state.outputStreamEnabled && state.outputWs && state.outputWs.readyState === WebSocket.OPEN && state.outputWs.bufferedAmount < 262144) {
            state.outputWs.send(blob);
        }
    }, 'image/jpeg', 0.65);
}

// Timers and animation frames number their handles separately, so the same number can belong to
// both. Clearing a frame's handle as a timer kills whichever timer has that number: it used to
// stop the face tracking and background AI for good.
let masterRenderIsTimer = false;
let streamLoopIsTimer = false;

function cancelNextMasterRender() {
    if (masterRenderIsTimer) clearTimeout(state.animFrameId);
    else cancelAnimationFrame(state.animFrameId);
}

function cancelNextStreamLoop() {
    if (streamLoopIsTimer) clearTimeout(mjpegAnimId);
    else cancelAnimationFrame(mjpegAnimId);
}

function scheduleStreamLoop(loopFn) {
    streamLoopIsTimer = Boolean(state.isMainWindowHidden || document.hidden);
    mjpegAnimId = streamLoopIsTimer ? setTimeout(loopFn, 16) : requestAnimationFrame(loopFn);
}

function scheduleNextMasterRender() {
    if (masterRenderIsTimer) clearTimeout(state.animFrameId);
    else cancelAnimationFrame(state.animFrameId);
    if (!state.isCameraRunning) return;
    masterRenderIsTimer = Boolean(state.isMainWindowHidden || document.hidden);
    if (masterRenderIsTimer) {
        state.animFrameId = setTimeout(renderMasterLoop, 16);
    } else {
        state.animFrameId = requestAnimationFrame(renderMasterLoop);
    }
}

let lastCameraFrameAt = 0;

/** When the current camera frame was drawn, or now if it has not been drawn yet. */
function getCameraFrameTime() {
    return state.lastRenderedCamSeq === state.cameraFrameSeq && lastCameraFrameAt ? lastCameraFrameAt : performance.now();
}

function renderMasterLoop(forceSensorSync = false) {
    if (!state.isCameraRunning || isRenderingMasterFrame) return;
    const perfNow = performance.now();
    if (!forceSensorSync && (perfNow - (state.lastMasterRenderTime || 0) < 10.5)) {
        scheduleNextMasterRender();
        return;
    }
    isRenderingMasterFrame = true;
    try {
    state.lastMasterRenderTime = perfNow;

    // Render loop FPS meter
    state.frameCount++;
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

    const liveFilter = getLiveFilterString();
    const outputActive = Boolean(state.isOutputStreamRunning && state.outputStreamEnabled);
    const activeVideoSource = getActiveVideoSource();

    // Zero-latency hardware bypass: <video> element displays camera directly on GPU compositor.
    // Canvas work is skipped completely unless recording or dispatching to edmacam PRO bridge.
    if (currentDisplayMode === 'bypass') {
        if (state.isRecording && !state.isRecordingPaused && recordingCanvas && recordingCtx && activeVideoSource) {
            const recNeedsFrame = state.cameraFrameSeq === 0 || state.lastRecordedCamSeq !== state.cameraFrameSeq || state.lastRecordedVisualRev !== state.visualStateRev;
            if (recNeedsFrame) {
                state.lastRecordingCopyAt = perfNow;
                state.lastRecordedCamSeq = state.cameraFrameSeq;
                state.lastRecordedVisualRev = state.visualStateRev;
                const rw = recordingCanvas.width;
                const rh = recordingCanvas.height;
                const framing = getEffectiveMainFraming();
                const hasTransform = (framing.zoom !== 1.0 || framing.panX !== 0 || framing.panY !== 0 || state.flipH || state.flipV || state.rotation !== 0);
                if (liveFilter !== 'none' || hasTransform) {
                    drawBypassFrameToCanvas(recordingCtx, rw, rh, activeVideoSource, liveFilter);
                } else {
                    drawSourceCenterCrop(activeVideoSource, recordingCanvas, recordingCtx);
                }
            }
        }
        if (outputActive && activeVideoSource) {
            const bridgeNeedsSend = state.outputLastSentSeq !== state.cameraFrameSeq || (perfNow - state.outputLastSent >= 250);
            if (bridgeNeedsSend) {
                dispatchBridgeFrame(activeVideoSource, liveFilter, true);
            }
        }
        scheduleNextMasterRender();
        return;
    }

    const canvas = DOM.outputCanvas;
    const ctx = DOM.outputCtx;
    const w = canvas.width;
    const h = canvas.height;
    const hasEffects = checkHasActiveEffects();

    if (!state.isIpCamera && !hasEffects && !state.lowerThirdsActive && !state.watermarkActive && state.vignette === 0 && !outputActive && !state.isRecording) {
        scheduleNextMasterRender();
        return;
    }

    const isScreenActive = Boolean(
        state.isScreenSharing && state.sceneShowScreen && DOM.screenShareVideo && DOM.screenShareVideo.readyState >= 2
    );
    const hasAnimatedBorder = Boolean(
        state.cameraPipActive && (
            state.pipBorderMode === 'argb' ||
            state.pipBorderMode === 'cyber' ||
            state.pipBorderMode === 'pulse' ||
            state.pipVoiceReactive
        )
    );
    const hasAnimatedChroma = Boolean(state.bgMode === 'chroma' && String(state.chromaBgType || '').startsWith('animated:'));
    const hasPlayingCustomVideo = Boolean(
        state.customBgIsVideo &&
        state.customBgImage &&
        (state.bgMode === 'custom' || (state.bgMode === 'chroma' && state.chromaBgType === 'custom'))
    );
    const hasAnimatedLowerThirds = Boolean(
        state.lowerThirdsActive && state.ltAnimation && state.ltAnimation !== 'none'
    );
    const hasContinuousRedraw = Boolean(
        isScreenActive ||
        state.bgMode === 'animated' ||
        hasAnimatedChroma ||
        hasPlayingCustomVideo ||
        hasAnimatedLowerThirds ||
        hasAnimatedBorder ||
        isMultiCamActive()
    );

    if (
        !hasContinuousRedraw &&
        state.cameraFrameSeq > 0 &&
        state.lastRenderedCamSeq === state.cameraFrameSeq &&
        state.lastRenderedVisualRev === state.visualStateRev
    ) {
        scheduleNextMasterRender();
        return;
    }

    if (state.lastRenderedCamSeq !== state.cameraFrameSeq) lastCameraFrameAt = perfNow;
    state.lastRenderedCamSeq = state.cameraFrameSeq;
    state.lastRenderedVisualRev = state.visualStateRev;

    ctx.clearRect(0, 0, w, h);

    // 1. RENDER BASE / BACKGROUND LAYER (Screen share stays untransformed by camera framing)
    if (isScreenActive) {
        drawScreenShareCropped(ctx, DOM.screenShareVideo, 0, 0, w, h);
    }

    ctx.save();
    // Apply digital transformations & Center Stage framing (Center-anchored) to main camera / virtual studio scene
    const canvasFraming = getEffectiveMainFraming();
    ctx.translate(w / 2, h / 2);
    ctx.scale(canvasFraming.zoom, canvasFraming.zoom);
    if (state.flipH) ctx.scale(-1, 1);
    if (state.flipV) ctx.scale(1, -1);
    if (state.rotation !== 0) ctx.rotate((state.rotation * Math.PI) / 180);
    if (canvasFraming.panX !== 0 || canvasFraming.panY !== 0) {
        ctx.translate(canvasFraming.panX * w, canvasFraming.panY * h);
    }
    ctx.translate(-w / 2, -h / 2);

    if (!isScreenActive) {
        drawStageBackground(ctx, w, h, liveFilter, activeVideoSource, state.cameraPipActive);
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
                    ctx.shadowBlur = Math.min(12, state.glowWidth * 2.2);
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

    // Render clean full-frame camera canvas if required by PiP miniature, "Solo Cámara", "Pistas Aparte" or external output
    const isCameraRecordingOnly = Boolean(
        state.isRecording && state.pipRecMode === 'camera' && (state.isScreenSharing || state.cameraPipActive)
    );
    const isSeparateRecording = Boolean(
        state.isRecording && state.pipRecMode === 'separate' && state.isScreenSharing
    );
    const isCameraOutputOnly = Boolean(
        state.isOutputStreamRunning && state.outputSource === 'camera' && state.isScreenSharing
    );
    const hasPipActive = Boolean(state.cameraPipActive || state.isFloatingPipVisible);
    const needsFullFrameCleanCamera = Boolean(
        isCameraRecordingOnly ||
        isSeparateRecording ||
        isCameraOutputOnly
    );
    const needsPipCleanBuffer = Boolean(
        hasPipActive && state.bgMode !== 'none'
    );

    let cleanCameraBuffer = null;
    if (needsFullFrameCleanCamera) {
        cleanCameraBuffer = renderCleanCameraFrame(w, h, liveFilter, true);
    }

    let pipCleanBuffer = null;
    if (needsPipCleanBuffer) {
        pipCleanBuffer = renderPipCameraBuffer(w, h, liveFilter);
    }

    const pipCameraSource = pipCleanBuffer || activeVideoSource;

    // 4. CAMERA MINIATURE (PIP) OVERLAY — Siempre dibuja la miniatura limpia en el video grabado
    // (sin el badge REC ni los botones App/Pausar/Detener de la ventana flotante, que quedan ocultos de la captura)
    const hasExtraCams = isMultiCamActive();
    const anyExtraVoice = hasExtraCams && state.activeExtraCameras.some(ec => (
        typeof ec.voiceReactive === 'boolean' ? ec.voiceReactive : Boolean(state.pipVoiceReactive)
    ));
    if ((hasPipActive && state.pipVoiceReactive) || anyExtraVoice) {
        updatePipVoicePhase(perfNow);
    }
    const shouldDrawCanvasPip = Boolean(state.cameraPipActive);
    if (shouldDrawCanvasPip) {
        renderCameraMiniature(ctx, pipCameraSource, w, h, liveFilter);
    }

    if (hasExtraCams) {
        for (const extraCam of state.activeExtraCameras) {
            const extraSrc = getExtraCameraVideoSource(extraCam.deviceId);
            if (extraSrc) {
                const extraVoiceReactive = typeof extraCam.voiceReactive === 'boolean'
                    ? extraCam.voiceReactive
                    : Boolean(state.pipVoiceReactive);
                const extraVoiceStyle = extraCam.voiceStyle || state.pipVoiceStyle || 'border';
                renderMiniatureBox(ctx, extraSrc, w, h, liveFilter, {
                    pipSize: extraCam.size || 22,
                    pipShape: extraCam.shape || 'rounded',
                    pipPosition: extraCam.position || 'bottom-left',
                    pipCustomPos: extraCam.customPos || null,
                    pipBorderMode: extraCam.borderMode || 'solid',
                    pipBorderColor: extraCam.borderColor || '#06b6d4',
                    pipBorderWidth: extraCam.borderWidth || 4,
                    pipVoiceReactive: extraVoiceReactive,
                    pipVoiceStyle: extraVoiceStyle,
                    transformOpts: { zoom: 1.0, flipH: false, flipV: false, rotation: 0, allowEmojiMask: false }
                });
            }
        }
    }

    if (state.isFloatingPipVisible) {
        if (state.cameraPipActive) {
            sendFloatingPipFrame(pipCameraSource, liveFilter);
        }
        if (hasExtraCams) {
            sendExtraFloatingPipFrames(liveFilter);
        }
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
        renderWatermarkCanvas(ctx, w, h);
    }

    // Update recording frame buffer(s) synced to MediaRecorder capture cadence (avoids redundant 60fps 1080p copies on 30fps screen recordings)
    if (state.isRecording && !state.isRecordingPaused) {
        const recSeqChanged = (state.lastRecordedCamSeq !== state.cameraFrameSeq || state.lastRecordedVisualRev !== state.visualStateRev);
        const recCadenceMs = (state.isScreenSharing || state.bgMode !== 'none' || w >= 1920) ? 33 : 20;
        const needsPeriodicRecCopy = Boolean(hasContinuousRedraw && (perfNow - (state.lastRecordingCopyAt || 0)) >= recCadenceMs);
        if (recSeqChanged || needsPeriodicRecCopy) {
            state.lastRecordingCopyAt = perfNow;
            state.lastRecordedCamSeq = state.cameraFrameSeq;
            state.lastRecordedVisualRev = state.visualStateRev;
            updateRecordingCanvasFrame(isCameraRecordingOnly, cleanCameraBuffer);
            if (isSeparateRecording && cameraTrackCanvas && cleanCameraBuffer) {
                drawSourceCenterCrop(cleanCameraBuffer, cameraTrackCanvas, cameraTrackCtx);
            }
        }
    }

    // 8. DISPATCH FRAME TO EDMACAM PRO OUTPUT DEVICE (30 FPS max, dedicated offscreen canvas -> 0 stage stall)
    if (outputActive) {
        const bridgeNeedsSend = hasContinuousRedraw || state.outputLastSentSeq !== state.cameraFrameSeq || (perfNow - state.outputLastSent >= 250);
        if (bridgeNeedsSend) {
            const canvasToSend = (state.outputSource === 'camera' && state.isScreenSharing && cleanCameraBuffer)
                ? cleanCameraBuffer
                : DOM.outputCanvas;
            dispatchBridgeFrame(canvasToSend, liveFilter, false);
        }
    }

    scheduleNextMasterRender();
    } finally {
        isRenderingMasterFrame = false;
    }
}

// ==================== BACKGROUND OCCLUSION & MINIMIZE WATCHDOG ====================
// When EdmaCam Pro is minimized/hidden in Windows, DWM may pause monitor V-Sync ticks.
// This watchdog keeps both the master render loop and phone MJPEG stream ticking smoothly
// so MP4 screen recordings and the floating PiP window never stall.
setInterval(() => {
    if (!state.isCameraRunning || isRenderingMasterFrame) return;
    const now = performance.now();

    // Prevent camera or screen stream freeze when minimized / occluded
    if (DOM.webcamVideo && DOM.webcamVideo.srcObject && DOM.webcamVideo.paused) {
        DOM.webcamVideo.play().catch(() => {});
    }
    if (state.isScreenSharing && DOM.screenShareVideo && DOM.screenShareVideo.srcObject && DOM.screenShareVideo.paused) {
        DOM.screenShareVideo.play().catch(() => {});
    }

    if (state.isIpCamera && activeStreamLoopFn && (now - (lastMjpegLoopTime || 0) >= 64)) {
        cancelNextStreamLoop();
        activeStreamLoopFn();
    }
    const masterStallMs = (state.isMainWindowHidden || document.hidden) ? 48 : 120;
    if (now - (state.lastMasterRenderTime || 0) >= masterStallMs) {
        cancelNextMasterRender();
        renderMasterLoop();
    }
}, 50);

// Autonomous Visibility Transition Listener:
// When minimized to system tray or restored, immediately swap between display V-Sync and 60 FPS timers
function refreshRenderTimersForVisibility() {
    if (!state.isCameraRunning) return;
    cancelNextStreamLoop();
    cancelNextMasterRender();

    if (activeStreamLoopFn) scheduleStreamLoop(activeStreamLoopFn);
    masterRenderIsTimer = Boolean(state.isMainWindowHidden || document.hidden);
    state.animFrameId = masterRenderIsTimer ? setTimeout(renderMasterLoop, 16) : requestAnimationFrame(renderMasterLoop);
}

document.addEventListener('visibilitychange', refreshRenderTimersForVisibility);

// Dedicated offscreen buffer for clean camera feed (Solo Cámara / Pistas Aparte)
let cleanCameraCanvas = null;
let cleanCameraCtx = null;
let pipCleanCanvas = null;
let pipCleanCtx = null;

function renderCameraSceneBuffer(targetCanvas, targetCtx, w, h, liveFilter, includeStageOverlays = true, transform = null) {
    if (targetCanvas.width !== w || targetCanvas.height !== h) {
        targetCanvas.width = w;
        targetCanvas.height = h;
        targetCtx.imageSmoothingEnabled = true;
        targetCtx.imageSmoothingQuality = 'high';
    }

    const zoom = Number(transform?.zoom ?? state.zoom) || 1.0;
    const flipH = Boolean(transform ? transform.flipH : state.flipH);
    const flipV = Boolean(transform ? transform.flipV : state.flipV);
    const rotation = Number(transform?.rotation ?? state.rotation) || 0;

    targetCtx.save();
    targetCtx.clearRect(0, 0, w, h);

    // Apply digital transformations (Center-anchored)
    targetCtx.translate(w / 2, h / 2);
    targetCtx.scale(zoom, zoom);
    if (flipH) targetCtx.scale(-1, 1);
    if (flipV) targetCtx.scale(1, -1);
    if (rotation !== 0) targetCtx.rotate((rotation * Math.PI) / 180);
    targetCtx.translate(-w / 2, -h / 2);

    // Background Layer
    const activeVideoSource = getActiveVideoSource();
    drawStageBackground(targetCtx, w, h, liveFilter, activeVideoSource, false);

    // Foreground Person Cutout with Filters
    if (state.bgMode !== 'none') {
        if (state.bgMode === 'chroma') {
            targetCtx.save();
            if (liveFilter !== 'none') targetCtx.filter = liveFilter;
            if (activeVideoSource) applyChromaKeyPassFast(activeVideoSource, targetCtx, w, h);
            targetCtx.restore();
        } else if (state.segmentationMask) {
            updatePersonCutout(w, h, liveFilter, activeVideoSource);
            if (state.glowEnabled) {
                targetCtx.save();
                targetCtx.shadowColor = state.glowColor;
                targetCtx.shadowBlur = state.glowWidth * 3.5;
                targetCtx.drawImage(DOM.bgCanvas, 0, 0, w, h);
                targetCtx.restore();
            }
            targetCtx.drawImage(DOM.bgCanvas, 0, 0, w, h);
        } else {
            targetCtx.save();
            if (liveFilter !== 'none') targetCtx.filter = liveFilter;
            if (activeVideoSource) drawVideoCover(targetCtx, activeVideoSource, 0, 0, w, h);
            targetCtx.restore();
        }
    }

    // Emoji face mask
    if (state.emojiMaskActive) {
        renderFaceEmojiMask(targetCtx, w, h, 0, 0);
    }

    // Stage overlays (only when broadcasting or recording full camera, not for miniature)
    if (includeStageOverlays) {
        if (state.vignette > 0) {
            const vGrad = targetCtx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.7);
            vGrad.addColorStop(0, 'transparent');
            vGrad.addColorStop(1, `rgba(0, 0, 0, ${(state.vignette / 100) * 0.85})`);
            targetCtx.fillStyle = vGrad;
            targetCtx.fillRect(0, 0, w, h);
        }

        if (state.lowerThirdsActive) {
            renderLowerThirdsCanvas(targetCtx, w, h);
        }

        if (state.watermarkActive && state.watermarkImage) {
            renderWatermarkCanvas(targetCtx, w, h);
        }
    }

    targetCtx.restore();
    return targetCanvas;
}

function renderCleanCameraFrame(w, h, liveFilter, includeStageOverlays = true) {
    if (!cleanCameraCanvas) {
        cleanCameraCanvas = document.createElement('canvas');
        cleanCameraCtx = cleanCameraCanvas.getContext('2d', { alpha: false });
        cleanCameraCtx.imageSmoothingEnabled = true;
        cleanCameraCtx.imageSmoothingQuality = 'high';
    }
    return renderCameraSceneBuffer(cleanCameraCanvas, cleanCameraCtx, w, h, liveFilter, includeStageOverlays, {
        zoom: state.zoom,
        flipH: state.flipH,
        flipV: state.flipV,
        rotation: state.rotation
    });
}

let lastPipCleanCacheKey = '';
function renderPipCameraBuffer(w, h, liveFilter) {
    if (!pipCleanCanvas) {
        pipCleanCanvas = document.createElement('canvas');
        pipCleanCtx = pipCleanCanvas.getContext('2d', { alpha: false });
        pipCleanCtx.imageSmoothingEnabled = true;
        pipCleanCtx.imageSmoothingQuality = 'high';
    }
    // Keep full 1080p sharpness in mini-camera (only cap 4K>1920) so DOM.bgCanvas never reallocates between clean & PiP
    const maxW = 1920;
    const pipW = w > maxW ? maxW : w;
    const pipH = w > maxW ? Math.max(1, Math.round((maxW * h) / Math.max(1, w))) : h;

    const hasAnimatedStageBg = Boolean(
        state.bgMode === 'animated' ||
        (state.bgMode === 'chroma' && String(state.chromaBgType || '').startsWith('animated:')) ||
        (state.customBgIsVideo && state.customBgImage && (state.bgMode === 'custom' || (state.bgMode === 'chroma' && state.chromaBgType === 'custom')))
    );
    if (!state.emojiMaskActive && !hasAnimatedStageBg && pipCleanCanvas.width === pipW && pipCleanCanvas.height === pipH) {
        const cacheKey = `${state.cameraFrameSeq}|${state.visualStateRev}|${state.segmentationSeq}|${liveFilter}|${pipW}x${pipH}|${state.pipZoom}|${state.pipFlipH}|${state.pipFlipV}|${state.pipRotation}`;
        if (cacheKey === lastPipCleanCacheKey) return pipCleanCanvas;
        lastPipCleanCacheKey = cacheKey;
    } else {
        lastPipCleanCacheKey = '';
    }

    return renderCameraSceneBuffer(pipCleanCanvas, pipCleanCtx, pipW, pipH, liveFilter, false, {
        zoom: state.pipZoom,
        flipH: state.pipFlipH,
        flipV: state.pipFlipV,
        rotation: state.pipRotation
    });
}

// ==================== CAMERA MINIATURE (PIP) ====================
let pipFeedCanvas = null;
let pipFeedCtx = null;
let lastPipFrameSent = 0;
let isEncodingPipFrame = false;

function getCameraMiniatureRect(w, h, opts = null) {
    const pipScale = ((opts?.pipSize ?? state.pipSize) || 28) / 100;
    const pipWidth = Math.round(w * pipScale);
    const shape = opts?.pipShape ?? state.pipShape;
    const position = opts?.pipPosition ?? state.pipPosition;
    const customPos = opts ? opts.pipCustomPos : state.pipCustomPos;
    let pipHeight = Math.round((pipWidth * 9) / 16);
    const margin = 35;

    if (shape === 'square' || shape === 'circle') {
        pipHeight = pipWidth;
    } else if (shape === 'vertical') {
        pipHeight = Math.round((pipWidth * 16) / 9);
    }

    let posX = Math.round(w - pipWidth - margin);
    let posY = Math.round(h - pipHeight - margin);

    if (position === 'custom' && customPos && Number.isFinite(customPos.normX) && Number.isFinite(customPos.normY)) {
        const pad = 16;
        const usableW = Math.max(0, w - pipWidth - pad * 2);
        const usableH = Math.max(0, h - pipHeight - pad * 2);
        posX = Math.round(pad + Math.max(0, Math.min(1, customPos.normX)) * usableW);
        posY = Math.round(pad + Math.max(0, Math.min(1, customPos.normY)) * usableH);
    } else {
        switch (position) {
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

function drawMiniatureVideo(targetCtx, sourceVideo, x, y, dw, dh, liveFilter, transformOpts = null) {
    if (!targetCtx || !sourceVideo) return;
    targetCtx.save();

    // Si sourceVideo ya es el buffer con efectos de fondo, recorte y transformaciones aplicadas
    if (sourceVideo === cleanCameraCanvas || sourceVideo === pipCleanCanvas) {
        drawVideoCover(targetCtx, sourceVideo, x, y, dw, dh);
        targetCtx.restore();
        return;
    }

    if (liveFilter && liveFilter !== 'none') {
        targetCtx.filter = liveFilter;
    }

    const zoom = Number(transformOpts ? transformOpts.zoom : state.pipZoom) || 1.0;
    const flipH = Boolean(transformOpts ? transformOpts.flipH : state.pipFlipH);
    const flipV = Boolean(transformOpts ? transformOpts.flipV : state.pipFlipV);
    const rotation = Number(transformOpts ? transformOpts.rotation : state.pipRotation) || 0;
    const allowEmoji = transformOpts ? Boolean(transformOpts.allowEmojiMask) : true;
    const hasTransform = (zoom !== 1.0 || flipH || flipV || rotation !== 0);

    if (hasTransform) {
        targetCtx.translate(x + dw / 2, y + dh / 2);
        targetCtx.scale(zoom * (flipH ? -1 : 1), zoom * (flipV ? -1 : 1));
        if (rotation !== 0) {
            targetCtx.rotate((rotation * Math.PI) / 180);
        }
        drawVideoCover(targetCtx, sourceVideo, -dw / 2, -dh / 2, dw, dh);
        if (allowEmoji && state.emojiMaskActive) {
            renderFaceEmojiMask(targetCtx, dw, dh, -dw / 2, -dh / 2);
        }
    } else {
        drawVideoCover(targetCtx, sourceVideo, x, y, dw, dh);
        if (allowEmoji && state.emojiMaskActive) {
            renderFaceEmojiMask(targetCtx, dw, dh, x, y);
        }
    }
    targetCtx.restore();
}

function syncFloatingPipState() {
    syncCropDim();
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
        pipVoiceReactive: Boolean(state.pipVoiceReactive),
        pipVoiceStyle: state.pipVoiceStyle || 'border',
        normX: state.pipCustomPos ? state.pipCustomPos.normX : null,
        normY: state.pipCustomPos ? state.pipCustomPos.normY : null,
        extraPips: (state.isCameraRunning && (state.isScreenSharing || state.isRecording) && isMultiCamActive())
            ? state.activeExtraCameras.map((ec, idx) => ({
                id: `extra_${idx}`,
                pipSize: ec.size || 22,
                pipShape: ec.shape || 'rounded',
                pipPosition: ec.position || 'bottom-left',
                pipBorderColor: ec.borderColor || '#06b6d4',
                pipBorderMode: ec.borderMode || 'solid',
                pipBorderWidth: ec.borderWidth || 4,
                pipRainbowBorder: ec.borderMode === 'argb',
                pipVoiceReactive: typeof ec.voiceReactive === 'boolean' ? ec.voiceReactive : Boolean(state.pipVoiceReactive),
                pipVoiceStyle: ec.voiceStyle || state.pipVoiceStyle || 'border',
                normX: ec.customPos ? ec.customPos.normX : null,
                normY: ec.customPos ? ec.customPos.normY : null
            }))
            : []
    });
}

let lastFloatingPipSendKey = '';
function sendFloatingPipFrame(activeVideoSource, liveFilter) {
    if (!state.isFloatingPipVisible || !window.electronAPI?.sendPipFrame || !activeVideoSource) return;
    const now = performance.now();
    const minIntervalMs = state.isRecording ? 50 : 40;
    if (isEncodingPipFrame || (now - lastPipFrameSent < minIntervalMs)) return;

    const baseSize = Math.min(960, Math.max(480, Math.round(1280 * (state.pipSize / 100))));
    let pw = baseSize;
    let ph = Math.round((baseSize * 9) / 16);
    if (state.pipShape === 'square' || state.pipShape === 'circle') {
        pw = baseSize;
        ph = baseSize;
    } else if (state.pipShape === 'vertical') {
        pw = Math.round((baseSize * 9) / 16);
        ph = baseSize;
    }

    sendPipVoiceDataIfNeeded(now);

    const canReuseFloatingFrame = Boolean(!state.emojiMaskActive && state.bgMode !== 'animated');
    const floatKey = `${state.cameraFrameSeq}|${state.visualStateRev}|${state.segmentationSeq}|${activeVideoSource === pipCleanCanvas ? 'pbuf' : 'vid'}|${liveFilter}|${pw}x${ph}`;
    if (canReuseFloatingFrame && floatKey === lastFloatingPipSendKey) return;
    lastFloatingPipSendKey = floatKey;

    if (!pipFeedCanvas) {
        pipFeedCanvas = document.createElement('canvas');
        pipFeedCtx = pipFeedCanvas.getContext('2d', { alpha: false });
        pipFeedCtx.imageSmoothingEnabled = true;
        pipFeedCtx.imageSmoothingQuality = 'high';
    }
    if (pipFeedCanvas.width !== pw || pipFeedCanvas.height !== ph) {
        pipFeedCanvas.width = pw;
        pipFeedCanvas.height = ph;
        pipFeedCtx.imageSmoothingEnabled = true;
        pipFeedCtx.imageSmoothingQuality = 'high';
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
    }, 'image/webp', 0.85);
}

const extraPipFeedState = new Map();
function sendExtraFloatingPipFrames(liveFilter) {
    if (!state.isFloatingPipVisible || !window.electronAPI?.sendExtraPipFrame) return;
    if (!isMultiCamActive()) return;

    const now = performance.now();
    sendPipVoiceDataIfNeeded(now);
    state.activeExtraCameras.forEach((ec, idx) => {
        const id = `extra_${idx}`;
        const src = getExtraCameraVideoSource(ec.deviceId);
        if (!src) return;

        let feed = extraPipFeedState.get(id);
        if (!feed) {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d', { alpha: false });
            feed = { canvas, ctx, lastSent: 0, encoding: false };
            extraPipFeedState.set(id, feed);
        }
        if (feed.encoding || (now - feed.lastSent < 45)) return;

        const sizePct = ec.size || 22;
        const shape = ec.shape || 'rounded';
        const baseSize = Math.min(720, Math.max(320, Math.round(1280 * (sizePct / 100))));
        let pw = baseSize;
        let ph = Math.round((baseSize * 9) / 16);
        if (shape === 'square' || shape === 'circle') {
            pw = baseSize;
            ph = baseSize;
        } else if (shape === 'vertical') {
            pw = Math.round((baseSize * 9) / 16);
            ph = baseSize;
        }

        if (feed.canvas.width !== pw || feed.canvas.height !== ph) {
            feed.canvas.width = pw;
            feed.canvas.height = ph;
        }

        feed.ctx.clearRect(0, 0, pw, ph);
        drawMiniatureVideo(feed.ctx, src, 0, 0, pw, ph, liveFilter, {
            zoom: 1.0,
            flipH: false,
            flipV: false,
            rotation: 0,
            allowEmojiMask: false
        });

        feed.encoding = true;
        feed.lastSent = now;
        feed.canvas.toBlob(async (blob) => {
            try {
                if (blob && state.isFloatingPipVisible && window.electronAPI?.sendExtraPipFrame) {
                    const buf = await blob.arrayBuffer();
                    window.electronAPI.sendExtraPipFrame({ id, buffer: new Uint8Array(buf) });
                }
            } catch (_) {
            } finally {
                feed.encoding = false;
            }
        }, 'image/webp', 0.68);
    });
}

let pipVoicePhase = 0;
let lastPipVoiceTime = 0;
const PIP_VOICE_BINS = 32;
const pipVoiceSpectrum = new Array(PIP_VOICE_BINS).fill(0);
let pipFreqBuffer = null;

let lastPipVoiceDataSentAt = 0;

function isAnyPipVoiceReactive() {
    if (state.cameraPipActive && state.pipVoiceReactive) return true;
    if (isMultiCamActive()) {
        return state.activeExtraCameras.some(ec => (
            typeof ec.voiceReactive === 'boolean' ? ec.voiceReactive : Boolean(state.pipVoiceReactive)
        ));
    }
    return false;
}

function isAnyPipVoiceSpectrumNeeded() {
    if (state.cameraPipActive && state.pipVoiceReactive && (state.pipVoiceStyle || 'border') !== 'border') {
        return true;
    }
    if (isMultiCamActive()) {
        return state.activeExtraCameras.some((ec) => {
            const reactive = typeof ec.voiceReactive === 'boolean' ? ec.voiceReactive : Boolean(state.pipVoiceReactive);
            const style = ec.voiceStyle || state.pipVoiceStyle || 'border';
            return reactive && style !== 'border';
        });
    }
    return false;
}

function sendPipVoiceDataIfNeeded(nowMs = performance.now()) {
    if (!window.electronAPI?.sendPipVoiceData || !isAnyPipVoiceReactive()) return;
    if (nowMs - lastPipVoiceDataSentAt < 38) return;
    lastPipVoiceDataSentAt = nowMs;
    window.electronAPI.sendPipVoiceData({
        phaseDeg: Math.round(((pipVoicePhase * 180) / Math.PI) % 360),
        level: Number(getPipVoiceLevel().toFixed(3)),
        bins: getPipVoiceSpectrumInts()
    });
}

function getPipVoiceLevel() {
    if (!isAnyPipVoiceReactive() || state.isMicMuted || !state.micStream) return 0;
    return Math.max(0, Math.min(1, Number(state.lipSyncLevel) || 0));
}

function getPipVoiceSpectrumInts() {
    if (!isAnyPipVoiceSpectrumNeeded()) return null;
    const out = new Array(PIP_VOICE_BINS);
    for (let i = 0; i < PIP_VOICE_BINS; i++) {
        out[i] = Math.round(pipVoiceSpectrum[i] * 100);
    }
    return out;
}

function updatePipVoicePhase(nowMs) {
    if (!lastPipVoiceTime) lastPipVoiceTime = nowMs;
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastPipVoiceTime) / 1000));
    lastPipVoiceTime = nowMs;
    const level = getPipVoiceLevel();
    // Giro suave en silencio (0.18 rad/s) que acelera dinámicamente al hablar
    const angularSpeed = 0.18 + level * 10.5;
    pipVoicePhase = (pipVoicePhase + dtSec * angularSpeed) % (Math.PI * 2);

    // Calcular espectro de frecuencias de voz en 32 bandas cuando hay un visualizador activo
    if (isAnyPipVoiceSpectrumNeeded()) {
        if (state.audioAnalyser && !state.isMicMuted && state.micStream) {
            const binCount = state.audioAnalyser.frequencyBinCount;
            if (!pipFreqBuffer || pipFreqBuffer.length !== binCount) {
                pipFreqBuffer = new Uint8Array(binCount);
            }
            state.audioAnalyser.getByteFrequencyData(pipFreqBuffer);
            const usefulSpan = Math.max(PIP_VOICE_BINS, Math.min(binCount - 1, 56));
            for (let i = 0; i < PIP_VOICE_BINS; i++) {
                const startIdx = 1 + Math.floor((i * usefulSpan) / PIP_VOICE_BINS);
                const endIdx = Math.max(startIdx + 1, 1 + Math.floor(((i + 1) * usefulSpan) / PIP_VOICE_BINS));
                let peak = 0;
                for (let b = startIdx; b < endIdx && b < binCount; b++) {
                    if (pipFreqBuffer[b] > peak) peak = pipFreqBuffer[b];
                }
                const rawNorm = peak > 14 ? Math.min(1, Math.pow((peak - 14) / 185, 0.82)) : 0;
                const combined = Math.max(rawNorm, level * (0.45 + 0.35 * Math.sin(i * 0.7 + pipVoicePhase)));
                const smooth = combined > pipVoiceSpectrum[i] ? 0.58 : 0.24;
                pipVoiceSpectrum[i] = pipVoiceSpectrum[i] * (1 - smooth) + combined * smooth;
            }
        } else {
            for (let i = 0; i < PIP_VOICE_BINS; i++) {
                pipVoiceSpectrum[i] *= 0.8;
            }
        }
    }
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

function renderMiniatureBox(ctx, sourceVideo, w, h, liveFilter, opts = null) {
    if (!sourceVideo) return;
    const shape = opts?.pipShape ?? state.pipShape;
    const mode = opts?.pipBorderMode ?? (state.pipBorderMode || 'solid');
    const bw = Math.max(2, Math.min(10, Number(opts?.pipBorderWidth ?? state.pipBorderWidth) || 4));
    const color = opts?.pipBorderColor ?? (state.pipBorderColor || '#6366f1');
    const voiceReactive = Boolean(opts?.pipVoiceReactive ?? state.pipVoiceReactive);
    const voiceStyle = opts?.pipVoiceStyle ?? (state.pipVoiceStyle || 'border');
    const transformOpts = opts?.transformOpts || null;

    const { posX, posY, pipWidth, pipHeight } = getCameraMiniatureRect(w, h, opts);
    const rx = Math.round(posX);
    const ry = Math.round(posY);
    const rw = Math.round(pipWidth);
    const rh = Math.round(pipHeight);

    ctx.save();

    const cx = rx + rw / 2;
    const cy = ry + rh / 2;

    // 1. Recortar y dibujar el video primero para que llene completamente hasta los bordes
    ctx.save();
    ctx.beginPath();
    if (shape === 'circle') {
        const radius = rw / 2;
        ctx.arc(rx + radius, ry + radius, radius, 0, Math.PI * 2);
        ctx.clip();
        drawMiniatureVideo(ctx, sourceVideo, rx, ry, rw, rw, liveFilter, transformOpts);
    } else {
        const radius = shape === 'rounded' ? 24 : 12;
        ctx.roundRect(rx, ry, rw, rh, radius);
        ctx.clip();
        drawMiniatureVideo(ctx, sourceVideo, rx, ry, rw, rh, liveFilter, transformOpts);
    }
    ctx.restore();

    // 2. Trazar el borde por encima del video recortado para máxima nitidez y sin líneas negras
    if (mode !== 'none') {
        ctx.save();
        const voiceLevel = voiceReactive ? getPipVoiceLevel() : 0;

        if (mode === 'argb') {
            const phase = voiceReactive ? pipVoicePhase : ((performance.now() * 0.0022) % (Math.PI * 2));
            const hueDeg = Math.round((phase * 180) / Math.PI) % 360;
            ctx.shadowColor = `hsl(${hueDeg}, 100%, 60%)`;
            ctx.shadowBlur = Math.min(10, voiceReactive ? (6 + bw + voiceLevel * 6) : (8 + bw));
            ctx.lineWidth = voiceReactive ? (bw * (1.25 + voiceLevel * 0.85)) : (bw * 1.5);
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
            const phase = voiceReactive ? pipVoicePhase : ((performance.now() * 0.0028) % (Math.PI * 2));
            const mix = 0.5 + 0.5 * Math.sin(phase);
            ctx.shadowColor = mix > 0.5 ? '#00f5ff' : '#ff00aa';
            ctx.shadowBlur = Math.min(10, voiceReactive ? (6 + bw + voiceLevel * 6) : (8 + bw));
            ctx.lineWidth = voiceReactive ? (bw * (1.25 + voiceLevel * 0.85)) : (bw * 1.5);
            applyCanvasConicBorder(ctx, cx, cy, phase, [
                [0.00, '#00f5ff'],
                [0.33, '#6366f1'],
                [0.66, '#ff00aa'],
                [1.00, '#00f5ff']
            ], '#00f5ff');
        } else if (mode === 'pulse') {
            const pulse = voiceReactive ? voiceLevel : (0.5 + 0.5 * Math.sin(performance.now() * 0.005));
            ctx.shadowColor = color;
            ctx.shadowBlur = Math.min(10, 5 + pulse * 6);
            ctx.strokeStyle = color;
            ctx.lineWidth = bw + pulse * (voiceReactive ? 4 : 3);
        } else {
            ctx.shadowColor = color;
            ctx.shadowBlur = Math.min(10, voiceReactive ? (5 + bw + voiceLevel * 5) : (6 + bw));
            ctx.strokeStyle = color;
            ctx.lineWidth = voiceReactive ? (bw + voiceLevel * 3) : bw;
        }

        ctx.beginPath();
        if (shape === 'circle') {
            const radius = rw / 2;
            ctx.arc(rx + radius, ry + radius, radius, 0, Math.PI * 2);
        } else {
            const radius = shape === 'rounded' ? 24 : 12;
            ctx.roundRect(rx, ry, rw, rh, radius);
        }
        ctx.stroke();
        ctx.restore();
    }

    // 3. Visualizador radial de voz independiente de la forma de la miniatura
    if (voiceReactive && voiceStyle !== 'border' && window.EdmaPipVisualizer) {
        const boxH = shape === 'circle' ? rw : rh;
        window.EdmaPipVisualizer.render(ctx, {
            style: voiceStyle,
            rx,
            ry,
            rw,
            rh: boxH,
            shape,
            borderMode: mode,
            borderColor: color,
            borderWidth: bw,
            phaseRad: pipVoicePhase,
            level: getPipVoiceLevel(),
            bins: pipVoiceSpectrum,
            maxReach: Math.round(Math.max(18, Math.min(46, Math.min(rw, boxH) * 0.16)))
        });
    }

    ctx.restore();
}

function renderCameraMiniature(ctx, sourceVideo, w, h, liveFilter) {
    renderMiniatureBox(ctx, sourceVideo, w, h, liveFilter, null);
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

const MASK_HOLD_MS = 5000; // a lost face keeps its mask in place this long
let lastMaskReturnAt = 0;

/** Moves state.faceCurrent to where the mask goes on the current camera frame. */
function updateMaskPosition(aspect) {
    const now = getCameraFrameTime();
    const face = state.emojiAutoTrack ? faceTracker.at(now) : null;
    if (face && now - face.lastSeen < MASK_HOLD_MS) {
        state.faceCurrent = face;
        return;
    }

    // Without a face to follow, the mask glides to a fixed place
    const home = { x: aspect * 0.5, y: 0.38, size: 0.245, angle: 0 };
    if (!state.faceCurrent) {
        state.faceCurrent = home;
    } else if (now - lastMaskReturnAt >= 11) {
        const step = Math.min(0.22, 0.08 * Math.min(2, (now - lastMaskReturnAt) / 16.67));
        const cur = state.faceCurrent;
        state.faceCurrent = {
            x: cur.x + (home.x - cur.x) * step,
            y: cur.y + (home.y - cur.y) * step,
            size: cur.size + (home.size - cur.size) * step,
            angle: cur.angle + (home.angle - cur.angle) * step
        };
    }
    lastMaskReturnAt = now;
}

/** Draws the mask over a camera image that fills w x h. The context must carry its mirror and rotation. */
function renderFaceEmojiMask(ctx, w, h, originX = 0, originY = 0) {
    const frameW = DOM.outputCanvas?.width || 1280;
    const frameH = DOM.outputCanvas?.height || 720;
    updateMaskPosition(frameW / frameH);

    // The face is located on the full frame, and a square or vertical miniature crops the camera differently
    const source = getActiveVideoSource();
    const srcW = source?.videoWidth || source?.width || frameW;
    const srcH = source?.videoHeight || source?.height || frameH;
    const scale = Math.max(w / srcW, h / srcH) / Math.max(frameW / srcW, frameH / srcH);
    const face = state.faceCurrent;

    const lipAmt = (state.emojiLipSync && state.lipSyncLevel > 0.03) ? state.lipSyncLevel : 0;
    const drawSize = face.size * frameH * scale * 1.55 * state.emojiScale;
    const offsetY = (state.emojiOffsetY / 720) * frameH * scale + lipAmt * drawSize * 0.05;
    let angle = face.angle;
    if (lipAmt > 0.05) {
        angle += Math.sin(performance.now() * 0.025) * lipAmt * 0.05;
    }

    ctx.save();
    ctx.translate(
        originX + w / 2 + (face.x * frameH - frameW / 2) * scale,
        originY + h / 2 + (face.y * frameH - frameH / 2) * scale
    );
    ctx.rotate(angle);
    ctx.translate(0, offsetY); // along the head, so the adjusted height also holds when it tilts

    const widthScale = Math.max(0.4, Math.min(2.2, Number(state.emojiWidthScale) || 1.0));
    const heightScale = Math.max(0.4, Math.min(2.2, Number(state.emojiHeightScale) || 1.0));
    const lipScaleX = 1 - lipAmt * 0.06;
    const lipScaleY = 1 + lipAmt * 0.26;
    ctx.scale(widthScale * lipScaleX, heightScale * lipScaleY);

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

// Watermark / Logo stamped directly on Canvas (supports PNG alpha, auto white-bg strip, size & position)
function renderWatermarkCanvas(targetCtx, w, h) {
    const wm = state.watermarkImage;
    if (!targetCtx || !wm) return;
    const natW = wm.naturalWidth || wm.width || 0;
    const natH = wm.naturalHeight || wm.height || 0;
    if (!natW || !natH) return;

    const pct = Math.max(5, Math.min(60, Number(state.watermarkSize ?? 15) || 15));
    const wmWidth = Math.max(24, Math.round(w * (pct / 100)));
    const wmHeight = Math.max(12, Math.round((wmWidth * natH) / natW));
    const margin = Math.round(Math.max(18, Math.min(36, Math.min(w, h) * 0.03)));

    let drawX = w - wmWidth - margin;
    let drawY = margin;
    switch (state.watermarkPosition || 'top-right') {
        case 'top-left':
            drawX = margin;
            drawY = margin;
            break;
        case 'bottom-right':
            drawX = w - wmWidth - margin;
            drawY = h - wmHeight - margin;
            break;
        case 'bottom-left':
            drawX = margin;
            drawY = h - wmHeight - margin;
            break;
        case 'center':
            drawX = Math.round((w - wmWidth) / 2);
            drawY = Math.round((h - wmHeight) / 2);
            break;
        case 'custom': {
            const nx = Math.max(0, Math.min(1, (Number(state.watermarkPosX ?? 90) || 0) / 100));
            const ny = Math.max(0, Math.min(1, (Number(state.watermarkPosY ?? 12) || 0) / 100));
            drawX = Math.round(nx * Math.max(0, w - wmWidth));
            drawY = Math.round(ny * Math.max(0, h - wmHeight));
            break;
        }
        default: // 'top-right'
            drawX = w - wmWidth - margin;
            drawY = margin;
            break;
    }

    targetCtx.save();
    targetCtx.globalAlpha = Number.isFinite(state.watermarkOpacity) ? state.watermarkOpacity : 0.85;
    targetCtx.drawImage(wm, drawX, drawY, wmWidth, wmHeight);
    targetCtx.restore();
}

function parseHexColorRgb(hex) {
    const clean = String(hex || '#6366f1').replace('#', '').trim();
    if (clean.length === 3) {
        return {
            r: parseInt(clean[0] + clean[0], 16) || 99,
            g: parseInt(clean[1] + clean[1], 16) || 102,
            b: parseInt(clean[2] + clean[2], 16) || 241
        };
    }
    return {
        r: parseInt(clean.substring(0, 2), 16) || 0,
        g: parseInt(clean.substring(2, 4), 16) || 0,
        b: parseInt(clean.substring(4, 6), 16) || 0
    };
}

function shadeHexColor(hex, factor = 0.72) {
    const { r, g, b } = parseHexColorRgb(hex);
    const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${toHex(r * factor)}${toHex(g * factor)}${toHex(b * factor)}`;
}

// Lower Thirds stamped on Canvas (with custom color & loop animations)
function renderLowerThirdsCanvas(ctx, w, h) {
    const name = DOM.ltNameInput?.value || 'Creador de Contenido';
    const role = DOM.ltRoleInput?.value || 'Streaming con EdmaCam Pro';
    const social = DOM.ltSocialInput?.value || '@edmacampro';

    const baseColor = state.ltColor || '#6366f1';
    const darkColor = shadeHexColor(baseColor, 0.68);
    const { r, g, b } = parseHexColorRgb(baseColor);
    const relLuma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const titleTextColor = relLuma > 0.72 ? '#0f172a' : '#ffffff';

    const anim = state.ltAnimation || 'none';
    const nowSec = performance.now() / 1000;

    let offsetX = 0;
    let offsetY = 0;
    let animAlpha = 1;
    let pulseScale = 1;
    let glowBoost = 18;

    if (anim === 'slide-cycle') {
        const cycle = nowSec % 7.0;
        if (cycle < 0.75) {
            const t = cycle / 0.75;
            const ease = 1 - Math.pow(1 - t, 3);
            offsetX = -Math.round((1 - ease) * w * 0.35);
            animAlpha = ease;
        } else if (cycle > 6.0 && cycle < 6.65) {
            const t = (cycle - 6.0) / 0.65;
            const easeIn = t * t * t;
            offsetX = -Math.round(easeIn * w * 0.35);
            animAlpha = Math.max(0, 1 - easeIn);
        } else if (cycle >= 6.65) {
            return;
        }
    } else if (anim === 'pulse') {
        const wave = (Math.sin(nowSec * 3.2) + 1) * 0.5;
        pulseScale = 1 + wave * 0.032;
        glowBoost = 16 + wave * 20;
    } else if (anim === 'float') {
        offsetY = Math.sin(nowSec * 2.4) * 5.5;
        offsetX = Math.cos(nowSec * 1.3) * 3.5;
    }

    const marginX = w * 0.05;
    const marginY = h * 0.86;

    ctx.save();
    ctx.globalAlpha = animAlpha;
    if (pulseScale !== 1) {
        ctx.translate(marginX, marginY);
        ctx.scale(pulseScale, pulseScale);
        ctx.translate(-marginX, -marginY);
    }
    ctx.translate(offsetX, offsetY);

    ctx.shadowColor = anim === 'pulse' ? `rgba(${r}, ${g}, ${b}, 0.85)` : 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = glowBoost;

    // Header badge (Name)
    ctx.font = '800 24px "Outfit", sans-serif';
    const nameWidth = ctx.measureText(name).width + 36;
    const grad = ctx.createLinearGradient(marginX, marginY, marginX + nameWidth, marginY);
    grad.addColorStop(0, baseColor);
    grad.addColorStop(1, darkColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(marginX, marginY - 38, nameWidth, 42, [8, 12, 0, 0]);
    ctx.fill();

    if (anim === 'shimmer') {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(marginX, marginY - 38, nameWidth, 42, [8, 12, 0, 0]);
        ctx.clip();
        const sweepT = (nowSec % 2.8) / 1.4;
        if (sweepT <= 1) {
            const sx = marginX - 60 + sweepT * (nameWidth + 140);
            const sheen = ctx.createLinearGradient(sx, marginY - 38, sx + 55, marginY + 4);
            sheen.addColorStop(0, 'rgba(255,255,255,0)');
            sheen.addColorStop(0.5, 'rgba(255,255,255,0.36)');
            sheen.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = sheen;
            ctx.fillRect(marginX, marginY - 38, nameWidth, 42);
        }
        ctx.restore();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = titleTextColor;
    ctx.fillText(name, marginX + 18, marginY - 9);

    // Sub badge (Role & Social Handle)
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    const cleanSocial = social.startsWith('@') ? social : `@${social}`;
    const subText = `${role}  •  ${cleanSocial}`;
    const subTextW = ctx.measureText(subText).width;
    const subWidth = Math.max(nameWidth, subTextW + 36);

    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(14, 19, 32, 0.94)';
    ctx.beginPath();
    ctx.roundRect(marginX, marginY + 4, subWidth, 36, [0, 8, 8, 8]);
    ctx.fill();

    // Accent bar on left edge of subtitle box matching banner color
    ctx.shadowBlur = 0;
    ctx.fillStyle = baseColor;
    ctx.fillRect(marginX, marginY + 4, 4, 36);

    ctx.fillStyle = '#e2e8f0';
    if (anim === 'marquee') {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(marginX + 8, marginY + 4, subWidth - 16, 36, 4);
        ctx.clip();
        const gap = 46;
        const unit = subTextW + gap;
        const scrollX = (nowSec * 52) % unit;
        ctx.fillText(subText, marginX + 18 - scrollX, marginY + 29);
        ctx.fillText(subText, marginX + 18 - scrollX + unit, marginY + 29);
        ctx.restore();
    } else {
        ctx.fillText(subText, marginX + 18, marginY + 29);
    }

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
    // Formatos más usados: 16:9 Horizontal, 9:16 Reels/TikTok, 1:1 Cuadrado
    const ratios = ['16:9', '9:16', '1:1'];
    const currentIndex = ratios.indexOf(state.currentRatio);
    const nextRatio = ratios[(currentIndex + 1) % ratios.length];
    setAspectRatio(nextRatio);
}

function setAspectRatio(ratio, silent = false) {
    if (ratio === '9:18') ratio = '1:1';
    state.currentRatio = ratio;
    DOM.canvasContainer.className = `canvas-container ratio-${ratio.replace(':', '-')}`;
    let label = '16:9 HORIZONTAL (YouTube)';
    if (ratio === '9:16') label = '9:16 VERTICAL (Reels / Shorts)';
    else if (ratio === '1:1') label = '1:1 CUADRADO (Instagram / Post)';
    else if (ratio === '4:3') label = '4:3 CLÁSICO';

    if (DOM.aspectRatioDisplay) DOM.aspectRatioDisplay.textContent = label;
    if (DOM.ratioBtnLabel) DOM.ratioBtnLabel.textContent = ratio;
    if (!silent) {
        showToast(`Formato de video: ${ratio}`);
        scheduleSaveStudioPrefs();
    }
}

function sanitizeScreenCrop(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const x = Math.max(0, Math.min(0.95, Number(r.x) || 0));
    const y = Math.max(0, Math.min(0.95, Number(r.y) || 0));
    const w = Math.max(0.05, Math.min(1 - x, Number(r.w) > 0 ? Number(r.w) : 1));
    const h = Math.max(0.05, Math.min(1 - y, Number(r.h) > 0 ? Number(r.h) : 1));
    return {
        enabled: Boolean(r.enabled),
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        w: Number(w.toFixed(4)),
        h: Number(h.toFixed(4))
    };
}

// Dims, on this PC's screen only, the desktop area the safe zone leaves out of the video. It follows
// the desktop capture rather than the recording, so it is visible before, during and after recording.
let lastCropDimKey = '';
function syncCropDim() {
    if (!window.electronAPI?.updateCropDim) return;
    const crop = sanitizeScreenCrop(state.screenCrop);
    const active = Boolean(state.screenCropDim && crop.enabled && state.isScreenSharing && state.sceneShowScreen);
    const key = active ? JSON.stringify(crop) : '';
    if (key === lastCropDimKey) return;
    lastCropDimKey = key;
    window.electronAPI.updateCropDim({ active, crop });
}

function drawScreenShareCropped(targetCtx, videoEl, dx, dy, dw, dh) {
    if (!targetCtx || !videoEl) return;
    const vw = videoEl.videoWidth || 0;
    const vh = videoEl.videoHeight || 0;
    if (!vw || !vh) {
        drawVideoContain(targetCtx, videoEl, dx, dy, dw, dh);
        return;
    }

    const crop = state.screenCrop;
    const isCropped = Boolean(
        crop && crop.enabled && (crop.x > 0.001 || crop.y > 0.001 || crop.w < 0.999 || crop.h < 0.999)
    );
    if (!isCropped) {
        drawVideoContain(targetCtx, videoEl, dx, dy, dw, dh);
        return;
    }

    const sx = Math.max(0, Math.min(vw - 32, Math.ceil(crop.x * vw)));
    const sy = Math.max(0, Math.min(vh - 32, Math.ceil(crop.y * vh)));
    const sw = Math.max(32, Math.min(vw - sx, Math.floor(crop.w * vw)));
    const sh = Math.max(32, Math.min(vh - sy, Math.floor(crop.h * vh)));

    const srcRatio = sw / sh;
    const dstRatio = dw / dh;
    let fitW = dw;
    let fitH = dh;
    let fitX = dx;
    let fitY = dy;
    if (Math.abs(srcRatio - dstRatio) > 0.005) {
        if (srcRatio > dstRatio) {
            fitW = dw;
            fitH = dw / srcRatio;
            fitY = dy + (dh - fitH) / 2;
        } else {
            fitH = dh;
            fitW = dh * srcRatio;
            fitX = dx + (dw - fitW) / 2;
        }
    }

    targetCtx.save();
    targetCtx.fillStyle = '#07090e';
    targetCtx.fillRect(dx, dy, dw, dh);
    targetCtx.drawImage(videoEl, sx, sy, sw, sh, fitX, fitY, fitW, fitH);
    targetCtx.restore();
}

function updateRecordingCanvasFrame(isCameraOnly, prebuiltCleanBuffer = null) {
    if (!recordingCanvas || !recordingCtx) return;
    const isCamOnly = (typeof isCameraOnly === 'boolean') ? isCameraOnly : Boolean(
        state.pipRecMode === 'camera' && (state.isScreenSharing || state.cameraPipActive)
    );
    const isSeparateScreen = Boolean(
        state.pipRecMode === 'separate' && state.isScreenSharing && DOM.screenShareVideo && DOM.screenShareVideo.readyState >= 2
    );
    if (isSeparateScreen) {
        drawScreenShareCropped(recordingCtx, DOM.screenShareVideo, 0, 0, recordingCanvas.width, recordingCanvas.height);
        return;
    }
    const liveFilter = getLiveFilterString();
    if (isCamOnly) {
        const srcCanvas = prebuiltCleanBuffer || renderCleanCameraFrame(DOM.outputCanvas.width || 1280, DOM.outputCanvas.height || 720, liveFilter);
        drawSourceCenterCrop(srcCanvas, recordingCanvas, recordingCtx);
        return;
    }
    if (currentDisplayMode === 'bypass') {
        const activeSrc = getActiveVideoSource();
        if (activeSrc) {
            drawBypassFrameToCanvas(recordingCtx, recordingCanvas.width, recordingCanvas.height, activeSrc, liveFilter);
        }
        return;
    }
    drawSourceCenterCrop(DOM.outputCanvas, recordingCanvas, recordingCtx);
}

// ==================== RECORDING & CAPTURES ====================
let recCountdownTimer = null;

function cancelRecordingCountdown() {
    if (recCountdownTimer) {
        clearTimeout(recCountdownTimer);
        recCountdownTimer = null;
    }
    state.isRecCountingDown = false;
    if (DOM.countdownOverlay) DOM.countdownOverlay.style.display = 'none';
    if (DOM.countdownNumber) DOM.countdownNumber.classList.remove('countdown-go');
    if (!state.isRecording && DOM.recBtnLabel) DOM.recBtnLabel.textContent = 'GRABAR MP4';
}

async function toggleMasterRecording() {
    if (state.isRecording) {
        stopRecording();
        return;
    }
    if (state.isRecCountingDown) {
        cancelRecordingCountdown();
        showToast('Cuenta regresiva cancelada');
        return;
    }
    if (!state.recCountdownEnabled) {
        startRecording();
        return;
    }

    state.isRecCountingDown = true;
    let remaining = 3;
    const stepCountdown = () => {
        if (!state.isRecCountingDown) return;
        if (remaining <= 0) {
            if (DOM.countdownOverlay) DOM.countdownOverlay.style.display = 'flex';
            if (DOM.countdownNumber) {
                DOM.countdownNumber.classList.add('countdown-go');
                DOM.countdownNumber.textContent = 'GO!';
            }
            if (DOM.recBtnLabel) DOM.recBtnLabel.textContent = 'GO!';
            playStudioAudio('countdownGo');
            recCountdownTimer = setTimeout(() => {
                if (!state.isRecCountingDown) return;
                cancelRecordingCountdown();
                startRecording({ skipStartTone: true });
            }, 420);
            return;
        }
        if (DOM.countdownOverlay) DOM.countdownOverlay.style.display = 'flex';
        if (DOM.countdownNumber) {
            DOM.countdownNumber.classList.remove('countdown-go');
            DOM.countdownNumber.textContent = String(remaining);
        }
        if (DOM.recBtnLabel) DOM.recBtnLabel.textContent = `REC (${remaining}s)`;
        playStudioAudio('countdown');
        remaining -= 1;
        recCountdownTimer = setTimeout(stepCountdown, 900);
    };
    stepCountdown();
}

function pathToFileUrl(filePath) {
    if (!filePath) return '';
    const normalized = String(filePath).replace(/\\/g, '/');
    return encodeURI(normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`);
}

async function createDiskBackedRecorder({ stream, mimeType, videoBitsPerSecond, filename, skipFinalize = false }) {
    const canStreamToDisk = Boolean(
        window.electronAPI?.startRecordingStream &&
        window.electronAPI?.writeRecordingChunk &&
        window.electronAPI?.finishRecordingStream
    );

    let diskStream = null;
    if (canStreamToDisk) {
        const started = await window.electronAPI.startRecordingStream({
            filename,
            customFolder: state.customStorageFolder
        });
        if (started?.success && started.streamId) {
            diskStream = started;
        }
    }

    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond });
    const fallbackChunks = [];
    let writeChain = Promise.resolve();
    let streamWriteFailed = false;

    recorder.ondataavailable = (e) => {
        if (!e.data || e.data.size === 0) return;
        if (diskStream && !streamWriteFailed) {
            const chunkBlob = e.data;
            writeChain = writeChain.then(async () => {
                const ab = await chunkBlob.arrayBuffer();
                const res = await window.electronAPI.writeRecordingChunk({
                    streamId: diskStream.streamId,
                    chunk: new Uint8Array(ab)
                });
                if (!res?.success) {
                    throw new Error(res?.error || 'Chunk write error');
                }
            }).catch((err) => {
                streamWriteFailed = true;
                console.error('Error escribiendo chunk al disco:', err);
            });
        } else {
            fallbackChunks.push(e.data);
        }
    };

    let resolveStopped = null;
    const stoppedPromise = new Promise((resolve) => {
        resolveStopped = resolve;
    });

    recorder.onstop = async () => {
        try {
            stream.getVideoTracks().forEach((track) => {
                try { track.stop(); } catch (_) {}
            });
        } catch (_) {}

        if (diskStream) {
            await writeChain;
            if (skipFinalize) {
                const closeRes = await window.electronAPI.finishRecordingStream({
                    streamId: diskStream.streamId,
                    skipFinalize: true
                });
                resolveStopped({
                    diskSegmentPath: closeRes?.success ? closeRes.filePath : diskStream.filePath,
                    fallbackBlob: null
                });
                return;
            }

            let chosenTargetPath = null;
            if (state.alwaysPromptSave && window.electronAPI?.showSaveDialog) {
                chosenTargetPath = await window.electronAPI.showSaveDialog({
                    defaultFilename: filename,
                    type: 'video'
                });
                if (!chosenTargetPath) {
                    showToast(`Guardado cancelado; respaldo conservado en ${diskStream.filePath}`);
                }
            }

            const finishRes = await window.electronAPI.finishRecordingStream({
                streamId: diskStream.streamId,
                targetPath: chosenTargetPath || undefined
            });

            if (finishRes?.success && finishRes.filePath) {
                const fileUrl = pathToFileUrl(finishRes.filePath);
                addMediaItem(fileUrl, 'video', null, finishRes.filePath, {
                    durationSec: finishRes.durationSec || 0,
                    needsRepair: false
                });
                syncGalleryFromDisk({ silent: true }).catch(() => {});
                showToast(`✅ Guardado en: ${finishRes.filePath}`);
                resolveStopped({ diskSegmentPath: finishRes.filePath, fallbackBlob: null });
                return;
            }
            if (finishRes?.error) {
                showToast('Error al finalizar archivo de video: ' + finishRes.error, 'fa-triangle-exclamation');
            }
            resolveStopped({ diskSegmentPath: null, fallbackBlob: null });
            return;
        }

        const blob = new Blob(fallbackChunks, { type: mimeType || 'video/mp4' });
        fallbackChunks.length = 0;
        if (skipFinalize) {
            resolveStopped({ diskSegmentPath: null, fallbackBlob: blob });
            return;
        }
        const url = URL.createObjectURL(blob);
        const item = addMediaItem(url, 'video', blob, null, { size: blob.size });
        const savedPath = await saveMediaBlob(blob, 'video', filename);
        if (savedPath && item) {
            item.savedPath = savedPath;
            item.name = savedPath.split(/[\\/]/).pop();
            item.url = pathToFileUrl(savedPath);
            item.blob = null;
            try { URL.revokeObjectURL(url); } catch (_) {}
            renderGallery();
            syncGalleryFromDisk({ silent: true }).catch(() => {});
        }
        resolveStopped({ diskSegmentPath: null, fallbackBlob: blob });
    };

    return { recorder, diskStream, stoppedPromise };
}

function buildSegmentedRecordingFilename(baseFilename, segIndex) {
    const ext = '.mp4';
    const stem = baseFilename.endsWith(ext) ? baseFilename.slice(0, -ext.length) : baseFilename;
    return `${stem}.part${segIndex}${ext}`;
}

async function launchRecordingSegment(recSession) {
    const segIdx = recSession.segmentIndex++;
    const streamToRecord = recordingCanvas.captureStream(recSession.captureFps);
    const cameraStreamToRecord = recSession.isSeparateTracks
        ? cameraTrackCanvas.captureStream(recSession.captureFps)
        : null;

    if (state.recAudioDestination) {
        const audioTracks = state.recAudioDestination.stream.getAudioTracks();
        if (audioTracks.length > 0) {
            streamToRecord.addTrack(audioTracks[0]);
            if (cameraStreamToRecord) {
                cameraStreamToRecord.addTrack(audioTracks[0]);
            }
        } else {
            console.warn('⚠️ No se encontraron pistas de audio en recAudioDestination');
        }
    }

    const useSegmentedMerge = Boolean(window.electronAPI?.mergeRecordingSegments);
    const mainSegName = useSegmentedMerge
        ? buildSegmentedRecordingFilename(recSession.mainFilename, segIdx)
        : recSession.mainFilename;

    const mainSeg = await createDiskBackedRecorder({
        stream: streamToRecord,
        mimeType: recSession.mimeType,
        videoBitsPerSecond: recSession.videoBitrate,
        filename: mainSegName,
        skipFinalize: useSegmentedMerge
    });
    state.mediaRecorder = mainSeg.recorder;
    recSession.activeMainStop = mainSeg.stoppedPromise;
    if (mainSeg.diskStream?.streamId) recSession.activeDiskStreams.push(mainSeg.diskStream.streamId);

    state.cameraMediaRecorder = null;
    recSession.activeCamStop = null;
    if (recSession.isSeparateTracks && cameraStreamToRecord) {
        const camSegName = useSegmentedMerge
            ? buildSegmentedRecordingFilename(recSession.camFilename, segIdx)
            : recSession.camFilename;
        const camSeg = await createDiskBackedRecorder({
            stream: cameraStreamToRecord,
            mimeType: recSession.mimeType,
            videoBitsPerSecond: recSession.videoBitrate,
            filename: camSegName,
            skipFinalize: useSegmentedMerge
        });
        state.cameraMediaRecorder = camSeg.recorder;
        recSession.activeCamStop = camSeg.stoppedPromise;
        if (camSeg.diskStream?.streamId) recSession.activeDiskStreams.push(camSeg.diskStream.streamId);
    }

    // Esperar 2 cuadros de animación para que los timestamps de video y audio arranquen alineados
    const syncWarmFrame = () => {
        const camBuf = (recSession.isCameraOnly || recSession.isSeparateTracks)
            ? renderCleanCameraFrame(DOM.outputCanvas.width || 1280, DOM.outputCanvas.height || 720, getLiveFilterString())
            : null;
        updateRecordingCanvasFrame(recSession.isCameraOnly, camBuf);
        if (recSession.isSeparateTracks && camBuf) {
            drawSourceCenterCrop(camBuf, cameraTrackCanvas, cameraTrackCtx);
        }
    };
    await new Promise(resolve => {
        requestAnimationFrame(() => {
            syncWarmFrame();
            requestAnimationFrame(() => {
                syncWarmFrame();
                resolve();
            });
        });
    });

    state.mediaRecorder.start(1000);
    if (state.cameraMediaRecorder) {
        state.cameraMediaRecorder.start(1000);
    }
}

async function flushActiveSegmentForPauseOrStop(recSession) {
    const waits = [];
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
        const pMain = recSession.activeMainStop;
        try { state.mediaRecorder.stop(); } catch (_) {}
        if (pMain) {
            waits.push(
                pMain.then((res) => {
                    if (res?.diskSegmentPath) recSession.mainSegments.push(res.diskSegmentPath);
                })
            );
        }
    }
    if (state.cameraMediaRecorder && state.cameraMediaRecorder.state !== 'inactive') {
        const pCam = recSession.activeCamStop;
        try { state.cameraMediaRecorder.stop(); } catch (_) {}
        if (pCam) {
            waits.push(
                pCam.then((res) => {
                    if (res?.diskSegmentPath) recSession.camSegments.push(res.diskSegmentPath);
                })
            );
        }
    }
    await Promise.all(waits);
    state.mediaRecorder = null;
    state.cameraMediaRecorder = null;
    recSession.activeMainStop = null;
    recSession.activeCamStop = null;
}

async function finalizeTrackSegments(segmentPaths, filename) {
    if (!segmentPaths || segmentPaths.length === 0) return;
    let chosenTargetPath = null;
    if (state.alwaysPromptSave && window.electronAPI?.showSaveDialog) {
        chosenTargetPath = await window.electronAPI.showSaveDialog({
            defaultFilename: filename,
            type: 'video'
        });
    }
    const mergeRes = await window.electronAPI.mergeRecordingSegments({
        segmentPaths,
        filename,
        customFolder: state.customStorageFolder,
        targetPath: chosenTargetPath || undefined
    });
    if (mergeRes?.success && mergeRes.filePath) {
        const fileUrl = pathToFileUrl(mergeRes.filePath);
        addMediaItem(fileUrl, 'video', null, mergeRes.filePath, {
            durationSec: mergeRes.durationSec || 0,
            needsRepair: false
        });
        syncGalleryFromDisk({ silent: true }).catch(() => {});
        showToast(`✅ Guardado en: ${mergeRes.filePath}`);
    } else if (mergeRes?.error) {
        showToast('Error al finalizar archivo de video: ' + mergeRes.error, 'fa-triangle-exclamation');
    }
}

async function startRecording(options = {}) {
    if (!state.isCameraRunning) await startCamera();

    const activeDiskStreams = [];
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
        recordingCtx.imageSmoothingQuality = 'medium';

        if (isSeparateTracks) {
            if (!cameraTrackCanvas) {
                cameraTrackCanvas = document.createElement('canvas');
                cameraTrackCtx = cameraTrackCanvas.getContext('2d', { alpha: false });
            }
            cameraTrackCanvas.width = recW;
            cameraTrackCanvas.height = recH;
            cameraTrackCtx.imageSmoothingEnabled = true;
            cameraTrackCtx.imageSmoothingQuality = 'medium';
        }

        // 2. Activar bandera de grabación antes de capturar stream para que renderMasterLoop actualice el buffer
        state.isRecording = true;
        state.lastRecordedCamSeq = -1;
        state.lastRecordedVisualRev = -1;
        applyMicProcessingSettings();
        if (state.micMonitorEnabled && state.isSystemAudioActive) {
            showToast('🎧 Monitoreo silenciado al grabar audio PC para evitar voz doble (apaga "Audio Externo/PC" si quieres escucharte)', 'fa-headphones');
        }
        syncFloatingPipState();
        const initialCamBuf = (isCameraOnly || isSeparateTracks)
            ? renderCleanCameraFrame(DOM.outputCanvas.width || 1280, DOM.outputCanvas.height || 720, getLiveFilterString())
            : null;
        updateRecordingCanvasFrame(isCameraOnly, initialCamBuf);
        if (isSeparateTracks && initialCamBuf) {
            drawSourceCenterCrop(initialCamBuf, cameraTrackCanvas, cameraTrackCtx);
        }

        // Mantener 30 FPS estables en 1080p/4K/pantalla/teléfono/miniatura/efectos para evitar sobrecarga del codificador
        const captureFps = (isSeparateTracks || state.isIpCamera || state.cameraPipActive || isMultiCamActive() || recW >= 1920 || state.isScreenSharing || state.bgMode !== 'none')
            ? 30
            : ((state.cameraFps || 0) >= 45 ? 60 : 30);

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
        const mainFilename = isSeparateTracks
            ? `EdmaCamPro_${recStamp}_Pantalla.mp4`
            : `EdmaCamPro_${recStamp}.mp4`;

        state.recordedChunks = [];
        state.cameraRecordedChunks = [];
        state.recSession = {
            active: true,
            isCameraOnly,
            isSeparateTracks,
            captureFps,
            mimeType: selectedMime,
            videoBitrate,
            mainFilename,
            camFilename: isSeparateTracks ? `EdmaCamPro_${recStamp}_Camara.mp4` : '',
            mainSegments: [],
            camSegments: [],
            activeDiskStreams,
            activeMainStop: null,
            activeCamStop: null,
            segmentIndex: 0,
            pendingTransition: Promise.resolve()
        };

        await launchRecordingSegment(state.recSession);
        state.isRecordingPaused = false;
        document.body.classList.add('is-recording');
        state.recordingAccumulatedTime = 0;
        state.recordingSegmentStartTime = Date.now();
        state.recordingStartTime = state.recordingSegmentStartTime;
        syncFloatingPipState();
        syncFloatingSceneMenuState();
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
        if (!options?.skipStartTone) {
            setTimeout(() => playStudioAudio('recordStart'), 60);
        }
        showToast(
            isSeparateTracks
                ? '🔴 Grabando 2 pistas MP4 aparte directo a disco'
                : (isCameraOnly
                    ? '🔴 Grabando MP4: Solo Cámara directo a disco'
                    : (state.cameraPipActive
                        ? '🔴 Grabando MP4: Escritorio + Miniatura directo a disco'
                        : `🔴 Grabando en MP4 (${captureFps} FPS) directo a disco`)),
            'fa-record-vinyl'
        );

        updateRecordingTimerDisplay();
        state.recordingTimerInterval = setInterval(() => {
            updateRecordingTimerDisplay();
        }, 500);
    } catch (err) {
        state.isRecording = false;
        document.body.classList.remove('is-recording');
        applyMicProcessingSettings();
        syncFloatingPipState();
        for (const streamId of activeDiskStreams) {
            try { await window.electronAPI?.abortRecordingStream?.({ streamId }); } catch (_) {}
        }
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
    if (state.recordingSegmentStartTime) {
        state.recordingAccumulatedTime += (Date.now() - state.recordingSegmentStartTime);
        state.recordingSegmentStartTime = null;
    }
    state.isRecordingPaused = true;
    updateRecordingTimerDisplay();
    syncFloatingPipState();
    syncFloatingSceneMenuState();
    updatePauseUI(true);
    showToast('⏸️ Grabación pausada', 'fa-pause');

    const recSession = state.recSession;
    if (recSession && window.electronAPI?.mergeRecordingSegments) {
        recSession.pendingTransition = recSession.pendingTransition.then(() =>
            flushActiveSegmentForPauseOrStop(recSession)
        ).catch((err) => console.error('Error cerrando segmento al pausar:', err));
        return;
    }

    if (state.mediaRecorder && state.mediaRecorder.state === 'recording') {
        try { state.mediaRecorder.pause(); } catch (err) { console.error('Error al pausar MediaRecorder:', err); }
    }
    if (state.cameraMediaRecorder && state.cameraMediaRecorder.state === 'recording') {
        try { state.cameraMediaRecorder.pause(); } catch (_) {}
    }
}

function resumeRecording() {
    if (!state.isRecording || !state.isRecordingPaused) return;
    const recSession = state.recSession;
    if (recSession && window.electronAPI?.mergeRecordingSegments) {
        state.isRecordingPaused = false;
        state.recordingSegmentStartTime = Date.now();
        updateRecordingTimerDisplay();
        syncFloatingPipState();
        syncFloatingSceneMenuState();
        updatePauseUI(false);
        showToast('▶️ Grabación reanudada', 'fa-play');

        recSession.pendingTransition = recSession.pendingTransition.then(async () => {
            if (!state.isRecording || !recSession.active) return;
            await launchRecordingSegment(recSession);
        }).catch((err) => console.error('Error reanudando segmento:', err));
        return;
    }

    if (state.mediaRecorder && state.mediaRecorder.state === 'paused') {
        try { state.mediaRecorder.resume(); } catch (err) { console.error('Error al reanudar MediaRecorder:', err); }
    }
    if (state.cameraMediaRecorder && state.cameraMediaRecorder.state === 'paused') {
        try { state.cameraMediaRecorder.resume(); } catch (_) {}
    }
    state.recordingSegmentStartTime = Date.now();
    state.isRecordingPaused = false;
    updateRecordingTimerDisplay();
    syncFloatingPipState();
    syncFloatingSceneMenuState();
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
    if (!state.isRecording) return;
    const recSession = state.recSession;
    const hasSegmentedSession = Boolean(recSession && recSession.active && window.electronAPI?.mergeRecordingSegments);

    if (!hasSegmentedSession && !(state.mediaRecorder && state.mediaRecorder.state !== 'inactive')) {
        return;
    }

    clearInterval(state.recordingTimerInterval);
    state.recordingTimerInterval = null;

    state.isRecording = false;
    state.isRecordingPaused = false;
    document.body.classList.remove('is-recording');
    applyMicProcessingSettings();
    state.recordingAccumulatedTime = 0;
    state.recordingSegmentStartTime = null;

    syncFloatingPipState();
    syncFloatingSceneMenuState();
    updatePauseUI(false);
    if (state.isScreenSharing && !state.sceneShowScreen) {
        toggleScreenShare().catch(() => {});
    }
    DOM.recordingPill.style.display = 'none';
    const hudRecTag = document.getElementById('hudRecTag');
    if (hudRecTag) hudRecTag.style.display = 'none';
    DOM.masterRecBtn.classList.remove('recording');
    DOM.recBtnLabel.textContent = 'GRABAR MP4';
    DOM.recordingTimer.textContent = '00:00:00';
    updateSystemStatus('EN VIVO - EDMACAM PRO', true);
    playStudioAudio('recordStop');

    if (hasSegmentedSession) {
        recSession.active = false;
        state.recSession = null;
        recSession.pendingTransition = recSession.pendingTransition.then(async () => {
            await flushActiveSegmentForPauseOrStop(recSession);
            await finalizeTrackSegments(recSession.mainSegments, recSession.mainFilename);
            if (recSession.isSeparateTracks && recSession.camSegments.length > 0) {
                await finalizeTrackSegments(recSession.camSegments, recSession.camFilename);
            }
        }).catch((err) => {
            console.error('Error combinando segmentos MP4:', err);
            showToast('Error al guardar el video grabado', 'fa-triangle-exclamation');
        });
        return;
    }

    state.mediaRecorder.stop();
    if (state.cameraMediaRecorder && state.cameraMediaRecorder.state !== 'inactive') {
        try { state.cameraMediaRecorder.stop(); } catch (_) {}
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
    const liveFilter = getLiveFilterString();
    if (isCameraOnly) {
        const w = DOM.outputCanvas.width || 1280;
        const h = DOM.outputCanvas.height || 720;
        targetCanvas = renderCleanCameraFrame(w, h, liveFilter);
    } else if (currentDisplayMode === 'bypass') {
        const activeVideoSrc = getActiveVideoSource();
        if (activeVideoSrc) {
            drawBypassFrameToCanvas(DOM.outputCtx, DOM.outputCanvas.width, DOM.outputCanvas.height, activeVideoSrc, liveFilter);
        }
    }

    // Encuadrar snapshot en el formato seleccionado (16:9, 9:16, 1:1)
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
        const item = addMediaItem(url, 'image', blob, null, { size: blob.size });

        // Save photo to chosen folder
        const savedPath = await saveMediaBlob(blob, 'image');
        if (savedPath && item) {
            item.savedPath = savedPath;
            item.name = savedPath.split(/[\\/]/).pop();
            item.url = pathToFileUrl(savedPath);
            item.blob = null;
            try { URL.revokeObjectURL(url); } catch (_) {}
            renderGallery();
            syncGalleryFromDisk({ silent: true }).catch(() => {});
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
                    localStorage.setItem('edmacam_custom_storage_folder', defaultPath);
                    localStorage.setItem('studio_custom_storage_folder', defaultPath);
                }
            } catch (err) {
                console.warn('Could not get default storage path:', err);
            }
        }
    }

    updateStorageUI();
    syncGalleryFromDisk({ silent: true }).catch(() => {});

    DOM.selectStorageDirBtn?.addEventListener('click', chooseStorageFolder);
    DOM.openStorageDirBtn?.addEventListener('click', openStorageFolder);
    DOM.galleryOpenFolderBtn?.addEventListener('click', openStorageFolder);

    DOM.alwaysPromptSaveToggle?.addEventListener('change', (e) => {
        state.alwaysPromptSave = e.target.checked;
        const flagVal = state.alwaysPromptSave ? 'true' : 'false';
        localStorage.setItem('edmacam_always_prompt_save', flagVal);
        localStorage.setItem('studio_always_prompt_save', flagVal);
        scheduleSaveStudioPrefs();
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
                localStorage.setItem('edmacam_custom_storage_folder', selected);
                localStorage.setItem('studio_custom_storage_folder', selected);
                updateStorageUI();
                scheduleSaveStudioPrefs();
                syncGalleryFromDisk({ silent: true }).catch(() => {});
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
                localStorage.setItem('edmacam_custom_storage_folder', dirHandle.name);
                localStorage.setItem('studio_custom_storage_folder', dirHandle.name);
                updateStorageUI();
                scheduleSaveStudioPrefs();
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
function formatGalleryFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatGalleryDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function addMediaItem(url, type, blob, savedPath = null, extra = {}) {
    const now = new Date();
    const timestamp = extra.timestamp || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const name = extra.name || (savedPath ? savedPath.split(/[\\/]/).pop() : (type === 'video' ? 'Grabación' : 'Captura'));
    const normPath = savedPath ? savedPath.toLowerCase() : null;
    if (normPath) {
        const existingIdx = state.mediaItems.findIndex(i => i.savedPath && i.savedPath.toLowerCase() === normPath);
        if (existingIdx !== -1) {
            state.mediaItems.splice(existingIdx, 1);
        }
    }
    const item = {
        url,
        type,
        blob,
        timestamp,
        id: extra.id || (Date.now() + Math.random()),
        savedPath,
        name,
        size: extra.size || blob?.size || 0,
        mtimeMs: extra.mtimeMs || Date.now(),
        durationSec: extra.durationSec || 0,
        needsRepair: Boolean(extra.needsRepair)
    };
    state.mediaItems.unshift(item);
    renderGallery();
    return item;
}

function updateGalleryHeaderState() {
    if (DOM.galleryCountBadge) {
        const count = state.mediaItems.length;
        DOM.galleryCountBadge.textContent = String(count);
        DOM.galleryCountBadge.style.display = count > 0 ? 'inline-flex' : 'none';
    }
    const repairCount = state.mediaItems.filter(i => i.type === 'video' && i.needsRepair && i.savedPath).length;
    if (DOM.galleryRepairAllBtn) {
        DOM.galleryRepairAllBtn.style.display = repairCount > 0 ? 'inline-flex' : 'none';
    }
    if (DOM.galleryRepairBtnText) {
        DOM.galleryRepairBtnText.textContent = `Reparar tiempos (${repairCount})`;
    }
}

let _gallerySyncPromise = null;
async function syncGalleryFromDisk(options = {}) {
    if (!window.electronAPI?.listMediaFiles) {
        renderGallery();
        return;
    }
    if (_gallerySyncPromise) return _gallerySyncPromise;

    _gallerySyncPromise = (async () => {
        try {
            const res = await window.electronAPI.listMediaFiles(state.customStorageFolder || null);
            if (!res?.success || !Array.isArray(res.items)) return;

            const prevDurationByPath = new Map();
            state.mediaItems.forEach((item) => {
                if (item.savedPath && item.durationSec > 0) {
                    prevDurationByPath.set(item.savedPath.toLowerCase(), item.durationSec);
                }
            });

            // Keep unsaved in-memory items (e.g. if user canceled Save As dialog)
            const unsavedItems = state.mediaItems.filter(item => !item.savedPath);
            const diskItems = res.items.map((f) => {
                const dateObj = new Date(f.mtimeMs || Date.now());
                const lower = f.filePath.toLowerCase();
                return {
                    id: `disk_${f.filePath}`,
                    url: pathToFileUrl(f.filePath),
                    type: f.type,
                    blob: null,
                    savedPath: f.filePath,
                    name: f.name,
                    size: f.size || 0,
                    mtimeMs: f.mtimeMs || 0,
                    timestamp: dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    durationSec: prevDurationByPath.get(lower) || 0,
                    needsRepair: Boolean(f.needsRepair)
                };
            });

            state.mediaItems = [...unsavedItems, ...diskItems];
            renderGallery();
            if (!options.silent) {
                showToast(`Galería actualizada (${state.mediaItems.length} archivos)`);
            }
        } catch (err) {
            console.warn('Error syncing gallery from disk:', err);
        } finally {
            _gallerySyncPromise = null;
        }
    })();

    return _gallerySyncPromise;
}

function closeGalleryPreviewModal() {
    if (!DOM.galleryPreviewModal) return;
    DOM.galleryPreviewModal.classList.remove('active');
    if (DOM.galleryPreviewBody) {
        const vid = DOM.galleryPreviewBody.querySelector('video');
        if (vid) {
            try { vid.pause(); } catch (_) {}
        }
        DOM.galleryPreviewBody.innerHTML = '';
    }
}

function openGalleryPreviewModal(item) {
    if (!DOM.galleryPreviewModal || !DOM.galleryPreviewBody) return;
    DOM.galleryPreviewBody.innerHTML = '';
    if (DOM.galleryPreviewTitle) {
        DOM.galleryPreviewTitle.innerHTML = `<i class="fas ${item.type === 'video' ? 'fa-film' : 'fa-image'}"></i> `;
        DOM.galleryPreviewTitle.appendChild(document.createTextNode(item.name || 'Vista Previa'));
    }
    if (item.type === 'video') {
        const vid = document.createElement('video');
        vid.src = item.url;
        vid.controls = true;
        vid.autoplay = true;
        DOM.galleryPreviewBody.appendChild(vid);
    } else {
        const img = document.createElement('img');
        img.src = item.url;
        img.alt = item.name || 'Captura EdmaCam Pro';
        DOM.galleryPreviewBody.appendChild(img);
    }
    DOM.galleryPreviewModal.classList.add('active');
}

async function repairSingleGalleryVideo(item, options = {}) {
    if (!item?.savedPath || !window.electronAPI?.repairVideoTimeline) return false;
    if (!options.quiet) {
        showToast('Reparando línea de tiempo para Windows 11...', 'fa-wand-magic-sparkles');
    }
    const res = await window.electronAPI.repairVideoTimeline(item.savedPath);
    if (res?.success) {
        item.needsRepair = false;
        if (res.filePath) {
            item.savedPath = res.filePath;
            item.name = res.filePath.split(/[\\/]/).pop();
            item.url = `${pathToFileUrl(res.filePath)}?t=${Date.now()}`;
        }
        if (res.durationSec > 0) item.durationSec = res.durationSec;
        if (!options.skipRender) renderGallery();
        if (!options.quiet) {
            showToast(`✅ Línea de tiempo reparada (${formatGalleryDuration(item.durationSec) || 'MP4 listo'})`);
        }
        return true;
    }
    if (!options.quiet) {
        showToast('No se pudo reparar el video: ' + (res?.error || 'error desconocido'), 'fa-triangle-exclamation');
    }
    return false;
}

async function repairAllBrokenGalleryVideos() {
    const broken = state.mediaItems.filter(i => i.type === 'video' && i.needsRepair && i.savedPath);
    if (broken.length === 0) {
        showToast('Todos los videos ya tienen línea de tiempo compatible');
        return;
    }
    if (DOM.galleryRepairAllBtn) DOM.galleryRepairAllBtn.disabled = true;
    let fixed = 0;
    try {
        showToast(`Reparando ${broken.length} video(s) para Windows 11...`, 'fa-wand-magic-sparkles');
        for (const item of broken) {
            const ok = await repairSingleGalleryVideo(item, { quiet: true, skipRender: true });
            if (ok) fixed++;
        }
        await syncGalleryFromDisk({ silent: true });
        showToast(`✅ ${fixed} de ${broken.length} video(s) reparados para adelantar/atrasar`);
    } finally {
        if (DOM.galleryRepairAllBtn) DOM.galleryRepairAllBtn.disabled = false;
    }
}

function clearGalleryGridMedia() {
    if (!DOM.galleryGrid) return;
    DOM.galleryGrid.querySelectorAll('video').forEach((vid) => {
        try {
            vid.pause();
            vid.removeAttribute('src');
            vid.load();
        } catch (_) {}
    });
    DOM.galleryGrid.innerHTML = '';
}

function renderGallery() {
    updateGalleryHeaderState();
    if (!DOM.galleryGrid) return;
    if (!DOM.galleryDrawer?.classList.contains('active')) {
        clearGalleryGridMedia();
        return;
    }
    clearGalleryGridMedia();

    if (state.mediaItems.length === 0) {
        if (DOM.galleryEmptyState) {
            DOM.galleryGrid.appendChild(DOM.galleryEmptyState);
        }
        return;
    }

    state.mediaItems.forEach(item => {
        const card = document.createElement('div');
        card.className = 'gallery-item';

        let durationTag = formatGalleryDuration(item.durationSec);
        if (item.type === 'video') {
            const vid = document.createElement('video');
            vid.className = 'gallery-item-media';
            vid.src = item.url;
            vid.controls = true;
            vid.preload = 'none';
            vid.addEventListener('play', () => {
                DOM.galleryGrid.querySelectorAll('video').forEach((other) => {
                    if (other !== vid && !other.paused) {
                        try { other.pause(); } catch (_) {}
                    }
                });
            });
            vid.addEventListener('loadedmetadata', () => {
                if (Number.isFinite(vid.duration) && vid.duration > 0) {
                    item.durationSec = vid.duration;
                    const typeEl = card.querySelector('.gallery-item-type');
                    if (typeEl) {
                        const durTxt = formatGalleryDuration(vid.duration);
                        typeEl.textContent = `🎬 ${durTxt} • ${item.timestamp}`;
                    }
                }
            });
            card.appendChild(vid);
        } else {
            const img = document.createElement('img');
            img.className = 'gallery-item-media is-image';
            img.loading = 'lazy';
            img.src = item.url;
            img.alt = item.name || 'Captura';
            img.title = 'Clic para ampliar';
            img.addEventListener('click', () => openGalleryPreviewModal(item));
            card.appendChild(img);
        }

        const metaBar = document.createElement('div');
        metaBar.className = 'gallery-item-meta-bar';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'gallery-item-name';
        nameSpan.textContent = item.name || (item.type === 'video' ? 'Grabación MP4' : 'Captura PNG');
        nameSpan.title = item.savedPath || nameSpan.textContent;
        const sizeSpan = document.createElement('span');
        sizeSpan.className = 'gallery-item-size';
        sizeSpan.textContent = formatGalleryFileSize(item.size);
        metaBar.appendChild(nameSpan);
        metaBar.appendChild(sizeSpan);
        card.appendChild(metaBar);

        const footer = document.createElement('div');
        footer.className = 'gallery-item-footer';

        const typeLabel = document.createElement('span');
        typeLabel.className = 'gallery-item-type';
        if (item.type === 'video') {
            typeLabel.textContent = `🎬 ${durationTag ? durationTag + ' • ' : ''}${item.timestamp}`;
        } else {
            typeLabel.textContent = `📸 FOTO • ${item.timestamp}`;
        }
        footer.appendChild(typeLabel);

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'gallery-item-actions';

        if (item.type === 'video' && item.needsRepair && item.savedPath) {
            const repairBtn = document.createElement('button');
            repairBtn.className = 'gallery-btn repair';
            repairBtn.title = 'Reparar línea de tiempo para adelantar/atrasar en Windows 11';
            repairBtn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i>';
            repairBtn.addEventListener('click', () => repairSingleGalleryVideo(item));
            actionsDiv.appendChild(repairBtn);
        }

        if (item.savedPath && window.electronAPI?.openMediaFile) {
            const openBtn = document.createElement('button');
            openBtn.className = 'gallery-btn open-external';
            openBtn.title = item.type === 'video' ? 'Abrir en Reproductor de Windows' : 'Abrir foto en Visor de Windows';
            openBtn.innerHTML = '<i class="fas fa-up-right-from-square"></i>';
            openBtn.addEventListener('click', async () => {
                const res = await window.electronAPI.openMediaFile(item.savedPath);
                if (!res?.success) {
                    showToast('No se encontró el archivo; actualizando galería...', 'fa-triangle-exclamation');
                    syncGalleryFromDisk({ silent: true });
                }
            });
            actionsDiv.appendChild(openBtn);
        }

        if (item.savedPath) {
            const showFolderBtn = document.createElement('button');
            showFolderBtn.className = 'gallery-btn show-folder';
            showFolderBtn.title = 'Ver en Carpeta de Windows';
            showFolderBtn.innerHTML = '<i class="fas fa-folder-open"></i>';
            showFolderBtn.addEventListener('click', async () => {
                if (window.electronAPI?.showItemInFolder) {
                    const ok = await window.electronAPI.showItemInFolder(item.savedPath);
                    if (!ok) {
                        showToast('El archivo ya no existe en esa carpeta', 'fa-triangle-exclamation');
                        syncGalleryFromDisk({ silent: true });
                    }
                }
            });
            actionsDiv.appendChild(showFolderBtn);
        }

        const downloadBtn = document.createElement('button');
        downloadBtn.className = 'gallery-btn download';
        downloadBtn.title = 'Guardar / Exportar como...';
        downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
        downloadBtn.addEventListener('click', () => downloadMedia(item));
        actionsDiv.appendChild(downloadBtn);

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'gallery-btn delete';
        deleteBtn.title = item.savedPath ? 'Enviar a la Papelera y quitar' : 'Eliminar';
        deleteBtn.innerHTML = '<i class="fas fa-trash"></i>';
        deleteBtn.addEventListener('click', async () => {
            if (item.savedPath && window.electronAPI?.trashMediaFiles) {
                const ok = confirm(`¿Enviar "${item.name || 'este archivo'}" a la Papelera de reciclaje?`);
                if (!ok) return;
                const res = await window.electronAPI.trashMediaFiles([item.savedPath]);
                if (!res?.success && res?.failedPaths?.length) {
                    showToast('No se pudo eliminar: ' + (res.failedPaths[0].error || 'en uso'), 'fa-triangle-exclamation');
                    return;
                }
            }
            if (item.url && item.url.startsWith('blob:')) {
                try { URL.revokeObjectURL(item.url); } catch (_) {}
            }
            state.mediaItems = state.mediaItems.filter(i => i.id !== item.id);
            renderGallery();
            showToast(item.savedPath ? 'Archivo enviado a la Papelera' : 'Elemento eliminado de la galería');
        });
        actionsDiv.appendChild(deleteBtn);

        footer.appendChild(actionsDiv);
        card.appendChild(footer);
        DOM.galleryGrid.appendChild(card);
    });
}

async function downloadMedia(item) {
    const extMatch = (item.savedPath || item.name || '').match(/\.([a-z0-9]+)$/i);
    const detectedExt = extMatch ? extMatch[1].toLowerCase() : (item.type === 'video' ? 'mp4' : 'png');
    const defaultFilename = item.name || `EdmaCamPro_${Date.now()}.${detectedExt}`;

    if (window.electronAPI) {
        const chosenPath = await window.electronAPI.showSaveDialog({
            defaultFilename,
            type: item.type
        });
        if (!chosenPath) return;

        if (item.savedPath && window.electronAPI.copyMediaFile) {
            const copyRes = await window.electronAPI.copyMediaFile({
                sourcePath: item.savedPath,
                targetPath: chosenPath
            });
            if (copyRes?.success) {
                showToast(`✅ Exportado en: ${chosenPath}`);
                return;
            }
            if (!item.blob) {
                showToast('Error al exportar: ' + (copyRes?.error || 'archivo no encontrado'), 'fa-triangle-exclamation');
                return;
            }
        }

        if (!item.blob) {
            showToast('No hay datos disponibles para exportar este archivo', 'fa-triangle-exclamation');
            return;
        }
        const arrayBuffer = await item.blob.arrayBuffer();
        const result = await window.electronAPI.saveMediaFile({
            targetPath: chosenPath,
            buffer: new Uint8Array(arrayBuffer)
        });
        if (result.success) {
            showToast(`✅ Exportado en: ${chosenPath}`);
        } else {
            showToast('Error al exportar: ' + (result.error || 'error desconocido'), 'fa-triangle-exclamation');
        }
    } else {
        const a = document.createElement('a');
        a.href = item.url;
        a.download = defaultFilename;
        a.click();
    }
}

async function clearGallery() {
    if (state.mediaItems.length === 0) {
        showToast('La galería ya está vacía');
        return;
    }
    const diskPaths = state.mediaItems.map(i => i.savedPath).filter(Boolean);
    const msg = diskPaths.length > 0
        ? `¿Deseas enviar los ${diskPaths.length} archivo(s) guardados a la Papelera de reciclaje y vaciar la galería?`
        : '¿Deseas eliminar todas las grabaciones y capturas de la galería?';
    if (!confirm(msg)) return;

    const failedSet = new Set();
    if (diskPaths.length > 0 && window.electronAPI?.trashMediaFiles) {
        const res = await window.electronAPI.trashMediaFiles(diskPaths);
        if (Array.isArray(res?.failedPaths)) {
            res.failedPaths.forEach(f => failedSet.add(f.path));
        }
    }

    state.mediaItems = state.mediaItems.filter((item) => {
        if (item.savedPath && failedSet.has(item.savedPath)) return true;
        if (item.url && item.url.startsWith('blob:')) {
            try { URL.revokeObjectURL(item.url); } catch (_) {}
        }
        return false;
    });
    renderGallery();
    if (failedSet.size > 0) {
        showToast(`Se mantuvieron ${failedSet.size} archivo(s) que están abiertos en otro programa`, 'fa-triangle-exclamation');
    } else {
        showToast('Galería vaciada');
    }
}

// ==================== TELEPROMPTER ====================
let prompterScrollPos = 0;
let lastPrompterTime = 0;
let prompterResetSeq = 0;

function syncFloatingPrompterState() {
    if (!window.electronAPI?.updateFloatingPrompter) return;
    window.electronAPI.updateFloatingPrompter({
        active: Boolean(state.prompterActive),
        playing: Boolean(state.prompterPlaying),
        speed: Number.isFinite(state.prompterSpeed) ? state.prompterSpeed : 4,
        fontSize: Number.isFinite(state.prompterFontSize) ? state.prompterFontSize : 22,
        mirrored: Boolean(state.prompterMirrored),
        text: DOM.prompterTextArea ? DOM.prompterTextArea.value : '',
        scrollTop: DOM.prompterScroller ? DOM.prompterScroller.scrollTop : 0,
        resetSeq: prompterResetSeq
    });
}

function setPrompterActive(enabled) {
    state.prompterActive = Boolean(enabled);
    if (DOM.prompterToggle) DOM.prompterToggle.checked = state.prompterActive;
    DOM.prompterWindow?.classList.toggle('active', state.prompterActive);
    DOM.quickPrompterBtn?.classList.toggle('btn-active-primary', state.prompterActive);
    syncFloatingPrompterState();
}

function setPrompterPlaying(playing, statusOverride = '') {
    state.prompterPlaying = Boolean(playing);
    if (DOM.prompterPlayBtn) {
        DOM.prompterPlayBtn.innerHTML = state.prompterPlaying
            ? '<i class="fas fa-pause"></i> Pausa'
            : '<i class="fas fa-play"></i> Play';
    }
    if (DOM.prompterStatusBadge) {
        DOM.prompterStatusBadge.textContent = statusOverride || (state.prompterPlaying ? 'LEYENDO...' : 'PAUSADO');
    }
    if (state.prompterPlaying) {
        startPrompterScroll();
    } else {
        cancelAnimationFrame(state.prompterAnimId);
    }
    syncFloatingPrompterState();
}

function restartPrompter() {
    prompterScrollPos = 0;
    prompterResetSeq += 1;
    if (DOM.prompterScroller) DOM.prompterScroller.scrollTop = 0;
    if (state.prompterPlaying) {
        lastPrompterTime = performance.now();
    }
    syncFloatingPrompterState();
}

function togglePrompterMirror(silent = false) {
    state.prompterMirrored = !state.prompterMirrored;
    DOM.prompterWindow?.classList.toggle('mirrored', state.prompterMirrored);
    syncFloatingPrompterState();
    if (!silent) {
        showToast(state.prompterMirrored ? 'Modo espejo activado' : 'Modo espejo desactivado');
    }
}

function initTeleprompter() {
    updatePrompterText();

    DOM.prompterToggle?.addEventListener('change', (e) => {
        setPrompterActive(e.target.checked);
    });

    DOM.prompterTextArea?.addEventListener('input', updatePrompterText);

    DOM.prompterPlayBtn?.addEventListener('click', () => {
        setPrompterPlaying(!state.prompterPlaying);
    });

    DOM.prompterRestartBtn?.addEventListener('click', restartPrompter);

    DOM.prompterScroller?.addEventListener('wheel', () => {
        prompterScrollPos = DOM.prompterScroller.scrollTop;
    }, { passive: true });

    DOM.prompterScroller?.addEventListener('touchmove', () => {
        prompterScrollPos = DOM.prompterScroller.scrollTop;
    }, { passive: true });

    DOM.prompterMirrorBtn?.addEventListener('click', () => {
        togglePrompterMirror(false);
    });

    DOM.prompterSpeedSlider?.addEventListener('input', (e) => {
        state.prompterSpeed = parseInt(e.target.value);
        if (DOM.prompterSpeedBadge) DOM.prompterSpeedBadge.textContent = `${state.prompterSpeed}x`;
        syncFloatingPrompterState();
    });

    DOM.prompterFontSlider?.addEventListener('input', (e) => {
        state.prompterFontSize = parseInt(e.target.value);
        if (DOM.prompterFontBadge) DOM.prompterFontBadge.textContent = `${state.prompterFontSize}px`;
        if (DOM.prompterTextDisplay) DOM.prompterTextDisplay.style.fontSize = `${state.prompterFontSize}px`;
        syncFloatingPrompterState();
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
    syncFloatingPrompterState();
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
            setPrompterPlaying(false, 'FINALIZADO');
            return;
        }

        state.prompterAnimId = requestAnimationFrame(scrollStep);
    }

    cancelAnimationFrame(state.prompterAnimId);
    state.prompterAnimId = requestAnimationFrame(scrollStep);
}

// ==================== SCENE PRESETS ====================
// ==================== SCENE CONTROLLER ====================
const SCENES_STORAGE_KEY = 'edmacam_scenes_v1';
const ACTIVE_SCENE_STORAGE_KEY = 'edmacam_active_scene_id';
const STUDIO_PREFS_STORAGE_KEY = 'edmacam_studio_prefs_v1';
let refreshTransformUIFn = null;
let refreshPipBorderUIFn = null;
let refreshMixProfileUIFn = null;
let studioPrefsSaveTimer = null;

function createBaseSceneDefaults() {
    return {
        bgMode: 'none',
        blurAmount: 12,
        animatedBgType: 'cyberpunk',
        activeBgPreset: 'office',
        chromaKeyColor: '#00ff00',
        chromaTolerance: 45,
        chromaSmoothness: 15,
        chromaBgType: 'preset:cyber',
        gradientColors: ['#6366f1', '#a855f7'],
        solidBgColor: '#0f172a',
        customBgWidthScale: 1.0,
        customBgHeightScale: 1.0,
        customBgFitMode: 'cover',
        glowEnabled: false,
        glowColor: '#06b6d4',
        glowWidth: 4,
        beautyLevel: 0,
        beautyGlow: 0,
        beautyWarmth: 0,
        beautyPreset: 'natural',
        activeLUT: 'none',
        brightness: 100,
        contrast: 100,
        saturation: 100,
        temperature: 0,
        vignette: 0,
        currentRatio: '16:9',
        cameraPipActive: false,
        isScreenSharing: false,
        pipSize: 28,
        pipShape: 'rounded',
        pipPosition: 'bottom-right',
        pipCustomPos: null,
        pipBorderColor: '#6366f1',
        pipBorderMode: 'solid',
        pipBorderWidth: 4,
        pipVoiceReactive: false,
        pipVoiceStyle: 'border',
        transformTarget: 'main',
        zoom: 1.0,
        flipH: false,
        flipV: false,
        rotation: 0,
        pipZoom: 1.0,
        pipFlipH: false,
        pipFlipV: false,
        pipRotation: 0,
        lowerThirdsActive: false,
        emojiMaskActive: false,
        prompterActive: false,
        primaryCameraId: '',
        multiCamEnabled: false,
        extraCameras: []
    };
}

function getDefaultScenes() {
    const base = createBaseSceneDefaults();
    return [
        {
            id: 'scene_cam_full',
            name: 'Cámara Full',
            config: { ...base }
        },
        {
            id: 'scene_desktop_pip',
            name: 'Escritorio + Miniatura',
            config: {
                ...base,
                isScreenSharing: true,
                cameraPipActive: true,
                pipSize: 24,
                pipShape: 'rounded',
                pipPosition: 'bottom-right',
                pipBorderMode: 'argb',
                pipBorderWidth: 4
            }
        },
        {
            id: 'scene_streamer',
            name: 'Streamer Neon',
            config: {
                ...base,
                bgMode: 'animated',
                animatedBgType: 'cyberpunk',
                glowEnabled: true,
                glowColor: '#06b6d4',
                glowWidth: 5
            }
        },
        {
            id: 'scene_reels',
            name: 'Reels / Shorts 9:16',
            config: {
                ...base,
                bgMode: 'blur',
                blurAmount: 14,
                currentRatio: '9:16'
            }
        },
        {
            id: 'scene_podcast',
            name: 'Podcast Studio',
            config: {
                ...base,
                bgMode: 'animated',
                animatedBgType: 'bokeh',
                activeLUT: 'clean'
            }
        }
    ];
}

function captureCurrentSceneConfig() {
    return {
        bgMode: state.bgMode,
        blurAmount: state.blurAmount,
        animatedBgType: state.animatedBgType,
        activeBgPreset: state.activeBgPreset,
        chromaKeyColor: state.chromaKeyColor,
        chromaTolerance: state.chromaTolerance,
        chromaSmoothness: state.chromaSmoothness,
        chromaBgType: state.chromaBgType || 'preset:cyber',
        gradientColors: Array.isArray(state.gradientColors) ? [...state.gradientColors] : ['#6366f1', '#a855f7'],
        solidBgColor: state.solidBgColor,
        customBgWidthScale: Number.isFinite(state.customBgWidthScale) ? state.customBgWidthScale : 1.0,
        customBgHeightScale: Number.isFinite(state.customBgHeightScale) ? state.customBgHeightScale : 1.0,
        customBgFitMode: state.customBgFitMode || 'cover',
        glowEnabled: Boolean(state.glowEnabled),
        glowColor: state.glowColor,
        glowWidth: state.glowWidth,
        beautyLevel: state.beautyLevel,
        beautyGlow: Number.isFinite(state.beautyGlow) ? state.beautyGlow : 0,
        beautyWarmth: Number.isFinite(state.beautyWarmth) ? state.beautyWarmth : 0,
        beautyPreset: state.beautyPreset || 'natural',
        activeLUT: state.activeLUT,
        brightness: state.brightness,
        contrast: state.contrast,
        saturation: state.saturation,
        temperature: state.temperature,
        vignette: state.vignette,
        currentRatio: state.currentRatio,
        cameraPipActive: Boolean(state.cameraPipActive),
        isScreenSharing: Boolean(state.isScreenSharing && state.sceneShowScreen),
        pipSize: state.pipSize,
        pipShape: state.pipShape,
        pipPosition: state.pipPosition,
        pipCustomPos: state.pipCustomPos ? { ...state.pipCustomPos } : null,
        pipBorderColor: state.pipBorderColor,
        pipBorderMode: state.pipBorderMode,
        pipBorderWidth: state.pipBorderWidth,
        pipVoiceReactive: Boolean(state.pipVoiceReactive),
        pipVoiceStyle: state.pipVoiceStyle || 'border',
        transformTarget: state.transformTarget || 'main',
        zoom: state.zoom,
        flipH: Boolean(state.flipH),
        flipV: Boolean(state.flipV),
        rotation: state.rotation,
        centerStageEnabled: Boolean(state.centerStageEnabled),
        pipZoom: state.pipZoom,
        pipFlipH: Boolean(state.pipFlipH),
        pipFlipV: Boolean(state.pipFlipV),
        pipRotation: state.pipRotation,
        lowerThirdsActive: Boolean(state.lowerThirdsActive),
        emojiMaskActive: Boolean(state.emojiMaskActive),
        prompterActive: Boolean(state.prompterActive),
        primaryCameraId: getActivePrimaryCameraId() || state.preferredPrimaryCameraId || '',
        multiCamEnabled: Boolean(state.multiCamEnabled),
        extraCameras: Array.isArray(state.activeExtraCameras)
            ? state.activeExtraCameras.map(c => ({ ...c }))
            : []
    };
}

function captureFullStudioPrefs() {
    const base = captureCurrentSceneConfig();
    return {
        ...base,
        activeSceneId: state.activeSceneId || '',
        pipRecMode: state.pipRecMode || 'full',
        outputSource: state.outputSource || 'camera',
        screenCrop: sanitizeScreenCrop(state.screenCrop),
        screenCropDim: Boolean(state.screenCropDim),
        resQuality: DOM.resQualitySelect?.value || '720',
        audioDeviceId: DOM.audioDeviceSelect?.value ?? state.preferredAudioDeviceId ?? '',
        noiseCancel: DOM.noiseCancelToggle ? Boolean(DOM.noiseCancelToggle.checked) : true,
        micGain: Number.isFinite(state.micGain) ? state.micGain : 100,
        micStudioMode: Boolean(state.micStudioMode),
        micGateEnabled: Boolean(state.micGateEnabled),
        micGateThresholdDb: Number.isFinite(state.micGateThresholdDb) ? state.micGateThresholdDb : -45,
        micLimiterEnabled: Boolean(state.micLimiterEnabled),
        micMono: Boolean(state.micMono),
        micMonitorEnabled: Boolean(state.micMonitorEnabled),
        micMonitorVolume: Number.isFinite(state.micMonitorVolume) ? state.micMonitorVolume : 60,
        micDelayMs: Number.isFinite(state.micDelayMs) ? state.micDelayMs : 0,
        phoneMicDelayMs: state.phoneMicDelayMs,
        phoneMicDelayAuto: state.phoneMicDelayAuto,
        phoneForceMjpeg: Boolean(state.phoneForceMjpeg),
        cameraPipShapes: { ...(state.cameraPipShapes || {}) },
        cameraPipStyles: cloneCameraPipStylesMap(state.cameraPipStyles),
        micEqPreset: state.micEqPreset || 'natural',
        micEqLow: Number.isFinite(state.micEqLow) ? state.micEqLow : 0,
        micEqMid: Number.isFinite(state.micEqMid) ? state.micEqMid : 0,
        micEqHigh: Number.isFinite(state.micEqHigh) ? state.micEqHigh : 0,
        micVoiceFx: state.micVoiceFx || 'none',
        micDuckingEnabled: Boolean(state.micDuckingEnabled),
        micDuckingAmount: Number.isFinite(state.micDuckingAmount) ? state.micDuckingAmount : 65,
        activeMixProfileId: state.activeMixProfileId || 'voice_lead',
        mixVoiceTargetCenter: Number.isFinite(state.mixVoiceTargetCenter) ? state.mixVoiceTargetCenter : 70,
        mixSysTargetCenter: Number.isFinite(state.mixSysTargetCenter) ? state.mixSysTargetCenter : 28,
        ringLightEnabled: Boolean(state.ringLightEnabled),
        ringLightColor: state.ringLightColor || '#ffffff',
        ringLightIntensity: Number.isFinite(state.ringLightIntensity) ? state.ringLightIntensity : 85,
        ringLightSize: Number.isFinite(state.ringLightSize) ? state.ringLightSize : 90,
        socialSafeGuide: Boolean(state.socialSafeGuide),
        recCountdownEnabled: Boolean(state.recCountdownEnabled),
        studioSoundVolume: Number.isFinite(state.studioSoundVolume) ? state.studioSoundVolume : 25,
        systemAudioVolume: Number.isFinite(state.systemAudioVolume) ? state.systemAudioVolume : 80,
        ltName: DOM.ltNameInput?.value ?? 'Creador de Contenido',
        ltRole: DOM.ltRoleInput?.value ?? 'Streaming con EdmaCam Pro',
        ltSocial: DOM.ltSocialInput?.value ?? '@edmacampro',
        ltColor: state.ltColor || '#6366f1',
        ltAnimation: state.ltAnimation || 'none',
        watermarkActive: Boolean(state.watermarkActive),
        watermarkOpacity: Number.isFinite(state.watermarkOpacity) ? state.watermarkOpacity : 0.85,
        watermarkSize: Number.isFinite(state.watermarkSize) ? state.watermarkSize : 15,
        watermarkPosition: state.watermarkPosition || 'top-right',
        watermarkPosX: Number.isFinite(state.watermarkPosX) ? state.watermarkPosX : 90,
        watermarkPosY: Number.isFinite(state.watermarkPosY) ? state.watermarkPosY : 12,
        watermarkRemoveBg: Boolean(state.watermarkRemoveBg),
        emojiMaskType: state.emojiMaskType || 'emoji',
        selectedEmoji: state.selectedEmoji || '😎',
        selectedMaskImageSrc: (state.selectedMaskImageSrc && state.selectedMaskImageSrc.length <= 200000)
            ? state.selectedMaskImageSrc
            : '',
        emojiScale: Number.isFinite(state.emojiScale) ? state.emojiScale : 1.0,
        emojiWidthScale: Number.isFinite(state.emojiWidthScale) ? state.emojiWidthScale : 1.0,
        emojiHeightScale: Number.isFinite(state.emojiHeightScale) ? state.emojiHeightScale : 1.0,
        emojiOffsetY: Number.isFinite(state.emojiOffsetY) ? state.emojiOffsetY : 0,
        emojiAutoTrack: Boolean(state.emojiAutoTrack),
        emojiLipSync: Boolean(state.emojiLipSync),
        prompterSpeed: Number.isFinite(state.prompterSpeed) ? state.prompterSpeed : 4,
        prompterFontSize: Number.isFinite(state.prompterFontSize) ? state.prompterFontSize : 22,
        prompterMirrored: Boolean(state.prompterMirrored),
        prompterText: DOM.prompterTextArea ? DOM.prompterTextArea.value : ''
    };
}

function saveStudioPrefsToStorage() {
    try {
        const prefs = captureFullStudioPrefs();
        localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(prefs));
        
        // Save audio device preference
        if (DOM.audioDeviceSelect) {
            state.preferredAudioDeviceId = DOM.audioDeviceSelect.value || '';
            state.hasSavedAudioPref = true;
        }
        
        // FIX: Only update camera preference if user hasn't manually selected one
        // or if the dropdown value has actually changed
        const activeCam = getActivePrimaryCameraId();
        const dropdownCam = DOM.cameraDeviceSelect?.value || '';
        
        // Update only if:
        // 1. There's an active camera AND
        // 2. Either we don't have a saved preference yet OR the dropdown matches the active camera
        if (activeCam && (!state.hasSavedCameraPref || dropdownCam === activeCam)) {
            state.preferredPrimaryCameraId = activeCam;
            state.hasSavedCameraPref = true;
        }
    } catch (_) { }
}

function scheduleSaveStudioPrefs() {
    if (studioPrefsSaveTimer) clearTimeout(studioPrefsSaveTimer);
    studioPrefsSaveTimer = setTimeout(() => {
        studioPrefsSaveTimer = null;
        saveStudioPrefsToStorage();
    }, 120);
}

function loadStudioPrefsFromStorage() {
    try {
        const raw = localStorage.getItem(STUDIO_PREFS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (_) {
        return null;
    }
}

function saveScenesToStorage() {
    try {
        localStorage.setItem(SCENES_STORAGE_KEY, JSON.stringify(state.scenes));
        if (state.activeSceneId) {
            localStorage.setItem(ACTIVE_SCENE_STORAGE_KEY, state.activeSceneId);
        }
    } catch (_) { }
}

function loadScenesFromStorage() {
    try {
        const raw = localStorage.getItem(SCENES_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                state.scenes = parsed.map((s, idx) => {
                    const mergedCfg = { ...createBaseSceneDefaults(), ...(s.config || {}) };
                    if (typeof s.config?.multiCamEnabled !== 'boolean') {
                        mergedCfg.multiCamEnabled = Array.isArray(mergedCfg.extraCameras) && mergedCfg.extraCameras.length > 0;
                    }
                    return {
                        id: s.id || `scene_${Date.now()}_${idx}`,
                        name: String(s.name || `Escena ${idx + 1}`).slice(0, 32),
                        config: mergedCfg
                    };
                });
                const savedActive = localStorage.getItem(ACTIVE_SCENE_STORAGE_KEY);
                state.activeSceneId = state.scenes.some(s => s.id === savedActive)
                    ? savedActive
                    : state.scenes[0].id;
                return;
            }
        }
    } catch (_) { }
    state.scenes = getDefaultScenes();
    state.activeSceneId = state.scenes[0].id;
    saveScenesToStorage();
}

function getSceneTagsSummary(cfg) {
    const tags = [];
    if (cfg.isScreenSharing) tags.push('Pantalla');
    else tags.push('Cámara');
    if (cfg.cameraPipActive) {
        const shapeNames = {
            rounded: 'Cápsula',
            vertical: 'Vertical',
            circle: 'Círculo',
            rectangle: 'Rect',
            square: 'Cuadrado'
        };
        const shapeLbl = shapeNames[cfg.pipShape] || cfg.pipShape;
        tags.push(`PiP ${shapeLbl}${cfg.pipBorderMode === 'argb' ? ' ARGB' : ''}`);
    }
    const extraCount = (cfg.multiCamEnabled !== false && Array.isArray(cfg.extraCameras)) ? cfg.extraCameras.length : 0;
    if (extraCount > 0) tags.push(`${extraCount + 1} Cám`);
    if (cfg.currentRatio && cfg.currentRatio !== '16:9') tags.push(cfg.currentRatio);
    if (cfg.bgMode && cfg.bgMode !== 'none') {
        const bgNames = {
            blur: 'Blur',
            animated: 'Animado',
            presets: 'Fondo Pro',
            chroma: 'Chroma',
            gradient: 'Gradiente',
            color: 'Color',
            custom: 'Imagen'
        };
        tags.push(bgNames[cfg.bgMode] || cfg.bgMode);
    }
    if (cfg.activeLUT && cfg.activeLUT !== 'none') tags.push(cfg.activeLUT);
    if (cfg.lowerThirdsActive) tags.push('Banner');
    if (cfg.emojiMaskActive) tags.push('Máscara');
    return tags.join(' • ');
}

function syncDockControlsFromState() {
    if (DOM.bgModeSelect) DOM.bgModeSelect.value = state.bgMode;
    if (DOM.blurControls) DOM.blurControls.style.display = state.bgMode === 'blur' ? 'block' : 'none';
    if (DOM.animatedBgControls) DOM.animatedBgControls.style.display = state.bgMode === 'animated' ? 'block' : 'none';
    if (DOM.presetBgControls) DOM.presetBgControls.style.display = state.bgMode === 'presets' ? 'block' : 'none';
    if (DOM.chromaControls) DOM.chromaControls.style.display = state.bgMode === 'chroma' ? 'block' : 'none';
    if (DOM.gradientControls) DOM.gradientControls.style.display = state.bgMode === 'gradient' ? 'flex' : 'none';
    if (DOM.solidColorControls) DOM.solidColorControls.style.display = state.bgMode === 'color' ? 'flex' : 'none';
    if (DOM.customBgUpload) DOM.customBgUpload.style.display = state.bgMode === 'custom' ? 'block' : 'none';
    if (DOM.customBgSizeControls) {
        const showCustomSize = (state.bgMode === 'custom') || (state.bgMode === 'chroma' && state.chromaBgType === 'custom');
        DOM.customBgSizeControls.style.display = showCustomSize ? 'flex' : 'none';
    }
    if (DOM.customBgFitSelect) DOM.customBgFitSelect.value = state.customBgFitMode || 'cover';
    if (DOM.customBgWidthSlider) DOM.customBgWidthSlider.value = String(Math.round((state.customBgWidthScale || 1.0) * 100));
    if (DOM.customBgWidthBadge) DOM.customBgWidthBadge.textContent = `${Math.round((state.customBgWidthScale || 1.0) * 100)}%`;
    if (DOM.customBgHeightSlider) DOM.customBgHeightSlider.value = String(Math.round((state.customBgHeightScale || 1.0) * 100));
    if (DOM.customBgHeightBadge) DOM.customBgHeightBadge.textContent = `${Math.round((state.customBgHeightScale || 1.0) * 100)}%`;

    if (DOM.blurSlider) DOM.blurSlider.value = String(state.blurAmount);
    if (DOM.blurValBadge) DOM.blurValBadge.textContent = `${state.blurAmount}px`;

    document.querySelectorAll('[data-animated]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.animated === state.animatedBgType);
    });
    document.querySelectorAll('[data-bgpreset]').forEach(card => {
        card.classList.toggle('active', card.dataset.bgpreset === state.activeBgPreset);
    });

    if (DOM.chromaKeyColor) DOM.chromaKeyColor.value = state.chromaKeyColor;
    if (DOM.chromaBgSelect) DOM.chromaBgSelect.value = state.chromaBgType || 'preset:cyber';
    if (DOM.chromaUploadBgBtn) DOM.chromaUploadBgBtn.style.display = (state.chromaBgType === 'custom') ? 'inline-flex' : 'none';
    if (DOM.chromaTolerance) DOM.chromaTolerance.value = String(state.chromaTolerance);
    if (DOM.chromaTolBadge) DOM.chromaTolBadge.textContent = String(state.chromaTolerance);
    if (DOM.chromaSmoothness) DOM.chromaSmoothness.value = String(state.chromaSmoothness);
    if (DOM.chromaSmoothBadge) DOM.chromaSmoothBadge.textContent = String(state.chromaSmoothness);
    if (DOM.gradColor1 && state.gradientColors?.[0]) DOM.gradColor1.value = state.gradientColors[0];
    if (DOM.gradColor2 && state.gradientColors?.[1]) DOM.gradColor2.value = state.gradientColors[1];
    if (DOM.solidBgColor) DOM.solidBgColor.value = state.solidBgColor;

    syncGlowControlsAvailability();
    if (DOM.glowColor) DOM.glowColor.value = state.glowColor;
    if (DOM.glowWidth) DOM.glowWidth.value = String(state.glowWidth);
    if (DOM.glowWidthBadge) DOM.glowWidthBadge.textContent = `${state.glowWidth}px`;

    if (DOM.beautySlider) DOM.beautySlider.value = String(state.beautyLevel);
    if (DOM.beautyValBadge) DOM.beautyValBadge.textContent = `${state.beautyLevel}%`;
    if (DOM.beautyGlowSlider) DOM.beautyGlowSlider.value = String(state.beautyGlow || 0);
    if (DOM.beautyGlowBadge) DOM.beautyGlowBadge.textContent = `${state.beautyGlow || 0}%`;
    if (DOM.beautyWarmthSlider) DOM.beautyWarmthSlider.value = String(state.beautyWarmth || 0);
    if (DOM.beautyWarmthBadge) DOM.beautyWarmthBadge.textContent = `${state.beautyWarmth || 0}%`;
    DOM.beautyPresetBtns?.forEach(b => b.classList.toggle('active', b.dataset.beautyPreset === (state.beautyPreset || 'natural')));
    DOM.lutBtns?.forEach(b => b.classList.toggle('active', b.dataset.lut === state.activeLUT));
    if (DOM.brightSlider) DOM.brightSlider.value = String(state.brightness);
    if (DOM.brightVal) DOM.brightVal.textContent = `${state.brightness}%`;
    if (DOM.contrastSlider) DOM.contrastSlider.value = String(state.contrast);
    if (DOM.contrastVal) DOM.contrastVal.textContent = `${state.contrast}%`;
    if (DOM.satSlider) DOM.satSlider.value = String(state.saturation);
    if (DOM.satVal) DOM.satVal.textContent = `${state.saturation}%`;
    if (DOM.tempSlider) DOM.tempSlider.value = String(state.temperature);
    if (DOM.tempVal) DOM.tempVal.textContent = String(state.temperature);
    if (DOM.vignetteSlider) DOM.vignetteSlider.value = String(state.vignette);
    if (DOM.vignetteVal) DOM.vignetteVal.textContent = `${state.vignette}%`;

    if (DOM.ringLightToggle) DOM.ringLightToggle.checked = Boolean(state.ringLightEnabled);
    if (DOM.ringLightControls) DOM.ringLightControls.style.display = state.ringLightEnabled ? 'flex' : 'none';
    if (DOM.ringLightColor) DOM.ringLightColor.value = state.ringLightColor || '#ffffff';
    DOM.ringLightPresetBtns?.forEach((btn) => {
        btn.classList.toggle('active', (btn.dataset.ringColor || '').toLowerCase() === (state.ringLightColor || '').toLowerCase());
    });
    if (DOM.ringLightIntensitySlider) DOM.ringLightIntensitySlider.value = String(state.ringLightIntensity ?? 85);
    if (DOM.ringLightIntensityBadge) DOM.ringLightIntensityBadge.textContent = `${state.ringLightIntensity ?? 85}%`;
    if (DOM.ringLightSizeSlider) DOM.ringLightSizeSlider.value = String(state.ringLightSize ?? 90);
    if (DOM.ringLightSizeBadge) DOM.ringLightSizeBadge.textContent = `${state.ringLightSize ?? 90}px`;

    if (DOM.socialSafeGuideToggle) DOM.socialSafeGuideToggle.checked = Boolean(state.socialSafeGuide);
    if (DOM.socialSafeGuideOverlay) DOM.socialSafeGuideOverlay.style.display = state.socialSafeGuide ? 'block' : 'none';

    if (DOM.micGainSlider) DOM.micGainSlider.value = String(state.micGain ?? 100);
    if (DOM.micGainBadge) DOM.micGainBadge.textContent = `${state.micGain ?? 100}%`;
    if (DOM.micStudioToggle) DOM.micStudioToggle.checked = Boolean(state.micStudioMode);
    if (DOM.micGateToggle) DOM.micGateToggle.checked = Boolean(state.micGateEnabled);
    if (DOM.micGateControls) DOM.micGateControls.style.display = state.micGateEnabled ? 'flex' : 'none';
    if (DOM.micGateThresholdSlider) DOM.micGateThresholdSlider.value = String(state.micGateThresholdDb ?? -45);
    if (DOM.micGateThresholdBadge) DOM.micGateThresholdBadge.textContent = `${state.micGateThresholdDb ?? -45} dB`;
    if (DOM.micLimiterToggle) DOM.micLimiterToggle.checked = Boolean(state.micLimiterEnabled);
    if (DOM.micMonoToggle) DOM.micMonoToggle.checked = Boolean(state.micMono);
    if (DOM.micMonitorToggle) DOM.micMonitorToggle.checked = Boolean(state.micMonitorEnabled);
    if (DOM.micMonitorControls) DOM.micMonitorControls.style.display = state.micMonitorEnabled ? 'flex' : 'none';
    if (DOM.micMonitorVolSlider) DOM.micMonitorVolSlider.value = String(state.micMonitorVolume ?? 60);
    if (DOM.micMonitorVolBadge) DOM.micMonitorVolBadge.textContent = `${state.micMonitorVolume ?? 60}%`;
    syncMicDelayUI();
    DOM.micEqPresetBtns?.forEach((btn) => btn.classList.toggle('active', btn.dataset.eqPreset === (state.micEqPreset || 'natural')));
    const fmtDb = (v) => (v > 0 ? `+${v} dB` : `${v} dB`);
    if (DOM.micEqLowSlider) DOM.micEqLowSlider.value = String(state.micEqLow ?? 0);
    if (DOM.micEqLowBadge) DOM.micEqLowBadge.textContent = fmtDb(state.micEqLow ?? 0);
    if (DOM.micEqMidSlider) DOM.micEqMidSlider.value = String(state.micEqMid ?? 0);
    if (DOM.micEqMidBadge) DOM.micEqMidBadge.textContent = fmtDb(state.micEqMid ?? 0);
    if (DOM.micEqHighSlider) DOM.micEqHighSlider.value = String(state.micEqHigh ?? 0);
    if (DOM.micEqHighBadge) DOM.micEqHighBadge.textContent = fmtDb(state.micEqHigh ?? 0);
    if (DOM.micVoiceFxSelect) DOM.micVoiceFxSelect.value = state.micVoiceFx || 'none';
    if (DOM.micDuckingToggle) DOM.micDuckingToggle.checked = Boolean(state.micDuckingEnabled);
    if (DOM.micDuckingControls) DOM.micDuckingControls.style.display = state.micDuckingEnabled ? 'flex' : 'none';
    if (DOM.micDuckingAmountSlider) DOM.micDuckingAmountSlider.value = String(state.micDuckingAmount ?? 65);
    if (DOM.micDuckingAmountBadge) DOM.micDuckingAmountBadge.textContent = `${state.micDuckingAmount ?? 65}%`;
    refreshMixProfileUIFn?.();
    if (DOM.centerStageToggle) DOM.centerStageToggle.checked = Boolean(state.centerStageEnabled);
    if (DOM.recCountdownToggle) DOM.recCountdownToggle.checked = Boolean(state.recCountdownEnabled);
    if (DOM.studioSoundVolSlider) DOM.studioSoundVolSlider.value = String(state.studioSoundVolume ?? 25);
    if (DOM.studioSoundVolBadge) DOM.studioSoundVolBadge.textContent = `${state.studioSoundVolume ?? 25}%`;

    if (DOM.pipToggle) DOM.pipToggle.checked = Boolean(state.cameraPipActive);
    if (DOM.pipControls) DOM.pipControls.style.display = state.cameraPipActive ? 'flex' : 'none';
    DOM.quickPipBtn?.classList.toggle('btn-active-primary', Boolean(state.cameraPipActive));
    DOM.screenShareBtn?.classList.toggle('btn-active-primary', Boolean(state.isScreenSharing));
    DOM.nativePipBtn?.classList.toggle('btn-active-primary', Boolean(state.isScreenSharing));
    if (DOM.pipSizeSlider) DOM.pipSizeSlider.value = String(state.pipSize);
    if (DOM.pipSizeBadge) DOM.pipSizeBadge.textContent = `${state.pipSize}%`;
    if (DOM.pipShapeSelect) DOM.pipShapeSelect.value = state.pipShape;
    updatePipShapeCamHint();
    if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = state.pipPosition;
    if (DOM.pipBorderColor) DOM.pipBorderColor.value = state.pipBorderColor;
    if (DOM.pipBorderWidthSlider) DOM.pipBorderWidthSlider.value = String(state.pipBorderWidth);
    if (DOM.pipBorderWidthBadge) DOM.pipBorderWidthBadge.textContent = `${state.pipBorderWidth}px`;
    if (DOM.pipVoiceReactiveToggle) DOM.pipVoiceReactiveToggle.checked = Boolean(state.pipVoiceReactive);
    if (DOM.pipVoiceStyleGroup) {
        DOM.pipVoiceStyleGroup.style.display = state.pipVoiceReactive ? 'flex' : 'none';
    }
    const activeVoiceStyle = state.pipVoiceStyle || 'border';
    DOM.pipVoiceStyleCards?.forEach((card) => {
        card.classList.toggle('active', card.dataset.voiceStyle === activeVoiceStyle);
    });
    refreshPipBorderUIFn?.();

    const configuredExtraCount = Array.isArray(state.activeExtraCameras) ? state.activeExtraCameras.length : 0;
    if (DOM.dockMultiCamGroup) {
        DOM.dockMultiCamGroup.style.display = configuredExtraCount > 0 ? 'flex' : 'none';
    }
    if (DOM.multiCamToggle) {
        DOM.multiCamToggle.checked = Boolean(state.multiCamEnabled);
    }
    if (DOM.dockMultiCamSubtitle) {
        DOM.dockMultiCamSubtitle.textContent = state.multiCamEnabled
            ? `${configuredExtraCount} cámara(s) adicional(es) en vivo`
            : `Desactivado (${configuredExtraCount} cámara(s) guardada(s))`;
    }

    const sc = sanitizeScreenCrop(state.screenCrop);
    state.screenCrop = sc;
    if (DOM.screenCropToggle) DOM.screenCropToggle.checked = sc.enabled;
    if (DOM.screenCropDimToggle) DOM.screenCropDimToggle.checked = Boolean(state.screenCropDim);
    syncPhoneCodecUI();
    if (DOM.screenCropSubtitle) {
        if (sc.enabled) {
            const pctW = Math.round(sc.w * 100);
            const pctH = Math.round(sc.h * 100);
            DOM.screenCropSubtitle.textContent = `Activa (${pctW}% ancho × ${pctH}% alto del escritorio)`;
        } else {
            DOM.screenCropSubtitle.textContent = 'Completa (100%) — Ajusta libremente o oculta la barra de Windows';
        }
    }

    if (DOM.lowerThirdsToggle) DOM.lowerThirdsToggle.checked = Boolean(state.lowerThirdsActive);
    if (DOM.lowerThirdsInputs) DOM.lowerThirdsInputs.style.display = state.lowerThirdsActive ? 'flex' : 'none';
    DOM.lowerThirdsBanner?.classList.toggle('active', Boolean(state.lowerThirdsActive));
    if (DOM.ltColorInput) DOM.ltColorInput.value = state.ltColor || '#6366f1';
    DOM.ltColorSwatches?.forEach((btn) => {
        btn.classList.toggle('active', (btn.dataset.ltColor || '').toLowerCase() === (state.ltColor || '#6366f1').toLowerCase());
    });
    if (DOM.ltAnimSelect) DOM.ltAnimSelect.value = state.ltAnimation || 'none';
    if (DOM.ltMainText && DOM.ltNameInput) {
        DOM.ltMainText.textContent = DOM.ltNameInput.value || 'Creador de Contenido';
    }
    if (DOM.ltSubText && DOM.ltRoleInput) {
        DOM.ltSubText.textContent = DOM.ltRoleInput.value || 'Streaming con EdmaCam Pro';
    }
    if (DOM.ltSocialText && DOM.ltSocialInput) {
        DOM.ltSocialText.textContent = (DOM.ltSocialInput.value || 'edmacampro').replace('@', '');
    }

    if (DOM.watermarkToggle) DOM.watermarkToggle.checked = Boolean(state.watermarkActive);
    if (DOM.watermarkInputs) DOM.watermarkInputs.style.display = state.watermarkActive ? 'flex' : 'none';
    const wmSizePct = Math.round(Number.isFinite(state.watermarkSize) ? state.watermarkSize : 15);
    if (DOM.wmSizeSlider) DOM.wmSizeSlider.value = String(wmSizePct);
    if (DOM.wmSizeBadge) DOM.wmSizeBadge.textContent = `${wmSizePct}%`;
    const wmPct = Math.round((Number.isFinite(state.watermarkOpacity) ? state.watermarkOpacity : 0.85) * 100);
    if (DOM.wmOpacitySlider) DOM.wmOpacitySlider.value = String(wmPct);
    if (DOM.wmOpacityBadge) DOM.wmOpacityBadge.textContent = `${wmPct}%`;
    if (DOM.wmPositionSelect) DOM.wmPositionSelect.value = state.watermarkPosition || 'top-right';
    if (DOM.wmCustomPosControls) DOM.wmCustomPosControls.style.display = state.watermarkPosition === 'custom' ? 'flex' : 'none';
    const wmPosXPct = Math.round(Number.isFinite(state.watermarkPosX) ? state.watermarkPosX : 90);
    const wmPosYPct = Math.round(Number.isFinite(state.watermarkPosY) ? state.watermarkPosY : 12);
    if (DOM.wmPosXSlider) DOM.wmPosXSlider.value = String(wmPosXPct);
    if (DOM.wmPosXBadge) DOM.wmPosXBadge.textContent = `${wmPosXPct}%`;
    if (DOM.wmPosYSlider) DOM.wmPosYSlider.value = String(wmPosYPct);
    if (DOM.wmPosYBadge) DOM.wmPosYBadge.textContent = `${wmPosYPct}%`;
    if (DOM.wmRemoveBgToggle) DOM.wmRemoveBgToggle.checked = Boolean(state.watermarkRemoveBg);
    if (DOM.watermarkImg) DOM.watermarkImg.style.opacity = state.watermarkOpacity;

    if (DOM.emojiMaskToggle) DOM.emojiMaskToggle.checked = Boolean(state.emojiMaskActive);
    if (DOM.emojiControls) DOM.emojiControls.style.display = state.emojiMaskActive ? 'flex' : 'none';
    DOM.quickEmojiBtn?.classList.toggle('btn-active-primary', Boolean(state.emojiMaskActive));
    const emSizePct = Math.round((Number.isFinite(state.emojiScale) ? state.emojiScale : 1.0) * 100);
    if (DOM.emojiSizeSlider) DOM.emojiSizeSlider.value = String(emSizePct);
    if (DOM.emojiSizeBadge) DOM.emojiSizeBadge.textContent = `${emSizePct}%`;
    const emWidthPct = Math.round((Number.isFinite(state.emojiWidthScale) ? state.emojiWidthScale : 1.0) * 100);
    if (DOM.emojiWidthSlider) DOM.emojiWidthSlider.value = String(emWidthPct);
    if (DOM.emojiWidthBadge) DOM.emojiWidthBadge.textContent = `${emWidthPct}%`;
    const emHeightPct = Math.round((Number.isFinite(state.emojiHeightScale) ? state.emojiHeightScale : 1.0) * 100);
    if (DOM.emojiHeightSlider) DOM.emojiHeightSlider.value = String(emHeightPct);
    if (DOM.emojiHeightBadge) DOM.emojiHeightBadge.textContent = `${emHeightPct}%`;
    if (DOM.emojiOffsetYSlider) DOM.emojiOffsetYSlider.value = String(state.emojiOffsetY || 0);
    if (DOM.emojiOffsetYBadge) DOM.emojiOffsetYBadge.textContent = `${state.emojiOffsetY || 0}px`;
    if (DOM.emojiAutoTrackToggle) DOM.emojiAutoTrackToggle.checked = Boolean(state.emojiAutoTrack);
    if (DOM.emojiLipSyncToggle) DOM.emojiLipSyncToggle.checked = Boolean(state.emojiLipSync);
    document.querySelectorAll('#emojiPickerGrid .emoji-btn').forEach(btn => {
        btn.classList.toggle('active', state.emojiMaskType === 'emoji' && btn.dataset.emoji === state.selectedEmoji);
    });
    document.querySelectorAll('#imageMaskGrid .image-mask-btn').forEach(btn => {
        const imgEl = btn.querySelector('img');
        const src = btn.dataset.maskSrc || imgEl?.src || '';
        btn.classList.toggle('active', state.emojiMaskType === 'image' && Boolean(state.selectedMaskImageSrc) && src === state.selectedMaskImageSrc);
    });

    if (DOM.prompterToggle) DOM.prompterToggle.checked = Boolean(state.prompterActive);
    DOM.prompterWindow?.classList.toggle('active', Boolean(state.prompterActive));
    DOM.quickPrompterBtn?.classList.toggle('btn-active-primary', Boolean(state.prompterActive));
    DOM.prompterWindow?.classList.toggle('mirrored', Boolean(state.prompterMirrored));
    if (DOM.prompterSpeedSlider) DOM.prompterSpeedSlider.value = String(state.prompterSpeed || 4);
    if (DOM.prompterSpeedBadge) DOM.prompterSpeedBadge.textContent = `${state.prompterSpeed || 4}x`;
    if (DOM.prompterFontSlider) DOM.prompterFontSlider.value = String(state.prompterFontSize || 22);
    if (DOM.prompterFontBadge) DOM.prompterFontBadge.textContent = `${state.prompterFontSize || 22}px`;
    if (DOM.prompterTextDisplay) DOM.prompterTextDisplay.style.fontSize = `${state.prompterFontSize || 22}px`;
    syncFloatingPrompterState();

    if (DOM.systemAudioVolSlider) DOM.systemAudioVolSlider.value = String(state.systemAudioVolume ?? 80);
    if (DOM.systemAudioVolBadge) DOM.systemAudioVolBadge.textContent = `${state.systemAudioVolume ?? 80}%`;

    if (DOM.pipRecModeFullBtn) DOM.pipRecModeFullBtn.classList.toggle('active', state.pipRecMode === 'full');
    if (DOM.pipRecModeCameraBtn) DOM.pipRecModeCameraBtn.classList.toggle('active', state.pipRecMode === 'camera');
    if (DOM.pipRecModeSeparateBtn) DOM.pipRecModeSeparateBtn.classList.toggle('active', state.pipRecMode === 'separate');

    if (DOM.streamSourceCameraBtn && DOM.streamSourceScreenBtn) {
        const isCamSrc = (state.outputSource || 'camera') === 'camera';
        DOM.streamSourceCameraBtn.style.background = isCamSrc ? '#6366f1' : 'transparent';
        DOM.streamSourceCameraBtn.style.color = isCamSrc ? '#ffffff' : '#94a3b8';
        DOM.streamSourceCameraBtn.style.fontWeight = isCamSrc ? '600' : '500';
        DOM.streamSourceScreenBtn.style.background = !isCamSrc ? '#6366f1' : 'transparent';
        DOM.streamSourceScreenBtn.style.color = !isCamSrc ? '#ffffff' : '#94a3b8';
        DOM.streamSourceScreenBtn.style.fontWeight = !isCamSrc ? '600' : '500';
    }

    refreshTransformUIFn?.();
    applyTransformToElements();
}

const extraCameraStreamPool = new Map();

function disposeExtraStreamEntry(entry) {
    if (!entry) return;
    if (entry.type === 'ip') {
        if (entry.pollTimer) {
            clearInterval(entry.pollTimer);
            entry.pollTimer = null;
        }
        if (entry.img) {
            try { entry.img.src = ''; } catch (_) { }
            entry.img = null;
        }
    } else {
        try { entry.stream?.getTracks().forEach(t => t.stop()); } catch (_) { }
        try { if (entry.videoEl) entry.videoEl.srcObject = null; } catch (_) { }
    }
}

function stopAllExtraCameraStreams() {
    for (const [deviceId, entry] of extraCameraStreamPool.entries()) {
        disposeExtraStreamEntry(entry);
        extraCameraStreamPool.delete(deviceId);
    }
}

async function syncExtraCameraStreams(extraConfigs) {
    const primaryId = getActivePrimaryCameraId();
    const normPrimaryId = normalizeCameraShapeKey(primaryId);
    const primaryIsUsbPhone = Boolean(state.isIpCamera && isUsbCameraUrl(primaryId) && activeUsbPhoneIp);
    const neededIds = new Set();
    if (Array.isArray(extraConfigs)) {
        for (const cfg of extraConfigs) {
            const devId = cfg?.deviceId;
            if (!devId) continue;
            if (normalizeCameraShapeKey(devId) === normPrimaryId) continue;
            if (primaryIsUsbPhone && isSameWifiPhoneUrl(devId, activeUsbPhoneIp)) {
                console.warn('Omitiendo cámara extra Wi-Fi duplicada del mismo teléfono USB:', devId);
                continue;
            }
            neededIds.add(devId);
        }
    }

    for (const [deviceId, entry] of extraCameraStreamPool.entries()) {
        if (!neededIds.has(deviceId)) {
            disposeExtraStreamEntry(entry);
            extraCameraStreamPool.delete(deviceId);
        }
    }

    for (const deviceId of neededIds) {
        if (extraCameraStreamPool.has(deviceId)) continue;
        const isIpUrl = deviceId.startsWith('http://') || deviceId.startsWith('https://');
        if (isIpUrl) {
            const canvas = document.createElement('canvas');
            canvas.width = 1280;
            canvas.height = 720;
            const ctx = canvas.getContext('2d', { alpha: false });
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = deviceId;

            const frameUrl = deviceId.replace(/\/video|\/mjpeg/i, '/frame');
            const entry = { type: 'ip', url: deviceId, img, canvas, ctx, hasFrame: false, fetching: false, pollTimer: null };
            entry.pollTimer = setInterval(async () => {
                if (entry.img && entry.img.naturalWidth > 0) return;
                if (entry.fetching) return;
                entry.fetching = true;
                try {
                    const res = await fetch(frameUrl, { cache: 'no-store' });
                    if (res.ok) {
                        const blob = await res.blob();
                        const bitmap = await createImageBitmap(blob);
                        if (entry.canvas.width !== bitmap.width || entry.canvas.height !== bitmap.height) {
                            entry.canvas.width = bitmap.width;
                            entry.canvas.height = bitmap.height;
                        }
                        entry.ctx.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
                        entry.ctx.drawImage(bitmap, 0, 0, entry.canvas.width, entry.canvas.height);
                        bitmap.close();
                        entry.hasFrame = true;
                    }
                } catch (_) {
                } finally {
                    entry.fetching = false;
                }
            }, 60);

            extraCameraStreamPool.set(deviceId, entry);
        } else {
            try {
                const stream = await openCameraStream(deviceId, { width: 1280, height: 720, fps: 30 });
                const videoEl = document.createElement('video');
                videoEl.muted = true;
                videoEl.playsInline = true;
                videoEl.autoplay = true;
                videoEl.srcObject = stream;
                await videoEl.play().catch(() => {});
                extraCameraStreamPool.set(deviceId, { type: 'usb', stream, videoEl });
            } catch (err) {
                console.warn('No se pudo abrir cámara extra:', deviceId, err);
            }
        }
    }
}

function getExtraCameraVideoSource(deviceId) {
    if (!deviceId) return null;
    const primaryId = getActivePrimaryCameraId();
    if (deviceId === primaryId) {
        return getActiveVideoSource();
    }
    const entry = extraCameraStreamPool.get(deviceId);
    if (!entry) return null;
    if (entry.type === 'ip') {
        if (entry.img && entry.img.naturalWidth > 0) {
            if (entry.canvas.width !== entry.img.naturalWidth || entry.canvas.height !== entry.img.naturalHeight) {
                entry.canvas.width = entry.img.naturalWidth;
                entry.canvas.height = entry.img.naturalHeight;
            }
            entry.ctx.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
            entry.ctx.drawImage(entry.img, 0, 0, entry.canvas.width, entry.canvas.height);
            entry.hasFrame = true;
            return entry.canvas;
        }
        return entry.hasFrame ? entry.canvas : null;
    }
    if (entry.videoEl && entry.videoEl.readyState >= 2) {
        return entry.videoEl;
    }
    return null;
}

function syncGlowControlsAvailability() {
    const canUseGlow = state.bgMode !== 'none';
    if (!canUseGlow) {
        state.glowEnabled = false;
    }
    if (DOM.glowToggle) {
        DOM.glowToggle.disabled = !canUseGlow;
        DOM.glowToggle.checked = Boolean(canUseGlow && state.glowEnabled);
    }
    if (DOM.glowControlCard) {
        DOM.glowControlCard.style.opacity = canUseGlow ? '1' : '0.52';
    }
    if (DOM.glowControlSubtitle) {
        DOM.glowControlSubtitle.textContent = canUseGlow
            ? 'Delinea tu silueta en vivo'
            : 'Desactivado en Cámara Natural (requiere efecto de fondo)';
    }
    if (DOM.glowOptions) {
        DOM.glowOptions.style.display = (canUseGlow && state.glowEnabled) ? 'flex' : 'none';
    }
}

async function applySceneConfig(rawCfg, options = {}) {
    const allowScreenShareStart = options.allowScreenShareStart !== false;
    const skipCameraStart = Boolean(options.skipCameraStart);
    const silent = Boolean(options.silent);
    const cfg = { ...createBaseSceneDefaults(), ...(rawCfg || {}) };
    if (rawCfg && typeof rawCfg === 'object') {
        const mergedStyles = cloneCameraPipStylesMap(state.cameraPipStyles);
        if ('cameraPipShapes' in rawCfg && rawCfg.cameraPipShapes && typeof rawCfg.cameraPipShapes === 'object') {
            const nextShapeMap = {};
            for (const [k, v] of Object.entries(rawCfg.cameraPipShapes)) {
                const normKey = normalizeCameraShapeKey(k);
                if (normKey && VALID_PIP_SHAPES.has(v)) {
                    nextShapeMap[normKey] = v;
                    mergedStyles[normKey] = { ...(mergedStyles[normKey] || {}), pipShape: v };
                }
            }
            state.cameraPipShapes = nextShapeMap;
        }
        if ('cameraPipStyles' in rawCfg && rawCfg.cameraPipStyles && typeof rawCfg.cameraPipStyles === 'object') {
            const parsedStyles = cloneCameraPipStylesMap(rawCfg.cameraPipStyles);
            for (const [k, v] of Object.entries(parsedStyles)) {
                mergedStyles[k] = { ...(mergedStyles[k] || {}), ...v };
                if (v.pipShape) state.cameraPipShapes[k] = v.pipShape;
            }
        }
        state.cameraPipStyles = mergedStyles;
    }

    const forcedPipFields = options.forceScenePipStyles instanceof Set
        ? options.forceScenePipStyles
        : (options.forceScenePipShape ? new Set(['pipShape']) : new Set());

    // Optional per-scene primary camera switch (USB or Wi-Fi/IP) — only when available and never overwriting user preference with a dead camera
    if (cfg.primaryCameraId && !state.isRecording) {
        const isTargetIp = cfg.primaryCameraId.startsWith('http://') || cfg.primaryCameraId.startsWith('https://');
        const currentPrimaryId = getActivePrimaryCameraId();
        if (isTargetIp) {
            if (!state.isIpCamera || currentPrimaryId !== cfg.primaryCameraId) {
                if (!skipCameraStart && state.isCameraRunning) {
                    const connected = await connectIpCamera({
                        urlOverride: cfg.primaryCameraId,
                        skipCameraShapeRestore: forcedPipFields.size > 0
                    });
                    if (connected) {
                        state.preferredPrimaryCameraId = cfg.primaryCameraId;
                        state.hasSavedCameraPref = true;
                        if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = cfg.primaryCameraId;
                        if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = cfg.primaryCameraId;
                    }
                } else if (!skipCameraStart && (state.discoveredIpCameras || []).some(c => c.deviceId === cfg.primaryCameraId)) {
                    state.preferredPrimaryCameraId = cfg.primaryCameraId;
                    state.hasSavedCameraPref = true;
                    if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = cfg.primaryCameraId;
                    if (DOM.cameraDeviceSelect && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === cfg.primaryCameraId)) {
                        DOM.cameraDeviceSelect.value = cfg.primaryCameraId;
                    }
                } else if (skipCameraStart && !state.hasSavedCameraPref) {
                    state.preferredPrimaryCameraId = cfg.primaryCameraId;
                    state.hasSavedCameraPref = true;
                }
            }
        } else if (
            state.availableVideoInputs.some(c => c.deviceId === cfg.primaryCameraId) &&
            (state.isIpCamera || currentPrimaryId !== cfg.primaryCameraId)
        ) {
            if (!skipCameraStart && state.isCameraRunning) {
                if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = cfg.primaryCameraId;
                const started = await startCamera({ skipCameraShapeRestore: forcedPipFields.size > 0 });
                if (started) {
                    state.preferredPrimaryCameraId = cfg.primaryCameraId;
                    state.hasSavedCameraPref = true;
                }
            } else if (!skipCameraStart) {
                state.preferredPrimaryCameraId = cfg.primaryCameraId;
                state.hasSavedCameraPref = true;
                if (DOM.cameraDeviceSelect && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === cfg.primaryCameraId)) {
                    DOM.cameraDeviceSelect.value = cfg.primaryCameraId;
                }
            } else if (skipCameraStart && !state.hasSavedCameraPref) {
                state.preferredPrimaryCameraId = cfg.primaryCameraId;
                state.hasSavedCameraPref = true;
                if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = cfg.primaryCameraId;
            }
        }
    }

    const wantScreen = Boolean(cfg.isScreenSharing);

    // Handle screen sharing transition cleanly without interrupting an ongoing recording
    if (!allowScreenShareStart) {
        state.sceneShowScreen = Boolean(wantScreen && state.isScreenSharing);
    } else if (state.isRecording) {
        if (wantScreen && !state.isScreenSharing) {
            await toggleScreenShare({ skipRecModeSync: true, silent: true });
        }
        state.sceneShowScreen = wantScreen && Boolean(state.isScreenSharing);
    } else {
        if (wantScreen !== Boolean(state.isScreenSharing)) {
            await toggleScreenShare({ skipRecModeSync: true, silent: true });
        }
        state.sceneShowScreen = wantScreen && Boolean(state.isScreenSharing);
    }

    // Scene Controller dominance: keep "Al Grabar en Video (MP4)" compatible with active scene
    if (!state.isRecording && !options.skipRecModeSync) {
        if (state.activeSceneId) {
            if (wantScreen) state.lastScreenSceneId = state.activeSceneId;
            else state.lastCameraSceneId = state.activeSceneId;
        }
        if (wantScreen) {
            if (allowScreenShareStart && !state.isScreenSharing) {
                // Screen picker was cancelled -> keep recording mode safe on camera
                state.pipRecMode = 'camera';
                state.outputSource = 'camera';
            } else {
                const sceneRec = cfg.pipRecMode;
                if (sceneRec === 'separate' || state.pipRecMode === 'separate') {
                    state.pipRecMode = 'separate';
                } else {
                    state.pipRecMode = 'full';
                }
                state.outputSource = 'screen';
            }
        } else {
            state.pipRecMode = 'camera';
            state.outputSource = 'camera';
        }
        try { localStorage.setItem('edmacam-pip-rec-mode', state.pipRecMode); } catch (_) {}
    }

    const carryBackgroundEffects = Boolean(
        !options.skipCarryover &&
        !skipCameraStart &&
        cfg.bgMode === 'none' &&
        state.bgMode !== 'none' &&
        (cfg.cameraPipActive || (options.prevSceneBgMode || 'none') === 'none')
    );

    if (!carryBackgroundEffects) {
        state.bgMode = cfg.bgMode;
        state.blurAmount = cfg.blurAmount;
        state.animatedBgType = cfg.animatedBgType;
        state.activeBgPreset = cfg.activeBgPreset;
        state.chromaKeyColor = cfg.chromaKeyColor;
        state.chromaTolerance = cfg.chromaTolerance;
        state.chromaSmoothness = cfg.chromaSmoothness;
        state.chromaBgType = cfg.chromaBgType || 'preset:cyber';
        state.gradientColors = Array.isArray(cfg.gradientColors) ? [...cfg.gradientColors] : ['#6366f1', '#a855f7'];
        state.solidBgColor = cfg.solidBgColor;
        state.customBgWidthScale = Number.isFinite(cfg.customBgWidthScale) ? cfg.customBgWidthScale : 1.0;
        state.customBgHeightScale = Number.isFinite(cfg.customBgHeightScale) ? cfg.customBgHeightScale : 1.0;
        state.customBgFitMode = cfg.customBgFitMode || 'cover';
    }

    state.glowEnabled = Boolean(state.bgMode !== 'none' && cfg.glowEnabled);
    state.glowColor = cfg.glowColor;
    state.glowWidth = cfg.glowWidth;

    const targetBeautyNeutral = (
        (cfg.beautyLevel || 0) === 0 &&
        (cfg.beautyGlow || 0) === 0 &&
        (cfg.beautyWarmth || 0) === 0 &&
        (cfg.activeLUT || 'none') === 'none'
    );
    const carryBeautyAndLut = Boolean(
        !options.skipCarryover &&
        !skipCameraStart &&
        targetBeautyNeutral &&
        (cfg.cameraPipActive || (options.prevSceneBgMode || 'none') === 'none') &&
        ((state.beautyLevel || 0) > 0 || (state.beautyGlow || 0) > 0 || (state.beautyWarmth || 0) > 0 || (state.activeLUT && state.activeLUT !== 'none'))
    );
    if (!carryBeautyAndLut) {
        state.beautyLevel = cfg.beautyLevel;
        state.beautyGlow = Number.isFinite(cfg.beautyGlow) ? cfg.beautyGlow : 0;
        state.beautyWarmth = Number.isFinite(cfg.beautyWarmth) ? cfg.beautyWarmth : 0;
        state.beautyPreset = cfg.beautyPreset || 'natural';
        state.activeLUT = cfg.activeLUT;
    }

    if (!skipCameraStart && state.bgMode !== 'none' && state.bgMode !== 'chroma' && !state.isMediaPipeReady) {
        initMediaPipeSegmentation();
    }
    state.brightness = cfg.brightness;
    state.contrast = cfg.contrast;
    state.saturation = cfg.saturation;
    state.temperature = cfg.temperature;
    state.vignette = cfg.vignette;

    state.cameraPipActive = Boolean(cfg.cameraPipActive);
    const effectiveStyleCamId = cfg.primaryCameraId || getActivePrimaryCameraId() || state.preferredPrimaryCameraId || '';
    const savedCamStyle = getSavedCameraPipStyle(effectiveStyleCamId);
    const resolvePipField = (key, fallback) => {
        if (skipCameraStart || forcedPipFields.has(key)) return fallback;
        return (key in savedCamStyle) ? savedCamStyle[key] : fallback;
    };
    state.pipSize = resolvePipField('pipSize', cfg.pipSize);
    state.pipShape = resolvePipField('pipShape', cfg.pipShape);
    state.pipPosition = resolvePipField('pipPosition', cfg.pipPosition);
    const resolvedCustomPos = resolvePipField('pipCustomPos', cfg.pipCustomPos);
    state.pipCustomPos = resolvedCustomPos
        ? { ...resolvedCustomPos }
        : (state.pipPosition === 'custom' ? { normX: 0.92, normY: 0.92 } : null);
    state.pipBorderColor = resolvePipField('pipBorderColor', cfg.pipBorderColor);
    state.pipBorderMode = resolvePipField('pipBorderMode', cfg.pipBorderMode);
    state.pipBorderWidth = resolvePipField('pipBorderWidth', cfg.pipBorderWidth);
    state.pipRainbowBorder = state.pipBorderMode === 'argb';
    state.pipVoiceReactive = Boolean(resolvePipField('pipVoiceReactive', cfg.pipVoiceReactive));
    state.pipVoiceStyle = resolvePipField('pipVoiceStyle', cfg.pipVoiceStyle) || 'border';

    if (!skipCameraStart && state.pipVoiceReactive && (!state.micStream || !state.audioAnalyser)) {
        setupMicrophone().catch(() => {});
    }

    if (cfg.transformTarget === 'pip' || cfg.transformTarget === 'both' || cfg.transformTarget === 'main') {
        state.transformTarget = cfg.transformTarget;
    }
    state.zoom = cfg.zoom;
    state.flipH = Boolean(cfg.flipH);
    state.flipV = Boolean(cfg.flipV);
    state.rotation = cfg.rotation;
    if ('centerStageEnabled' in (rawCfg || {})) {
        state.centerStageEnabled = Boolean(rawCfg.centerStageEnabled);
        if (!state.centerStageEnabled) {
            state.centerStagePanX = 0;
            state.centerStagePanY = 0;
        }
        if (!skipCameraStart && state.centerStageEnabled && !state.isFaceDetectorReady) {
            initFaceDetector();
        }
    }
    state.pipZoom = cfg.pipZoom;
    state.pipFlipH = Boolean(cfg.pipFlipH);
    state.pipFlipV = Boolean(cfg.pipFlipV);
    state.pipRotation = cfg.pipRotation;

    state.lowerThirdsActive = Boolean(cfg.lowerThirdsActive);
    state.emojiMaskActive = Boolean(cfg.emojiMaskActive);
    if (!skipCameraStart && state.emojiMaskActive && !state.isFaceDetectorReady) {
        initFaceDetector();
    }
    if (allowScreenShareStart === false) {
        state.prompterActive = Boolean(cfg.prompterActive);
    } else if (cfg.prompterActive) {
        state.prompterActive = true;
    }

    // Full studio preferences (only overwritten when explicitly present in rawCfg)
    if (rawCfg && typeof rawCfg === 'object') {
        if (allowScreenShareStart === false && 'pipRecMode' in rawCfg && (rawCfg.pipRecMode === 'full' || rawCfg.pipRecMode === 'camera' || rawCfg.pipRecMode === 'separate')) {
            state.pipRecMode = rawCfg.pipRecMode;
            try { localStorage.setItem('edmacam-pip-rec-mode', state.pipRecMode); } catch (_) {}
        }
        if (allowScreenShareStart === false && 'outputSource' in rawCfg && (rawCfg.outputSource === 'camera' || rawCfg.outputSource === 'screen')) {
            state.outputSource = rawCfg.outputSource;
        }
        if ('screenCrop' in rawCfg && rawCfg.screenCrop) {
            state.screenCrop = sanitizeScreenCrop(rawCfg.screenCrop);
        }
        if ('screenCropDim' in rawCfg) {
            state.screenCropDim = Boolean(rawCfg.screenCropDim);
        }
        if ('resQuality' in rawCfg && DOM.resQualitySelect && rawCfg.resQuality) {
            if (Array.from(DOM.resQualitySelect.options).some(o => o.value === rawCfg.resQuality)) {
                DOM.resQualitySelect.value = rawCfg.resQuality;
            }
        }
        if ('audioDeviceId' in rawCfg) {
            state.preferredAudioDeviceId = rawCfg.audioDeviceId || '';
            state.hasSavedAudioPref = true;
            if (DOM.audioDeviceSelect && Array.from(DOM.audioDeviceSelect.options).some(o => o.value === state.preferredAudioDeviceId)) {
                DOM.audioDeviceSelect.value = state.preferredAudioDeviceId;
            }
        }
        if ('noiseCancel' in rawCfg && DOM.noiseCancelToggle) {
            DOM.noiseCancelToggle.checked = Boolean(rawCfg.noiseCancel);
        }
        if ('micGain' in rawCfg && Number.isFinite(rawCfg.micGain)) {
            state.micGain = rawCfg.micGain;
        }
        if ('micStudioMode' in rawCfg) {
            state.micStudioMode = Boolean(rawCfg.micStudioMode);
        }
        if ('micGateEnabled' in rawCfg) state.micGateEnabled = Boolean(rawCfg.micGateEnabled);
        if ('micGateThresholdDb' in rawCfg && Number.isFinite(rawCfg.micGateThresholdDb)) state.micGateThresholdDb = rawCfg.micGateThresholdDb;
        if ('micLimiterEnabled' in rawCfg) state.micLimiterEnabled = Boolean(rawCfg.micLimiterEnabled);
        if ('micMono' in rawCfg) state.micMono = Boolean(rawCfg.micMono);
        if ('micMonitorEnabled' in rawCfg) state.micMonitorEnabled = Boolean(rawCfg.micMonitorEnabled);
        if ('micMonitorVolume' in rawCfg && Number.isFinite(rawCfg.micMonitorVolume)) state.micMonitorVolume = rawCfg.micMonitorVolume;
        if ('micDelayMs' in rawCfg && Number.isFinite(rawCfg.micDelayMs)) state.micDelayMs = rawCfg.micDelayMs;
        if (Number.isFinite(rawCfg.phoneMicDelayMs)) state.phoneMicDelayMs = rawCfg.phoneMicDelayMs;
        if ('phoneMicDelayAuto' in rawCfg) state.phoneMicDelayAuto = Boolean(rawCfg.phoneMicDelayAuto);
        if ('phoneForceMjpeg' in rawCfg) state.phoneForceMjpeg = Boolean(rawCfg.phoneForceMjpeg);
        if ('micEqPreset' in rawCfg && rawCfg.micEqPreset) state.micEqPreset = rawCfg.micEqPreset;
        if ('micEqLow' in rawCfg && Number.isFinite(rawCfg.micEqLow)) state.micEqLow = rawCfg.micEqLow;
        if ('micEqMid' in rawCfg && Number.isFinite(rawCfg.micEqMid)) state.micEqMid = rawCfg.micEqMid;
        if ('micEqHigh' in rawCfg && Number.isFinite(rawCfg.micEqHigh)) state.micEqHigh = rawCfg.micEqHigh;
        if ('micVoiceFx' in rawCfg && rawCfg.micVoiceFx) state.micVoiceFx = rawCfg.micVoiceFx;
        if ('micDuckingEnabled' in rawCfg) state.micDuckingEnabled = Boolean(rawCfg.micDuckingEnabled);
        if ('micDuckingAmount' in rawCfg && Number.isFinite(rawCfg.micDuckingAmount)) state.micDuckingAmount = rawCfg.micDuckingAmount;
        if ('activeMixProfileId' in rawCfg && rawCfg.activeMixProfileId) state.activeMixProfileId = rawCfg.activeMixProfileId;
        if ('mixVoiceTargetCenter' in rawCfg && Number.isFinite(rawCfg.mixVoiceTargetCenter)) state.mixVoiceTargetCenter = rawCfg.mixVoiceTargetCenter;
        if ('mixSysTargetCenter' in rawCfg && Number.isFinite(rawCfg.mixSysTargetCenter)) state.mixSysTargetCenter = rawCfg.mixSysTargetCenter;
        applyMicProcessingSettings();
        if ('ringLightEnabled' in rawCfg) state.ringLightEnabled = Boolean(rawCfg.ringLightEnabled);
        if ('ringLightColor' in rawCfg && rawCfg.ringLightColor) state.ringLightColor = rawCfg.ringLightColor;
        if ('ringLightIntensity' in rawCfg && Number.isFinite(rawCfg.ringLightIntensity)) state.ringLightIntensity = rawCfg.ringLightIntensity;
        if ('ringLightSize' in rawCfg && Number.isFinite(rawCfg.ringLightSize)) state.ringLightSize = rawCfg.ringLightSize;
        if ('socialSafeGuide' in rawCfg) state.socialSafeGuide = Boolean(rawCfg.socialSafeGuide);
        if ('recCountdownEnabled' in rawCfg) state.recCountdownEnabled = Boolean(rawCfg.recCountdownEnabled);
        if ('studioSoundVolume' in rawCfg && Number.isFinite(rawCfg.studioSoundVolume)) state.studioSoundVolume = rawCfg.studioSoundVolume;
        if (typeof syncRingLightOverlay === 'function') syncRingLightOverlay();
        if ('systemAudioVolume' in rawCfg && Number.isFinite(rawCfg.systemAudioVolume)) {
            state.systemAudioVolume = rawCfg.systemAudioVolume;
        }
        if ('ltName' in rawCfg && DOM.ltNameInput) DOM.ltNameInput.value = rawCfg.ltName;
        if ('ltRole' in rawCfg && DOM.ltRoleInput) DOM.ltRoleInput.value = rawCfg.ltRole;
        if ('ltSocial' in rawCfg && DOM.ltSocialInput) DOM.ltSocialInput.value = rawCfg.ltSocial;
        if ('ltColor' in rawCfg && rawCfg.ltColor) state.ltColor = rawCfg.ltColor;
        if ('ltAnimation' in rawCfg && rawCfg.ltAnimation) state.ltAnimation = rawCfg.ltAnimation;
        if ('watermarkActive' in rawCfg) state.watermarkActive = Boolean(rawCfg.watermarkActive);
        if ('watermarkOpacity' in rawCfg && Number.isFinite(rawCfg.watermarkOpacity)) {
            state.watermarkOpacity = rawCfg.watermarkOpacity;
        }
        if ('watermarkSize' in rawCfg && Number.isFinite(rawCfg.watermarkSize)) {
            state.watermarkSize = rawCfg.watermarkSize;
        }
        if ('watermarkPosition' in rawCfg && rawCfg.watermarkPosition) {
            state.watermarkPosition = rawCfg.watermarkPosition;
        }
        if ('watermarkPosX' in rawCfg && Number.isFinite(rawCfg.watermarkPosX)) {
            state.watermarkPosX = rawCfg.watermarkPosX;
        }
        if ('watermarkPosY' in rawCfg && Number.isFinite(rawCfg.watermarkPosY)) {
            state.watermarkPosY = rawCfg.watermarkPosY;
        }
        if ('watermarkRemoveBg' in rawCfg) {
            state.watermarkRemoveBg = Boolean(rawCfg.watermarkRemoveBg);
        }
        if ('emojiMaskType' in rawCfg) state.emojiMaskType = rawCfg.emojiMaskType === 'image' ? 'image' : 'emoji';
        if ('selectedEmoji' in rawCfg && rawCfg.selectedEmoji) state.selectedEmoji = rawCfg.selectedEmoji;
        if ('selectedMaskImageSrc' in rawCfg && rawCfg.selectedMaskImageSrc) {
            state.selectedMaskImageSrc = rawCfg.selectedMaskImageSrc;
            getMaskImage(rawCfg.selectedMaskImageSrc);
        }
        if ('emojiScale' in rawCfg && Number.isFinite(rawCfg.emojiScale)) state.emojiScale = rawCfg.emojiScale;
        if ('emojiWidthScale' in rawCfg && Number.isFinite(rawCfg.emojiWidthScale)) state.emojiWidthScale = rawCfg.emojiWidthScale;
        if ('emojiHeightScale' in rawCfg && Number.isFinite(rawCfg.emojiHeightScale)) state.emojiHeightScale = rawCfg.emojiHeightScale;
        if ('emojiOffsetY' in rawCfg && Number.isFinite(rawCfg.emojiOffsetY)) state.emojiOffsetY = rawCfg.emojiOffsetY;
        if ('emojiAutoTrack' in rawCfg) state.emojiAutoTrack = Boolean(rawCfg.emojiAutoTrack);
        if ('emojiLipSync' in rawCfg) state.emojiLipSync = Boolean(rawCfg.emojiLipSync);
        if ('prompterSpeed' in rawCfg && Number.isFinite(rawCfg.prompterSpeed)) state.prompterSpeed = rawCfg.prompterSpeed;
        if ('prompterFontSize' in rawCfg && Number.isFinite(rawCfg.prompterFontSize)) state.prompterFontSize = rawCfg.prompterFontSize;
        if ('prompterMirrored' in rawCfg) state.prompterMirrored = Boolean(rawCfg.prompterMirrored);
        if ('prompterText' in rawCfg && DOM.prompterTextArea && typeof rawCfg.prompterText === 'string') {
            DOM.prompterTextArea.value = rawCfg.prompterText;
        }
    }

    if (cfg.currentRatio && cfg.currentRatio !== state.currentRatio && !state.isRecording) {
        setAspectRatio(cfg.currentRatio, silent || !allowScreenShareStart);
    }

    const nextExtraCameras = Array.isArray(cfg.extraCameras)
        ? cfg.extraCameras.map(c => ({ ...c }))
        : [];
    const hasSavedMultiFlag = typeof rawCfg?.multiCamEnabled === 'boolean';
    state.activeExtraCameras = nextExtraCameras;
    state.multiCamEnabled = hasSavedMultiFlag
        ? rawCfg.multiCamEnabled
        : (nextExtraCameras.length > 0);
    if (!skipCameraStart || state.isCameraRunning) {
        syncExtraCameraStreams(state.multiCamEnabled ? state.activeExtraCameras : []);
    } else if (!state.multiCamEnabled) {
        stopAllExtraCameraStreams();
    }

    syncDockControlsFromState();
    syncFloatingPipState();
    updateDisplayMode();
}

function renderSceneControllerUI() {
    // 1. Quick Stage Switcher Bar
    if (DOM.sceneBarChips) {
        DOM.sceneBarChips.innerHTML = '';
        state.scenes.forEach((scene, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `scene-bar-chip${scene.id === state.activeSceneId ? ' active' : ''}`;
            btn.title = index < 9
                ? `${scene.name} (Atajo: tecla ${index + 1})`
                : scene.name;

            if (index < 9) {
                const hk = document.createElement('span');
                hk.className = 'scene-bar-hotkey';
                hk.textContent = String(index + 1);
                btn.appendChild(hk);
            }

            const label = document.createElement('span');
            label.textContent = scene.name;
            btn.appendChild(label);

            btn.addEventListener('click', () => switchToScene(scene.id));
            DOM.sceneBarChips.appendChild(btn);
        });
    }

    // 2. Full Scene Controller List in Dock
    if (DOM.sceneControllerList) {
        DOM.sceneControllerList.innerHTML = '';
        state.scenes.forEach((scene, index) => {
            const row = document.createElement('div');
            row.className = `scene-item${scene.id === state.activeSceneId ? ' active' : ''}`;

            const main = document.createElement('div');
            main.className = 'scene-item-main';

            const hk = document.createElement('span');
            hk.className = 'scene-bar-hotkey';
            hk.textContent = index < 9 ? String(index + 1) : '•';
            main.appendChild(hk);

            const info = document.createElement('div');
            info.className = 'scene-item-info';

            if (state.editingSceneId === scene.id) {
                const input = document.createElement('input');
                input.type = 'text';
                input.className = 'pro-input';
                input.value = scene.name;
                input.maxLength = 28;
                input.style.cssText = 'padding: 3px 7px; font-size: 0.76rem; height: 24px;';
                const commitRename = () => {
                    const next = input.value.trim();
                    state.editingSceneId = null;
                    if (next && next !== scene.name) {
                        scene.name = next;
                        saveScenesToStorage();
                        showToast(`✏️ Escena renombrada a "${next}"`, 'fa-pen');
                    }
                    renderSceneControllerUI();
                };
                input.addEventListener('click', (ev) => ev.stopPropagation());
                input.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter') {
                        ev.preventDefault();
                        commitRename();
                    } else if (ev.key === 'Escape') {
                        ev.preventDefault();
                        state.editingSceneId = null;
                        renderSceneControllerUI();
                    }
                });
                input.addEventListener('blur', commitRename);
                info.appendChild(input);
                requestAnimationFrame(() => {
                    input.focus();
                    input.select();
                });
            } else {
                const nameEl = document.createElement('span');
                nameEl.className = 'scene-item-name';
                nameEl.textContent = scene.name;
                info.appendChild(nameEl);

                const tagsEl = document.createElement('span');
                tagsEl.className = 'scene-item-tags';
                tagsEl.textContent = getSceneTagsSummary(scene.config || {});
                info.appendChild(tagsEl);

                main.addEventListener('click', () => switchToScene(scene.id));
            }

            main.appendChild(info);
            row.appendChild(main);

            const actions = document.createElement('div');
            actions.className = 'scene-item-actions';

            const updateBtn = document.createElement('button');
            updateBtn.type = 'button';
            updateBtn.className = 'scene-item-action-btn';
            updateBtn.title = 'Actualizar esta escena con la vista actual';
            updateBtn.innerHTML = '<i class="fas fa-floppy-disk"></i>';
            updateBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                updateSceneFromCurrent(scene.id);
            });
            actions.appendChild(updateBtn);

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'scene-item-action-btn';
            editBtn.title = 'Editar escena (forma, formato, pantalla y cámaras)';
            editBtn.innerHTML = '<i class="fas fa-pen"></i>';
            editBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                openSceneEditorModal(scene.id);
            });
            actions.appendChild(editBtn);

            if (state.scenes.length > 1) {
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'scene-item-action-btn delete';
                delBtn.title = 'Eliminar escena';
                delBtn.innerHTML = '<i class="fas fa-trash"></i>';
                delBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    deleteScene(scene.id);
                });
                actions.appendChild(delBtn);
            }

            row.appendChild(actions);
            DOM.sceneControllerList.appendChild(row);
        });
    }

    syncFloatingSceneMenuState();
}

function syncFloatingSceneMenuState() {
    if (DOM.floatingSceneMenuToggle) {
        DOM.floatingSceneMenuToggle.checked = Boolean(state.floatingSceneMenuEnabled);
    }
    DOM.toggleFloatingSceneMenuBtn?.classList.toggle('active', Boolean(state.floatingSceneMenuEnabled));

    if (!window.electronAPI?.updateFloatingSceneMenu) return;
    let recordingElapsedMs = 0;
    if (state.isRecording) {
        recordingElapsedMs = state.recordingAccumulatedTime || 0;
        if (!state.isRecordingPaused && state.recordingSegmentStartTime) {
            recordingElapsedMs += Math.max(0, Date.now() - state.recordingSegmentStartTime);
        }
    }
    window.electronAPI.updateFloatingSceneMenu({
        enabled: Boolean(state.floatingSceneMenuEnabled),
        scenes: state.scenes.map(s => ({ id: s.id, name: s.name })),
        activeSceneId: state.activeSceneId || '',
        isRecording: Boolean(state.isRecording),
        isRecordingPaused: Boolean(state.isRecordingPaused),
        recordingElapsedMs
    });
}

function setFloatingSceneMenuEnabled(enabled, silent = false) {
    state.floatingSceneMenuEnabled = Boolean(enabled);
    try {
        localStorage.setItem('edmacam_floating_scene_menu', String(state.floatingSceneMenuEnabled));
    } catch (_) { }
    syncFloatingSceneMenuState();
    if (!silent) {
        showToast(
            state.floatingSceneMenuEnabled
                ? '🎬 Menú flotante activado (aparecerá al minimizar o enviar a iconos ocultos)'
                : 'Menú flotante de escenas oculto',
            'fa-clapperboard'
        );
    }
}

let sceneSwitchSeq = 0;
async function switchToScene(sceneId, options = {}) {
    const scene = state.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    const prevScene = state.scenes.find(s => s.id === state.activeSceneId);
    const prevSceneBgMode = prevScene?.config?.bgMode || 'none';
    const switchSeq = ++sceneSwitchSeq;
    state.activeSceneId = scene.id;
    saveScenesToStorage();
    renderSceneControllerUI();
    await applySceneConfig(scene.config, { ...options, prevSceneBgMode });
    if (switchSeq !== sceneSwitchSeq) return;
    saveStudioPrefsToStorage();
    if (!options.silent) {
        showToast(`🎬 Escena activa: ${scene.name}`, 'fa-clapperboard');
    }
}

// ==================== VISUAL SCENE EDITOR MODAL (WITH MULTI-CAMERA) ====================
let sceneEditorTargetId = null;
let sceneEditorDraftConfig = null;
let sceneEdDirtyPipFields = new Set();

function getAvailableCamerasSignature(cams) {
    return (cams || []).map(c => `${c.deviceId}\0${c.label}`).join('\n');
}

function populateSceneEditorCameraControls(options = {}) {
    const cams = getAllAvailableCameras();
    const sig = getAvailableCamerasSignature(cams);
    const total = cams.length;
    const onlyIfChanged = Boolean(options.onlyIfChanged);
    const forceRebuild = Boolean(options.forceRebuild);

    if (onlyIfChanged && DOM.sceneEdPrimaryCamSelect && DOM.sceneEdPrimaryCamSelect.dataset.optionsSig === sig) {
        return;
    }

    if (DOM.sceneEdAvailableCamsBadge) {
        DOM.sceneEdAvailableCamsBadge.textContent = total === 1
            ? '1 cámara detectada'
            : `${total} cámaras disponibles`;
    }

    if (DOM.sceneEdPrimaryCamSelect) {
        const curVal = sceneEditorDraftConfig?.primaryCameraId ?? (DOM.sceneEdPrimaryCamSelect.value || '');
        if (forceRebuild || DOM.sceneEdPrimaryCamSelect.dataset.optionsSig !== sig) {
            DOM.sceneEdPrimaryCamSelect.innerHTML = '';
            const autoOpt = document.createElement('option');
            autoOpt.value = '';
            autoOpt.textContent = 'Usar cámara activa actual';
            DOM.sceneEdPrimaryCamSelect.appendChild(autoOpt);

            cams.forEach((cam) => {
                const opt = document.createElement('option');
                opt.value = cam.deviceId;
                opt.textContent = cam.label;
                DOM.sceneEdPrimaryCamSelect.appendChild(opt);
            });
            DOM.sceneEdPrimaryCamSelect.dataset.optionsSig = sig;
        }
        DOM.sceneEdPrimaryCamSelect.value = cams.some(c => c.deviceId === curVal) ? curVal : '';
    }

    renderSceneEditorExtraCams();
}

function getSelectedPrimaryCamIdForEditor() {
    const chosen = DOM.sceneEdPrimaryCamSelect?.value || '';
    if (chosen) return chosen;
    return getActivePrimaryCameraId();
}

function renderSceneEditorExtraCams() {
    if (!DOM.sceneEdExtraCamsList || !sceneEditorDraftConfig) return;
    const cams = getAllAvailableCameras();
    const primaryId = getSelectedPrimaryCamIdForEditor();
    const extraAvailable = cams.filter(c => c.deviceId !== primaryId);
    const list = Array.isArray(sceneEditorDraftConfig.extraCameras) ? sceneEditorDraftConfig.extraCameras : [];

    DOM.sceneEdExtraCamsList.innerHTML = '';

    if (cams.length < 2) {
        if (DOM.sceneEdAddExtraCamBtn) DOM.sceneEdAddExtraCamBtn.disabled = true;
        if (DOM.sceneEdExtraCamsHint) {
            DOM.sceneEdExtraCamsHint.textContent = 'Solo hay 1 cámara detectada por USB. Si tienes otra cámara Wi-Fi en el teléfono, pega su URL abajo para usar ambas a la vez.';
        }
    } else {
        const usedIds = new Set(list.map(item => item.deviceId));
        const remaining = extraAvailable.filter(c => !usedIds.has(c.deviceId));
        if (DOM.sceneEdAddExtraCamBtn) DOM.sceneEdAddExtraCamBtn.disabled = remaining.length === 0;
        if (DOM.sceneEdExtraCamsHint) {
            DOM.sceneEdExtraCamsHint.textContent = remaining.length > 0
                ? `Tienes ${cams.length} cámaras listas (${extraAvailable.length} disponible(s) para agregar aquí al mismo tiempo).`
                : 'Ya agregaste todas las cámaras adicionales disponibles para esta escena.';
        }
    }

    list.forEach((extra, idx) => {
        const row = document.createElement('div');
        row.className = 'scene-extra-cam-row';

        const top = document.createElement('div');
        top.className = 'scene-extra-cam-top';

        const camSelect = document.createElement('select');
        camSelect.className = 'pro-select';
        camSelect.style.flex = '1';
        const candidates = extraAvailable.length > 0 ? extraAvailable : cams;
        candidates.forEach((c) => {
            const opt = document.createElement('option');
            opt.value = c.deviceId;
            opt.textContent = c.label;
            camSelect.appendChild(opt);
        });
        if (candidates.some(c => c.deviceId === extra.deviceId)) {
            camSelect.value = extra.deviceId;
        } else if (candidates[0]) {
            extra.deviceId = candidates[0].deviceId;
            camSelect.value = extra.deviceId;
        }
        camSelect.addEventListener('change', () => {
            extra.deviceId = camSelect.value;
            renderSceneEditorExtraCams();
        });
        top.appendChild(camSelect);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'scene-item-action-btn delete';
        removeBtn.title = 'Quitar cámara adicional';
        removeBtn.innerHTML = '<i class="fas fa-xmark"></i>';
        removeBtn.addEventListener('click', () => {
            sceneEditorDraftConfig.extraCameras.splice(idx, 1);
            renderSceneEditorExtraCams();
        });
        top.appendChild(removeBtn);
        row.appendChild(top);

        const opts = document.createElement('div');
        opts.className = 'scene-extra-cam-opts';

        const shapeSel = document.createElement('select');
        shapeSel.className = 'pro-select';
        shapeSel.title = 'Forma de la miniatura';
        shapeSel.innerHTML = `
            <option value="rounded">Cápsula Redondeada (16:9)</option>
            <option value="vertical">Vertical 9:16</option>
            <option value="circle">Círculo Flotante</option>
            <option value="rectangle">Rectángulo 16:9</option>
            <option value="square">Cuadrado 1:1</option>
        `;
        const savedExtraStyle = getSavedCameraPipStyle(extra.deviceId);
        shapeSel.value = extra.shape || savedExtraStyle.pipShape || 'rounded';
        shapeSel.addEventListener('change', () => {
            extra.shape = shapeSel.value;
            saveCameraPipStyle(extra.deviceId, { pipShape: shapeSel.value });
        });
        opts.appendChild(shapeSel);

        const posSel = document.createElement('select');
        posSel.className = 'pro-select';
        posSel.title = 'Ubicación en pantalla';
        posSel.innerHTML = `
            <option value="bottom-left">Inferior Izquierda</option>
            <option value="bottom-right">Inferior Derecha</option>
            <option value="top-left">Superior Izquierda</option>
            <option value="top-right">Superior Derecha</option>
            <option value="center">Centro</option>
            <option value="custom">Posición Libre (Arrastrada)</option>
        `;
        posSel.value = extra.position || savedExtraStyle.pipPosition || 'bottom-left';
        posSel.addEventListener('change', () => {
            extra.position = posSel.value;
            if (extra.position !== 'custom') extra.customPos = null;
            else if (!extra.customPos) extra.customPos = { normX: 0.08, normY: 0.92 };
            saveCameraPipStyle(extra.deviceId, { pipPosition: extra.position, pipCustomPos: extra.customPos || null });
        });
        opts.appendChild(posSel);

        const borderSel = document.createElement('select');
        borderSel.className = 'pro-select';
        borderSel.title = 'Estilo de borde';
        borderSel.innerHTML = `
            <option value="solid">Borde Sólido</option>
            <option value="argb">Borde ARGB</option>
            <option value="cyber">Borde Cyber</option>
            <option value="pulse">Borde Pulso</option>
            <option value="none">Sin Borde</option>
        `;
        borderSel.value = extra.borderMode || savedExtraStyle.pipBorderMode || 'solid';
        opts.appendChild(borderSel);

        const colorWrap = document.createElement('div');
        colorWrap.style.cssText = 'display: flex; align-items: center; gap: 6px;';
        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.className = 'pro-color-input';
        colorInput.title = 'Color sólido o de pulso del borde';
        colorInput.style.cssText = 'width: 34px; height: 28px; padding: 1px;';
        colorInput.value = extra.borderColor || savedExtraStyle.pipBorderColor || '#06b6d4';
        const colorBadge = document.createElement('span');
        colorBadge.className = 'slider-val-badge';
        colorBadge.style.fontFamily = 'monospace';
        colorBadge.textContent = colorInput.value;
        colorWrap.appendChild(colorInput);
        colorWrap.appendChild(colorBadge);
        opts.appendChild(colorWrap);

        const sizeWrap = document.createElement('div');
        sizeWrap.style.cssText = 'display: flex; align-items: center; gap: 6px;';
        const sizeLbl = document.createElement('span');
        sizeLbl.style.cssText = 'font-size: 0.68rem; color: var(--text-muted); white-space: nowrap;';
        sizeLbl.textContent = 'Tam.';
        const sizeSlider = document.createElement('input');
        sizeSlider.type = 'range';
        sizeSlider.className = 'pro-slider';
        sizeSlider.min = '12';
        sizeSlider.max = '50';
        sizeSlider.value = String(extra.size || savedExtraStyle.pipSize || 22);
        sizeSlider.style.flex = '1';
        const sizeBadge = document.createElement('span');
        sizeBadge.className = 'slider-val-badge';
        sizeBadge.textContent = `${sizeSlider.value}%`;
        sizeSlider.addEventListener('input', () => {
            extra.size = parseInt(sizeSlider.value, 10) || 22;
            sizeBadge.textContent = `${extra.size}%`;
            saveCameraPipStyle(extra.deviceId, { pipSize: extra.size });
        });
        sizeWrap.appendChild(sizeLbl);
        sizeWrap.appendChild(sizeSlider);
        sizeWrap.appendChild(sizeBadge);
        opts.appendChild(sizeWrap);

        const widthWrap = document.createElement('div');
        widthWrap.style.cssText = 'display: flex; align-items: center; gap: 6px;';
        const widthLbl = document.createElement('span');
        widthLbl.style.cssText = 'font-size: 0.68rem; color: var(--text-muted); white-space: nowrap;';
        widthLbl.textContent = 'Borde';
        const widthSlider = document.createElement('input');
        widthSlider.type = 'range';
        widthSlider.className = 'pro-slider';
        widthSlider.min = '2';
        widthSlider.max = '10';
        widthSlider.value = String(extra.borderWidth || savedExtraStyle.pipBorderWidth || 4);
        widthSlider.style.flex = '1';
        const widthBadge = document.createElement('span');
        widthBadge.className = 'slider-val-badge';
        widthBadge.textContent = `${widthSlider.value}px`;
        const syncExtraBorderWidthOpacity = () => {
            const disabled = borderSel.value === 'none';
            widthWrap.style.opacity = disabled ? '0.45' : '1';
            widthWrap.style.pointerEvents = disabled ? 'none' : 'auto';
        };
        syncExtraBorderWidthOpacity();
        widthSlider.addEventListener('input', () => {
            extra.borderWidth = parseInt(widthSlider.value, 10) || 4;
            widthBadge.textContent = `${extra.borderWidth}px`;
            saveCameraPipStyle(extra.deviceId, { pipBorderWidth: extra.borderWidth });
        });
        widthWrap.appendChild(widthLbl);
        widthWrap.appendChild(widthSlider);
        widthWrap.appendChild(widthBadge);
        opts.appendChild(widthWrap);

        borderSel.addEventListener('change', () => {
            extra.borderMode = borderSel.value;
            syncExtraBorderWidthOpacity();
            saveCameraPipStyle(extra.deviceId, { pipBorderMode: extra.borderMode });
        });
        colorInput.addEventListener('input', () => {
            extra.borderColor = colorInput.value;
            colorBadge.textContent = colorInput.value;
            if (borderSel.value !== 'pulse') {
                extra.borderMode = 'solid';
                borderSel.value = 'solid';
                syncExtraBorderWidthOpacity();
            }
            saveCameraPipStyle(extra.deviceId, {
                pipBorderColor: extra.borderColor,
                pipBorderMode: extra.borderMode
            });
        });

        const voiceRow = document.createElement('div');
        voiceRow.style.cssText = 'grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;';
        const voiceLabel = document.createElement('label');
        voiceLabel.style.cssText = 'display: inline-flex; align-items: center; gap: 6px; font-size: 0.72rem; cursor: pointer; white-space: nowrap;';
        const voiceChk = document.createElement('input');
        voiceChk.type = 'checkbox';
        const initVoiceOn = typeof extra.voiceReactive === 'boolean'
            ? extra.voiceReactive
            : (typeof savedExtraStyle.pipVoiceReactive === 'boolean' ? savedExtraStyle.pipVoiceReactive : Boolean(state.pipVoiceReactive));
        voiceChk.checked = initVoiceOn;
        const voiceText = document.createElement('span');
        voiceText.textContent = 'Reacción al micrófono';
        voiceLabel.appendChild(voiceChk);
        voiceLabel.appendChild(voiceText);

        const voiceStyleSel = document.createElement('select');
        voiceStyleSel.className = 'pro-select';
        voiceStyleSel.style.cssText = `flex: 1; min-width: 140px; display: ${initVoiceOn ? 'block' : 'none'};`;
        voiceStyleSel.innerHTML = `
            <option value="border">Solo Borde Reactivo</option>
            <option value="wave-rays">Ondas Radiales</option>
            <option value="eq-blocks">Bloques Ecualizador</option>
            <option value="dot-rays">Rayos de Puntos</option>
            <option value="dash-bars">Barras LED</option>
            <option value="dot-ring">Anillo Punteado</option>
            <option value="pixel-matrix">Matriz Pixel</option>
        `;
        voiceStyleSel.value = extra.voiceStyle || savedExtraStyle.pipVoiceStyle || state.pipVoiceStyle || 'border';
        voiceChk.addEventListener('change', () => {
            extra.voiceReactive = Boolean(voiceChk.checked);
            voiceStyleSel.style.display = extra.voiceReactive ? 'block' : 'none';
            if (extra.voiceReactive && (!state.micStream || !state.audioAnalyser)) {
                setupMicrophone().catch(() => {});
            }
            saveCameraPipStyle(extra.deviceId, { pipVoiceReactive: extra.voiceReactive });
        });
        voiceStyleSel.addEventListener('change', () => {
            extra.voiceStyle = voiceStyleSel.value;
            saveCameraPipStyle(extra.deviceId, { pipVoiceStyle: extra.voiceStyle });
        });
        voiceRow.appendChild(voiceLabel);
        voiceRow.appendChild(voiceStyleSel);
        opts.appendChild(voiceRow);

        row.appendChild(opts);
        DOM.sceneEdExtraCamsList.appendChild(row);
    });
}

function closeSceneEditorModal() {
    DOM.sceneEditorModal?.classList.remove('active');
    sceneEditorTargetId = null;
    sceneEditorDraftConfig = null;
    sceneEdDirtyPipFields = new Set();
}

async function openSceneEditorModal(sceneId = null, suggestedName = '') {
    await populateDevices();

    const existing = sceneId ? state.scenes.find(s => s.id === sceneId) : null;
    sceneEditorTargetId = existing ? existing.id : null;
    sceneEditorDraftConfig = existing
        ? {
            ...createBaseSceneDefaults(),
            ...(existing.config || {}),
            multiCamEnabled: typeof existing.config?.multiCamEnabled === 'boolean'
                ? existing.config.multiCamEnabled
                : Boolean(Array.isArray(existing.config?.extraCameras) && existing.config.extraCameras.length > 0),
            extraCameras: Array.isArray(existing.config?.extraCameras)
                ? existing.config.extraCameras.map(c => ({ ...c }))
                : []
        }
        : captureCurrentSceneConfig();

    const defaultName = existing
        ? existing.name
        : ((suggestedName || DOM.newSceneNameInput?.value || '').trim() || `Escena ${state.scenes.length + 1}`);

    if (DOM.sceneEdModalTitle) {
        DOM.sceneEdModalTitle.textContent = existing ? `Editar Escena: ${existing.name}` : 'Crear Nueva Escena';
    }
    if (DOM.sceneEdSaveLabel) {
        DOM.sceneEdSaveLabel.textContent = existing ? 'Guardar y Aplicar' : 'Crear y Activar Escena';
    }
    if (DOM.sceneEdNameInput) DOM.sceneEdNameInput.value = defaultName.slice(0, 28);
    if (DOM.sceneEdRatioSelect) DOM.sceneEdRatioSelect.value = sceneEditorDraftConfig.currentRatio || '16:9';
    if (DOM.sceneEdBgModeSelect) DOM.sceneEdBgModeSelect.value = sceneEditorDraftConfig.bgMode || 'none';
    if (DOM.sceneEdScreenToggle) DOM.sceneEdScreenToggle.checked = Boolean(sceneEditorDraftConfig.isScreenSharing);
    if (DOM.sceneEdPipToggle) DOM.sceneEdPipToggle.checked = Boolean(sceneEditorDraftConfig.cameraPipActive);
    if (DOM.sceneEdPipOptions) DOM.sceneEdPipOptions.style.display = sceneEditorDraftConfig.cameraPipActive ? 'grid' : 'none';
    const editorCamId = sceneEditorDraftConfig.primaryCameraId || getActivePrimaryCameraId() || state.preferredPrimaryCameraId || '';
    const savedEdStyle = getSavedCameraPipStyle(editorCamId);
    sceneEdDirtyPipFields = new Set();
    const initEdShape = savedEdStyle.pipShape || sceneEditorDraftConfig.pipShape || 'rounded';
    const initEdPos = savedEdStyle.pipPosition || sceneEditorDraftConfig.pipPosition || 'bottom-right';
    const initEdSize = savedEdStyle.pipSize ?? sceneEditorDraftConfig.pipSize ?? 28;
    const initEdBorderMode = savedEdStyle.pipBorderMode || sceneEditorDraftConfig.pipBorderMode || 'solid';
    const initEdBorderColor = savedEdStyle.pipBorderColor || sceneEditorDraftConfig.pipBorderColor || '#6366f1';
    const initEdBorderWidth = savedEdStyle.pipBorderWidth ?? sceneEditorDraftConfig.pipBorderWidth ?? 4;
    const initEdVoiceOn = typeof savedEdStyle.pipVoiceReactive === 'boolean'
        ? savedEdStyle.pipVoiceReactive
        : Boolean(sceneEditorDraftConfig.pipVoiceReactive);
    const initEdVoiceStyle = savedEdStyle.pipVoiceStyle || sceneEditorDraftConfig.pipVoiceStyle || 'border';
    if (DOM.sceneEdPipShapeSelect) DOM.sceneEdPipShapeSelect.value = initEdShape;
    if (DOM.sceneEdPipPosSelect) DOM.sceneEdPipPosSelect.value = initEdPos;
    if (DOM.sceneEdPipSizeSlider) DOM.sceneEdPipSizeSlider.value = String(initEdSize);
    if (DOM.sceneEdPipSizeBadge) DOM.sceneEdPipSizeBadge.textContent = `${initEdSize}%`;
    if (DOM.sceneEdPipBorderSelect) DOM.sceneEdPipBorderSelect.value = initEdBorderMode;
    if (DOM.sceneEdPipBorderColor) DOM.sceneEdPipBorderColor.value = initEdBorderColor;
    if (DOM.sceneEdPipBorderColorHex) DOM.sceneEdPipBorderColorHex.textContent = initEdBorderColor;
    if (DOM.sceneEdPipBorderWidthSlider) DOM.sceneEdPipBorderWidthSlider.value = String(initEdBorderWidth);
    if (DOM.sceneEdPipBorderWidthBadge) DOM.sceneEdPipBorderWidthBadge.textContent = `${initEdBorderWidth}px`;
    if (DOM.sceneEdPipBorderWidthGroup) {
        DOM.sceneEdPipBorderWidthGroup.style.opacity = initEdBorderMode === 'none' ? '0.45' : '1';
        DOM.sceneEdPipBorderWidthGroup.style.pointerEvents = initEdBorderMode === 'none' ? 'none' : 'auto';
    }
    if (DOM.sceneEdPipVoiceToggle) DOM.sceneEdPipVoiceToggle.checked = initEdVoiceOn;
    if (DOM.sceneEdPipVoiceStyleSelect) DOM.sceneEdPipVoiceStyleSelect.value = initEdVoiceStyle;
    if (DOM.sceneEdPipVoiceStyleGroup) DOM.sceneEdPipVoiceStyleGroup.style.display = initEdVoiceOn ? 'flex' : 'none';
    const multiCamOn = Boolean(sceneEditorDraftConfig.multiCamEnabled);
    if (DOM.sceneEdMultiCamToggle) DOM.sceneEdMultiCamToggle.checked = multiCamOn;
    if (DOM.sceneEdMultiCamOptions) DOM.sceneEdMultiCamOptions.style.display = multiCamOn ? 'flex' : 'none';

    populateSceneEditorCameraControls({ forceRebuild: true });
    DOM.sceneEditorModal?.classList.add('active');
    requestAnimationFrame(() => DOM.sceneEdNameInput?.focus());
}

async function saveSceneFromEditor() {
    if (!sceneEditorDraftConfig) return;
    const finalName = (DOM.sceneEdNameInput?.value || '').trim().slice(0, 28)
        || `Escena ${state.scenes.length + 1}`;
    const nextPipPosition = DOM.sceneEdPipPosSelect?.value || 'bottom-right';
    const nextPipCustomPos = nextPipPosition === 'custom'
        ? (sceneEditorDraftConfig.pipCustomPos ? { ...sceneEditorDraftConfig.pipCustomPos } : { normX: 0.92, normY: 0.92 })
        : null;

    const nextScreenSharing = Boolean(DOM.sceneEdScreenToggle?.checked);
    const nextConfig = {
        ...sceneEditorDraftConfig,
        currentRatio: DOM.sceneEdRatioSelect?.value || '16:9',
        bgMode: DOM.sceneEdBgModeSelect?.value || 'none',
        isScreenSharing: nextScreenSharing,
        pipRecMode: nextScreenSharing ? (state.pipRecMode === 'separate' ? 'separate' : 'full') : 'camera',
        primaryCameraId: DOM.sceneEdPrimaryCamSelect?.value || '',
        cameraPipActive: Boolean(DOM.sceneEdPipToggle?.checked),
        pipShape: DOM.sceneEdPipShapeSelect?.value || 'rounded',
        pipPosition: nextPipPosition,
        pipCustomPos: nextPipCustomPos,
        pipSize: parseInt(DOM.sceneEdPipSizeSlider?.value || '28', 10) || 28,
        pipBorderMode: DOM.sceneEdPipBorderSelect?.value || 'solid',
        pipBorderColor: DOM.sceneEdPipBorderColor?.value || sceneEditorDraftConfig.pipBorderColor || '#6366f1',
        pipBorderWidth: parseInt(DOM.sceneEdPipBorderWidthSlider?.value || '4', 10) || 4,
        pipRainbowBorder: (DOM.sceneEdPipBorderSelect?.value || 'solid') === 'argb',
        pipVoiceReactive: Boolean(DOM.sceneEdPipVoiceToggle?.checked),
        pipVoiceStyle: DOM.sceneEdPipVoiceStyleSelect?.value || 'border',
        multiCamEnabled: Boolean(DOM.sceneEdMultiCamToggle?.checked),
        extraCameras: Array.isArray(sceneEditorDraftConfig.extraCameras)
            ? sceneEditorDraftConfig.extraCameras.map(c => ({ ...c }))
            : []
    };

    let targetSceneId = sceneEditorTargetId;
    if (targetSceneId) {
        const existing = state.scenes.find(s => s.id === targetSceneId);
        if (existing) {
            existing.name = finalName;
            existing.config = nextConfig;
        }
    } else {
        const created = {
            id: `scene_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: finalName,
            config: nextConfig
        };
        state.scenes.push(created);
        targetSceneId = created.id;
        if (DOM.newSceneNameInput) DOM.newSceneNameInput.value = '';
    }

    const forceScenePipStyles = new Set(sceneEdDirtyPipFields);
    const styleTargetCamId = nextConfig.primaryCameraId || getActivePrimaryCameraId() || state.preferredPrimaryCameraId || '';
    if (forceScenePipStyles.size > 0 && styleTargetCamId) {
        const patch = {};
        forceScenePipStyles.forEach((field) => {
            if (field in nextConfig) patch[field] = nextConfig[field];
        });
        saveCameraPipStyle(styleTargetCamId, patch);
    }
    if (Array.isArray(nextConfig.extraCameras)) {
        nextConfig.extraCameras.forEach((ec) => {
            if (ec && ec.deviceId) {
                saveCameraPipStyle(ec.deviceId, {
                    pipShape: ec.shape,
                    pipSize: ec.size,
                    pipPosition: ec.position,
                    pipCustomPos: ec.customPos || null,
                    pipBorderMode: ec.borderMode,
                    pipBorderColor: ec.borderColor,
                    pipBorderWidth: ec.borderWidth,
                    pipVoiceReactive: ec.voiceReactive,
                    pipVoiceStyle: ec.voiceStyle
                });
            }
        });
    }

    closeSceneEditorModal();
    saveScenesToStorage();
    renderSceneControllerUI();

    if (targetSceneId) {
        await switchToScene(targetSceneId, { silent: true, skipCarryover: true, forceScenePipStyles });
    }
    showToast(`✅ Escena "${finalName}" guardada y aplicada`, 'fa-clapperboard');
}

function saveNewScene(customName) {
    openSceneEditorModal(null, customName || '');
}

function updateSceneFromCurrent(sceneId) {
    const targetId = sceneId || state.activeSceneId;
    const scene = state.scenes.find(s => s.id === targetId);
    if (!scene) return;
    scene.config = captureCurrentSceneConfig();
    state.activeSceneId = scene.id;
    saveScenesToStorage();
    saveStudioPrefsToStorage();
    renderSceneControllerUI();
    showToast(`💾 Escena "${scene.name}" actualizada`, 'fa-floppy-disk');
}

function deleteScene(sceneId) {
    if (state.scenes.length <= 1) {
        showToast('Debe quedar al menos una escena activa', 'fa-circle-info');
        return;
    }
    const idx = state.scenes.findIndex(s => s.id === sceneId);
    if (idx === -1) return;
    const removed = state.scenes[idx];
    state.scenes.splice(idx, 1);
    if (state.activeSceneId === sceneId) {
        const nextScene = state.scenes[Math.max(0, idx - 1)] || state.scenes[0];
        state.activeSceneId = nextScene.id;
    }
    saveScenesToStorage();
    renderSceneControllerUI();
    showToast(`🗑️ Escena "${removed.name}" eliminada`, 'fa-trash');
}

function resetDefaultScenes() {
    if (!confirm('¿Restaurar las escenas base predeterminadas?')) return;
    state.scenes = getDefaultScenes();
    state.activeSceneId = state.scenes[0].id;
    state.editingSceneId = null;
    saveScenesToStorage();
    renderSceneControllerUI();
    showToast('Escenas base restauradas', 'fa-rotate-left');
}

async function initSceneController() {
    loadScenesFromStorage();
    const savedPrefs = loadStudioPrefsFromStorage();
    if (savedPrefs && savedPrefs.activeSceneId && state.scenes.some(s => s.id === savedPrefs.activeSceneId)) {
        state.activeSceneId = savedPrefs.activeSceneId;
    }
    const activeScene = state.scenes.find(s => s.id === state.activeSceneId) || state.scenes[0];
    const startupConfig = savedPrefs || activeScene?.config;
    if (startupConfig) {
        await applySceneConfig(startupConfig, {
            allowScreenShareStart: false,
            skipCameraStart: true,
            skipCarryover: true,
            silent: true
        });
    }
    renderSceneControllerUI();
}

function applyScenePreset(sceneName) {
    const presetMap = {
        streamer: 'scene_streamer',
        meeting: 'scene_cam_full',
        tiktok: 'scene_reels',
        podcast: 'scene_podcast'
    };
    const mappedId = presetMap[sceneName];
    if (mappedId && state.scenes.some(s => s.id === mappedId)) {
        switchToScene(mappedId);
        return;
    }
    updateDisplayMode();
}

// ==================== EDMACAM PRO OUTPUT DEVICE STREAMING ====================
async function refreshOutputDriverStatus() {
    if (!window.electronAPI?.getOutputDriverName) return null;
    try {
        const info = await window.electronAPI.getOutputDriverName();
        state.universalDriverReady = Boolean(info?.universalReady);
        state.directShowDriverReady = Boolean(info?.directShowInstalled);
        state.anyDriverReady = Boolean(
            info?.anyDriverReady || info?.directShowInstalled || info?.mfInstalled || info?.universalReady
        );
        updateOutputStreamUI(state.isOutputStreamRunning);
        return info;
    } catch (_) {
        return null;
    }
}

async function installOutputDriver() {
    if (!window.electronAPI || !window.electronAPI.installOutputDriver) {
        showToast('Disponible en la aplicación de escritorio instalable', 'fa-shield-halved');
        return;
    }
    showToast('Registrando cámara universal "edmacam PRO" (Filmora, CapCut, Zoom, OBS, Chrome)... Confirma Administrador', 'fa-shield-halved');
    try {
        const res = await window.electronAPI.installOutputDriver();
        if (res.success) {
            await refreshOutputDriverStatus();
            showToast('✅ Cámara universal "edmacam PRO" registrada para cualquier programa.', 'fa-circle-check');
            startOutputStreamBridge();
        } else {
            showToast('Registro cancelado o error: ' + (res.error || 'UAC'), 'fa-triangle-exclamation');
        }
    } catch (_) {
        showToast('Error al registrar el dispositivo de salida', 'fa-triangle-exclamation');
    }
}

let outputReconnectTimeout = null;

async function startOutputStreamBridge() {
    if (state.outputStreamEnabled === false) {
        updateOutputStreamUI(state.isOutputStreamRunning);
        return;
    }

    if (window.electronAPI && window.electronAPI.startOutputStreamBridge) {
        try {
            const res = await window.electronAPI.startOutputStreamBridge();
            if (res && res.success === false) {
                state.streamBridgeError = res.error || 'No se pudo iniciar el puente de salida';
                updateOutputStreamUI(false);
            } else {
                state.streamBridgeError = '';
            }
        } catch (err) {
            state.streamBridgeError = err?.message || 'Error iniciando puente';
            updateOutputStreamUI(false);
        }
    }

    if (state.outputStreamEnabled === false) {
        updateOutputStreamUI(state.isOutputStreamRunning);
        return;
    }

    if (state.outputWs && (state.outputWs.readyState === WebSocket.OPEN || state.outputWs.readyState === WebSocket.CONNECTING)) {
        return;
    }

    async function attemptConnect() {
        if (state.outputStreamEnabled === false) {
            updateOutputStreamUI(false);
            return;
        }
        if (state.outputWs && state.outputWs.readyState === WebSocket.OPEN) return;

        try {
            let wsUrl = 'ws://127.0.0.1:9876';
            if (window.electronAPI?.getBridgeAuthToken) {
                try {
                    const tok = await window.electronAPI.getBridgeAuthToken();
                    if (tok) wsUrl = `ws://127.0.0.1:9876/?token=${encodeURIComponent(tok)}`;
                } catch (_) { }
            }
            const ws = new WebSocket(wsUrl);
            ws.binaryType = 'blob';

            ws.onopen = () => {
                state.outputWs = ws;
                state.isOutputStreamRunning = true;
                state.streamBridgeError = '';
                updateOutputStreamUI(true);
                refreshOutputDriverStatus();
                updateDisplayMode();
            };

            ws.onerror = () => {
                state.isOutputStreamRunning = false;
                updateOutputStreamUI(false);
                updateDisplayMode();
            };

            ws.onclose = () => {
                state.isOutputStreamRunning = false;
                state.outputWs = null;
                updateOutputStreamUI(false);
                updateDisplayMode();
                if (state.outputStreamEnabled !== false && !outputReconnectTimeout) {
                    outputReconnectTimeout = setTimeout(() => {
                        outputReconnectTimeout = null;
                        attemptConnect();
                    }, 2500);
                }
            };
        } catch (_) {
            state.isOutputStreamRunning = false;
            updateOutputStreamUI(false);
            if (state.outputStreamEnabled !== false && !outputReconnectTimeout) {
                outputReconnectTimeout = setTimeout(() => {
                    outputReconnectTimeout = null;
                    attemptConnect();
                }, 2500);
            }
        }
    }

    attemptConnect();
}

function updateOutputStreamUI(isRunning) {
    const enabled = state.outputStreamEnabled !== false;
    const needsDriverInstall = Boolean(enabled && state.anyDriverReady === false);
    const hasBridgeError = Boolean(enabled && !isRunning && state.streamBridgeError);

    if (DOM.streamOutTopBadge) {
        if (!enabled) {
            DOM.streamOutTopBadge.style.background = 'rgba(148, 163, 184, 0.14)';
            DOM.streamOutTopBadge.style.borderColor = 'rgba(148, 163, 184, 0.38)';
            DOM.streamOutTopBadge.style.color = '#94a3b8';
            DOM.streamOutTopBadge.title = 'Salida "edmacam PRO" pausada (clic para activar transmisión a apps externas)';
        } else if (needsDriverInstall) {
            DOM.streamOutTopBadge.style.background = 'rgba(234, 179, 8, 0.16)';
            DOM.streamOutTopBadge.style.borderColor = 'rgba(234, 179, 8, 0.5)';
            DOM.streamOutTopBadge.style.color = '#facc15';
            DOM.streamOutTopBadge.title = 'Falta registrar la cámara virtual "edmacam PRO" en Windows. Haz clic aquí para activarla con 1 clic.';
        } else if (hasBridgeError) {
            DOM.streamOutTopBadge.style.background = 'rgba(239, 68, 68, 0.16)';
            DOM.streamOutTopBadge.style.borderColor = 'rgba(239, 68, 68, 0.45)';
            DOM.streamOutTopBadge.style.color = '#f87171';
            DOM.streamOutTopBadge.title = `No se pudo iniciar el puente de cámara virtual: ${state.streamBridgeError} (clic para pausar o reintentar)`;
        } else {
            DOM.streamOutTopBadge.style.background = isRunning ? 'rgba(34, 197, 94, 0.15)' : 'rgba(234, 179, 8, 0.15)';
            DOM.streamOutTopBadge.style.borderColor = isRunning ? 'rgba(34, 197, 94, 0.4)' : 'rgba(234, 179, 8, 0.4)';
            DOM.streamOutTopBadge.style.color = isRunning ? '#22c55e' : '#eab308';
            DOM.streamOutTopBadge.title = isRunning
                ? 'Transmitiendo a apps externas como cámara "edmacam PRO" (OBS, CapCut, Zoom, Filmora, etc.) - Clic para pausar'
                : 'Iniciando cámara virtual "edmacam PRO"... Clic para pausar si no deseas transmitir';
        }
    }

    if (DOM.streamOutTopDot) {
        if (!enabled) {
            DOM.streamOutTopDot.className = 'fas fa-circle-pause';
            DOM.streamOutTopDot.style.color = '#94a3b8';
        } else if (needsDriverInstall) {
            DOM.streamOutTopDot.className = 'fas fa-circle-exclamation';
            DOM.streamOutTopDot.style.color = '#facc15';
        } else if (hasBridgeError) {
            DOM.streamOutTopDot.className = 'fas fa-triangle-exclamation';
            DOM.streamOutTopDot.style.color = '#f87171';
        } else {
            DOM.streamOutTopDot.className = isRunning ? 'fas fa-circle-check' : 'fas fa-circle-notch fa-spin';
            DOM.streamOutTopDot.style.color = isRunning ? '#22c55e' : '#eab308';
        }
    }

    if (DOM.streamOutTopText) {
        DOM.streamOutTopText.textContent = !enabled
            ? 'Salida Pausada'
            : (needsDriverInstall ? 'Activar Cámara' : (hasBridgeError ? 'Reintentar Salida' : (isRunning ? 'Transmitiendo' : 'Iniciando...')));
    }
}

// ==================== EVENT LISTENERS SETUP ====================
function setupEventListeners() {
    // Navigation Tabs
    function activateDockTab(targetTab) {
        DOM.dockTabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === targetTab));
        DOM.panelSections.forEach(p => p.classList.toggle('active', p.id === `tab-${targetTab}`));
        if (targetTab === 'camera') {
            syncHardwareSensorUI();
        }
    }

    DOM.dockTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            activateDockTab(btn.dataset.tab);
        });
    });

    // Scene Controller Events
    DOM.saveNewSceneBtn?.addEventListener('click', () => saveNewScene());
    DOM.newSceneNameInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            saveNewScene();
        }
    });
    DOM.resetScenesBtn?.addEventListener('click', resetDefaultScenes);
    DOM.quickSaveSceneBtn?.addEventListener('click', () => saveNewScene());
    DOM.quickUpdateSceneBtn?.addEventListener('click', () => updateSceneFromCurrent());
    DOM.manageScenesBtn?.addEventListener('click', () => {
        activateDockTab('backgrounds');
        DOM.newSceneNameInput?.focus();
    });
    DOM.toggleFloatingSceneMenuBtn?.addEventListener('click', () => {
        setFloatingSceneMenuEnabled(!state.floatingSceneMenuEnabled);
    });
    DOM.floatingSceneMenuToggle?.addEventListener('change', (e) => {
        setFloatingSceneMenuEnabled(e.target.checked);
    });

    // Scene Editor Modal Listeners
    DOM.closeSceneEdBtn?.addEventListener('click', closeSceneEditorModal);
    DOM.sceneEdCancelBtn?.addEventListener('click', closeSceneEditorModal);
    DOM.sceneEditorModal?.addEventListener('click', (e) => {
        if (e.target === DOM.sceneEditorModal) closeSceneEditorModal();
    });
    DOM.sceneEdPipToggle?.addEventListener('change', (e) => {
        if (DOM.sceneEdPipOptions) {
            DOM.sceneEdPipOptions.style.display = e.target.checked ? 'grid' : 'none';
        }
    });
    DOM.sceneEdScreenToggle?.addEventListener('change', (e) => {
        // When turning on desktop screen inside editor, enable PiP automatically if it was off
        if (e.target.checked && DOM.sceneEdPipToggle && !DOM.sceneEdPipToggle.checked) {
            DOM.sceneEdPipToggle.checked = true;
            if (DOM.sceneEdPipOptions) DOM.sceneEdPipOptions.style.display = 'grid';
        }
    });
    DOM.sceneEdPipShapeSelect?.addEventListener('change', () => {
        sceneEdDirtyPipFields.add('pipShape');
    });
    DOM.sceneEdPipPosSelect?.addEventListener('change', () => {
        sceneEdDirtyPipFields.add('pipPosition');
        sceneEdDirtyPipFields.add('pipCustomPos');
    });
    DOM.sceneEdPipSizeSlider?.addEventListener('input', (e) => {
        sceneEdDirtyPipFields.add('pipSize');
        if (DOM.sceneEdPipSizeBadge) DOM.sceneEdPipSizeBadge.textContent = `${e.target.value}%`;
    });
    DOM.sceneEdPipBorderSelect?.addEventListener('change', (e) => {
        sceneEdDirtyPipFields.add('pipBorderMode');
        const disabled = e.target.value === 'none';
        if (DOM.sceneEdPipBorderWidthGroup) {
            DOM.sceneEdPipBorderWidthGroup.style.opacity = disabled ? '0.45' : '1';
            DOM.sceneEdPipBorderWidthGroup.style.pointerEvents = disabled ? 'none' : 'auto';
        }
    });
    DOM.sceneEdPipBorderColor?.addEventListener('input', (e) => {
        sceneEdDirtyPipFields.add('pipBorderColor');
        if (DOM.sceneEdPipBorderColorHex) DOM.sceneEdPipBorderColorHex.textContent = e.target.value;
        if (DOM.sceneEdPipBorderSelect && DOM.sceneEdPipBorderSelect.value !== 'pulse') {
            DOM.sceneEdPipBorderSelect.value = 'solid';
            sceneEdDirtyPipFields.add('pipBorderMode');
            if (DOM.sceneEdPipBorderWidthGroup) {
                DOM.sceneEdPipBorderWidthGroup.style.opacity = '1';
                DOM.sceneEdPipBorderWidthGroup.style.pointerEvents = 'auto';
            }
        }
    });
    DOM.sceneEdPipBorderWidthSlider?.addEventListener('input', (e) => {
        sceneEdDirtyPipFields.add('pipBorderWidth');
        if (DOM.sceneEdPipBorderWidthBadge) DOM.sceneEdPipBorderWidthBadge.textContent = `${e.target.value}px`;
    });
    DOM.sceneEdPipVoiceToggle?.addEventListener('change', (e) => {
        sceneEdDirtyPipFields.add('pipVoiceReactive');
        if (DOM.sceneEdPipVoiceStyleGroup) {
            DOM.sceneEdPipVoiceStyleGroup.style.display = e.target.checked ? 'flex' : 'none';
        }
    });
    DOM.sceneEdPipVoiceStyleSelect?.addEventListener('change', () => {
        sceneEdDirtyPipFields.add('pipVoiceStyle');
    });
    DOM.sceneEdMultiCamToggle?.addEventListener('change', (e) => {
        if (!sceneEditorDraftConfig) return;
        const enabled = Boolean(e.target.checked);
        sceneEditorDraftConfig.multiCamEnabled = enabled;
        if (DOM.sceneEdMultiCamOptions) DOM.sceneEdMultiCamOptions.style.display = enabled ? 'flex' : 'none';
    });
    DOM.sceneEdPrimaryCamSelect?.addEventListener('change', () => {
        if (sceneEditorDraftConfig) {
            sceneEditorDraftConfig.primaryCameraId = DOM.sceneEdPrimaryCamSelect.value || '';
        }
        renderSceneEditorExtraCams();
    });
    DOM.sceneEdRefreshCamsBtn?.addEventListener('click', async () => {
        await populateDevices();
        populateSceneEditorCameraControls();
        showToast(`📷 ${getAllAvailableCameras().length} cámara(s) disponible(s)`, 'fa-video');
    });
    DOM.sceneEdAddExtraCamBtn?.addEventListener('click', () => {
        if (!sceneEditorDraftConfig) return;
        const primaryId = getSelectedPrimaryCamIdForEditor();
        const usedIds = new Set((sceneEditorDraftConfig.extraCameras || []).map(c => c.deviceId));
        const nextCam = getAllAvailableCameras().find(c => c.deviceId !== primaryId && !usedIds.has(c.deviceId));
        if (!nextCam) return;
        const defaultPositions = ['bottom-left', 'top-left', 'top-right', 'center'];
        const nextPos = defaultPositions[(sceneEditorDraftConfig.extraCameras || []).length % defaultPositions.length];
        if (!Array.isArray(sceneEditorDraftConfig.extraCameras)) sceneEditorDraftConfig.extraCameras = [];
        sceneEditorDraftConfig.multiCamEnabled = true;
        if (DOM.sceneEdMultiCamToggle) DOM.sceneEdMultiCamToggle.checked = true;
        if (DOM.sceneEdMultiCamOptions) DOM.sceneEdMultiCamOptions.style.display = 'flex';
        const savedExtraStyle = getSavedCameraPipStyle(nextCam.deviceId);
        sceneEditorDraftConfig.extraCameras.push({
            deviceId: nextCam.deviceId,
            shape: savedExtraStyle.pipShape || DOM.sceneEdPipShapeSelect?.value || state.pipShape || 'rounded',
            position: savedExtraStyle.pipPosition || nextPos,
            customPos: savedExtraStyle.pipCustomPos ? { ...savedExtraStyle.pipCustomPos } : null,
            size: savedExtraStyle.pipSize ?? 22,
            borderMode: savedExtraStyle.pipBorderMode || DOM.sceneEdPipBorderSelect?.value || 'argb',
            borderColor: savedExtraStyle.pipBorderColor || DOM.sceneEdPipBorderColor?.value || '#06b6d4',
            borderWidth: savedExtraStyle.pipBorderWidth ?? (parseInt(DOM.sceneEdPipBorderWidthSlider?.value || '4', 10) || 4),
            voiceReactive: typeof savedExtraStyle.pipVoiceReactive === 'boolean'
                ? savedExtraStyle.pipVoiceReactive
                : Boolean(DOM.sceneEdPipVoiceToggle?.checked),
            voiceStyle: savedExtraStyle.pipVoiceStyle || DOM.sceneEdPipVoiceStyleSelect?.value || 'border'
        });
        renderSceneEditorExtraCams();
    });
    DOM.sceneEdAddIpCamBtn?.addEventListener('click', () => {
        if (!sceneEditorDraftConfig) return;
        const rawUrl = DOM.sceneEdCustomIpInput?.value?.trim();
        if (!rawUrl) {
            showToast('Escribe la URL de la cámara Wi-Fi (ej: http://192.168.1.50:8080/video)', 'fa-wifi');
            return;
        }
        const entry = registerDiscoveredIpCamera(rawUrl);
        if (!entry) return;
        if (DOM.sceneEdCustomIpInput) DOM.sceneEdCustomIpInput.value = '';
        if (!Array.isArray(sceneEditorDraftConfig.extraCameras)) sceneEditorDraftConfig.extraCameras = [];
        sceneEditorDraftConfig.multiCamEnabled = true;
        if (DOM.sceneEdMultiCamToggle) DOM.sceneEdMultiCamToggle.checked = true;
        if (DOM.sceneEdMultiCamOptions) DOM.sceneEdMultiCamOptions.style.display = 'flex';
        if (entry.deviceId !== getSelectedPrimaryCamIdForEditor() && !sceneEditorDraftConfig.extraCameras.some(c => c.deviceId === entry.deviceId)) {
            const defaultPositions = ['bottom-left', 'top-left', 'top-right', 'center'];
            const savedExtraStyle = getSavedCameraPipStyle(entry.deviceId);
            sceneEditorDraftConfig.extraCameras.push({
                deviceId: entry.deviceId,
                shape: savedExtraStyle.pipShape || DOM.sceneEdPipShapeSelect?.value || state.pipShape || 'rounded',
                position: savedExtraStyle.pipPosition || defaultPositions[sceneEditorDraftConfig.extraCameras.length % defaultPositions.length],
                customPos: savedExtraStyle.pipCustomPos ? { ...savedExtraStyle.pipCustomPos } : null,
                size: savedExtraStyle.pipSize ?? 24,
                borderMode: savedExtraStyle.pipBorderMode || DOM.sceneEdPipBorderSelect?.value || 'argb',
                borderColor: savedExtraStyle.pipBorderColor || DOM.sceneEdPipBorderColor?.value || '#06b6d4',
                borderWidth: savedExtraStyle.pipBorderWidth ?? (parseInt(DOM.sceneEdPipBorderWidthSlider?.value || '4', 10) || 4),
                voiceReactive: typeof savedExtraStyle.pipVoiceReactive === 'boolean'
                    ? savedExtraStyle.pipVoiceReactive
                    : Boolean(DOM.sceneEdPipVoiceToggle?.checked),
                voiceStyle: savedExtraStyle.pipVoiceStyle || DOM.sceneEdPipVoiceStyleSelect?.value || 'border'
            });
        }
        populateSceneEditorCameraControls();
        showToast(`📱 Cámara Wi-Fi agregada a la escena: ${entry.url}`, 'fa-wifi');
    });
    DOM.sceneEdCustomIpInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            DOM.sceneEdAddIpCamBtn?.click();
        }
    });
    DOM.sceneEdSaveBtn?.addEventListener('click', saveSceneFromEditor);
    DOM.sceneEdNameInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            saveSceneFromEditor();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            closeSceneEditorModal();
        }
    });

    const updateCustomBgControlsVisibility = () => {
        if (DOM.customBgSizeControls) {
            const show = (state.bgMode === 'custom') || (state.bgMode === 'chroma' && state.chromaBgType === 'custom');
            DOM.customBgSizeControls.style.display = show ? 'flex' : 'none';
        }
        syncCustomBgVideoPlayback();
    };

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
        syncGlowControlsAvailability();
        updateCustomBgControlsVisibility();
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
    const setChromaPickingMode = (active) => {
        state.isPickingChroma = Boolean(active);
        DOM.canvasContainer?.classList.toggle('chroma-picking', state.isPickingChroma);
        DOM.chromaEyedropperBtn?.classList.toggle('btn-active-primary', state.isPickingChroma);
    };

    DOM.chromaKeyColor?.addEventListener('input', (e) => {
        state.chromaKeyColor = e.target.value;
        state.visualStateRev++;
    });

    DOM.chromaEyedropperBtn?.addEventListener('click', () => {
        if (!state.isCameraRunning) {
            showToast('Inicia la cámara primero para capturar el color de tu fondo', 'fa-video');
            return;
        }
        const next = !state.isPickingChroma;
        setChromaPickingMode(next);
        if (next) {
            showToast('Haz clic sobre tu fondo en el video para capturar el color', 'fa-eye-dropper');
        }
    });

    DOM.canvasContainer?.addEventListener('click', (e) => {
        if (!state.isPickingChroma) return;
        const activeSrc = getActiveVideoSource();
        if (!activeSrc) {
            setChromaPickingMode(false);
            return;
        }
        e.preventDefault();
        e.stopPropagation();

        const rect = DOM.canvasContainer.getBoundingClientRect();
        const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));

        const sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 64;
        sampleCanvas.height = 64;
        const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
        drawBypassFrameToCanvas(sCtx, 64, 64, activeSrc, 'none');

        const cx = Math.max(1, Math.min(62, Math.round(normX * 63)));
        const cy = Math.max(1, Math.min(62, Math.round(normY * 63)));
        const patch = sCtx.getImageData(cx - 1, cy - 1, 3, 3).data;
        let sumR = 0, sumG = 0, sumB = 0;
        const count = patch.length / 4;
        for (let i = 0; i < patch.length; i += 4) {
            sumR += patch[i];
            sumG += patch[i + 1];
            sumB += patch[i + 2];
        }
        const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
        const hex = `#${toHex(sumR / count)}${toHex(sumG / count)}${toHex(sumB / count)}`;

        state.chromaKeyColor = hex;
        if (DOM.chromaKeyColor) DOM.chromaKeyColor.value = hex;
        state.visualStateRev++;
        setChromaPickingMode(false);
        scheduleSaveStudioPrefs();
        showToast(`Color clave capturado: ${hex.toUpperCase()}`, 'fa-eye-dropper');
    }, true);

    document.querySelectorAll('.chroma-preset-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const col = btn.dataset.chromaColor || '#00ff00';
            const tol = parseInt(btn.dataset.chromaTol || '45', 10);
            state.chromaKeyColor = col;
            state.chromaTolerance = tol;
            if (DOM.chromaKeyColor) DOM.chromaKeyColor.value = col;
            if (DOM.chromaTolerance) DOM.chromaTolerance.value = String(tol);
            if (DOM.chromaTolBadge) DOM.chromaTolBadge.textContent = String(tol);
            state.visualStateRev++;
            scheduleSaveStudioPrefs();
        });
    });

    DOM.chromaBgSelect?.addEventListener('change', (e) => {
        state.chromaBgType = e.target.value || 'preset:cyber';
        if (DOM.chromaUploadBgBtn) {
            DOM.chromaUploadBgBtn.style.display = state.chromaBgType === 'custom' ? 'inline-flex' : 'none';
        }
        updateCustomBgControlsVisibility();
        if (state.chromaBgType === 'custom' && !state.customBgImage) {
            DOM.customBgInput?.click();
        }
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
    });

    DOM.chromaUploadBgBtn?.addEventListener('click', () => {
        DOM.customBgInput?.click();
    });

    DOM.chromaTolerance?.addEventListener('input', (e) => {
        state.chromaTolerance = parseInt(e.target.value);
        DOM.chromaTolBadge.textContent = state.chromaTolerance;
        state.visualStateRev++;
    });
    DOM.chromaSmoothness?.addEventListener('input', (e) => {
        state.chromaSmoothness = parseInt(e.target.value);
        DOM.chromaSmoothBadge.textContent = state.chromaSmoothness;
        state.visualStateRev++;
    });

    // Gradients & Solid
    DOM.gradColor1?.addEventListener('input', (e) => state.gradientColors[0] = e.target.value);
    DOM.gradColor2?.addEventListener('input', (e) => state.gradientColors[1] = e.target.value);
    DOM.solidBgColor?.addEventListener('input', (e) => state.solidBgColor = e.target.value);

    // Custom background file upload (supports images & looping MP4/WebM videos)
    const disposeCustomBgVideo = () => {
        if (state.customBgIsVideo && state.customBgImage && typeof state.customBgImage.pause === 'function') {
            try {
                state.customBgImage.pause();
                state.customBgImage.removeAttribute('src');
                state.customBgImage.load?.();
            } catch (_) {}
        }
        if (state.customBgObjectUrl) {
            try { URL.revokeObjectURL(state.customBgObjectUrl); } catch (_) {}
            state.customBgObjectUrl = null;
        }
        state.customBgIsVideo = false;
    };

    DOM.customBgInput?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.type && file.type.startsWith('video/')) {
            disposeCustomBgVideo();
            const objUrl = URL.createObjectURL(file);
            const video = document.createElement('video');
            video.loop = true;
            video.muted = true;
            video.playsInline = true;
            video.preload = 'auto';
            video.onloadeddata = () => {
                state.customBgImage = video;
                state.customBgIsVideo = true;
                state.customBgObjectUrl = objUrl;
                state.visualStateRev++;
                syncCustomBgVideoPlayback();
                showToast('Video en bucle cargado como fondo', 'fa-film');
            };
            video.onerror = () => {
                try { URL.revokeObjectURL(objUrl); } catch (_) {}
                showToast('No se pudo cargar ese video de fondo', 'fa-circle-exclamation');
            };
            video.src = objUrl;
            video.load();
        } else {
            disposeCustomBgVideo();
            const reader = new FileReader();
            reader.onload = (evt) => {
                const img = new Image();
                img.onload = () => {
                    state.customBgImage = img;
                    state.customBgIsVideo = false;
                    state.visualStateRev++;
                    showToast('Fondo personalizado cargado');
                };
                img.src = evt.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    const applyCustomBgSizing = (fitMode, wPct, hPct) => {
        if (fitMode) state.customBgFitMode = fitMode;
        if (Number.isFinite(wPct)) state.customBgWidthScale = Math.max(0.1, Math.min(2.0, wPct / 100));
        if (Number.isFinite(hPct)) state.customBgHeightScale = Math.max(0.1, Math.min(2.0, hPct / 100));
        if (DOM.customBgFitSelect) DOM.customBgFitSelect.value = state.customBgFitMode;
        const wp = Math.round((state.customBgWidthScale || 1.0) * 100);
        const hp = Math.round((state.customBgHeightScale || 1.0) * 100);
        if (DOM.customBgWidthSlider) DOM.customBgWidthSlider.value = String(wp);
        if (DOM.customBgWidthBadge) DOM.customBgWidthBadge.textContent = `${wp}%`;
        if (DOM.customBgHeightSlider) DOM.customBgHeightSlider.value = String(hp);
        if (DOM.customBgHeightBadge) DOM.customBgHeightBadge.textContent = `${hp}%`;
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
    };

    DOM.customBgFitSelect?.addEventListener('change', (e) => {
        applyCustomBgSizing(e.target.value, null, null);
    });
    DOM.customBgWidthSlider?.addEventListener('input', (e) => {
        applyCustomBgSizing(null, parseInt(e.target.value, 10), null);
    });
    DOM.customBgHeightSlider?.addEventListener('input', (e) => {
        applyCustomBgSizing(null, null, parseInt(e.target.value, 10));
    });
    DOM.customBgFitFrameBtn?.addEventListener('click', () => {
        applyCustomBgSizing('stretch', 100, 100);
        showToast('Imagen ajustada al tamaño exacto de grabación', 'fa-up-right-and-down-left-from-center');
    });
    DOM.customBgResetBtn?.addEventListener('click', () => {
        applyCustomBgSizing('cover', 100, 100);
        showToast('Tamaño de imagen restablecido al 100%');
    });

    // Glow / Border
    DOM.glowToggle?.addEventListener('change', (e) => {
        if (state.bgMode === 'none') {
            state.glowEnabled = false;
            syncGlowControlsAvailability();
            return;
        }
        state.glowEnabled = e.target.checked;
        if (DOM.glowOptions) DOM.glowOptions.style.display = state.glowEnabled ? 'flex' : 'none';
    });
    DOM.glowColor?.addEventListener('input', (e) => state.glowColor = e.target.value);
    DOM.glowWidth?.addEventListener('input', (e) => {
        state.glowWidth = parseInt(e.target.value);
        DOM.glowWidthBadge.textContent = `${state.glowWidth}px`;
    });

    // Beauty filter (iPhone / TikTok style GPU presets & sliders)
    const BEAUTY_PRESETS = {
        natural: { level: 0, glow: 0, warmth: 0, label: 'Natural' },
        iphone: { level: 22, glow: 28, warmth: 18, label: 'iPhone Retrato' },
        tiktok: { level: 45, glow: 42, warmth: 35, label: 'TikTok Glow' },
        ringlight: { level: 28, glow: 65, warmth: 20, label: 'Aro de Luz Studio' }
    };

    const syncBeautyUIFromValues = (presetId = 'custom') => {
        state.beautyPreset = presetId;
        if (DOM.beautySlider) DOM.beautySlider.value = String(state.beautyLevel);
        if (DOM.beautyValBadge) DOM.beautyValBadge.textContent = `${state.beautyLevel}%`;
        if (DOM.beautyGlowSlider) DOM.beautyGlowSlider.value = String(state.beautyGlow);
        if (DOM.beautyGlowBadge) DOM.beautyGlowBadge.textContent = `${state.beautyGlow}%`;
        if (DOM.beautyWarmthSlider) DOM.beautyWarmthSlider.value = String(state.beautyWarmth);
        if (DOM.beautyWarmthBadge) DOM.beautyWarmthBadge.textContent = `${state.beautyWarmth}%`;
        DOM.beautyPresetBtns?.forEach(b => b.classList.toggle('active', b.dataset.beautyPreset === state.beautyPreset));
        updateDisplayMode();
        scheduleSaveStudioPrefs();
    };

    DOM.beautyPresetBtns?.forEach((btn) => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.beautyPreset || 'natural';
            const preset = BEAUTY_PRESETS[key] || BEAUTY_PRESETS.natural;
            state.beautyLevel = preset.level;
            state.beautyGlow = preset.glow;
            state.beautyWarmth = preset.warmth;
            syncBeautyUIFromValues(key);
            showToast(`Modo belleza: ${preset.label}`, 'fa-sparkles');
        });
    });

    DOM.beautySlider?.addEventListener('input', (e) => {
        state.beautyLevel = parseInt(e.target.value, 10) || 0;
        syncBeautyUIFromValues(state.beautyLevel === 0 && state.beautyGlow === 0 && state.beautyWarmth === 0 ? 'natural' : 'custom');
    });
    DOM.beautyGlowSlider?.addEventListener('input', (e) => {
        state.beautyGlow = parseInt(e.target.value, 10) || 0;
        syncBeautyUIFromValues(state.beautyLevel === 0 && state.beautyGlow === 0 && state.beautyWarmth === 0 ? 'natural' : 'custom');
    });
    DOM.beautyWarmthSlider?.addEventListener('input', (e) => {
        state.beautyWarmth = parseInt(e.target.value, 10) || 0;
        syncBeautyUIFromValues(state.beautyLevel === 0 && state.beautyGlow === 0 && state.beautyWarmth === 0 ? 'natural' : 'custom');
    });

    // Hold-to-Compare Original (Before/After Beauty & LUT)
    const setCompareOriginal = (active) => {
        if (state.comparingOriginal === Boolean(active)) return;
        state.comparingOriginal = Boolean(active);
        DOM.compareOriginalBtn?.classList.toggle('btn-active-primary', state.comparingOriginal);
        if (DOM.webcamVideo && currentDisplayMode === 'bypass') {
            applyLiveFilter(DOM.webcamVideo);
        }
        state.visualStateRev++;
    };
    DOM.compareOriginalBtn?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        setCompareOriginal(true);
    });
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((evtName) => {
        DOM.compareOriginalBtn?.addEventListener(evtName, () => setCompareOriginal(false));
    });

    // Screen Ring Light (Click-through overlay window)
    DOM.ringLightToggle?.addEventListener('change', (e) => {
        state.ringLightEnabled = Boolean(e.target.checked);
        if (DOM.ringLightControls) DOM.ringLightControls.style.display = state.ringLightEnabled ? 'flex' : 'none';
        syncRingLightOverlay();
        scheduleSaveStudioPrefs();
    });
    DOM.ringLightPresetBtns?.forEach((btn) => {
        btn.addEventListener('click', () => {
            const color = btn.dataset.ringColor || '#ffffff';
            state.ringLightColor = color;
            if (DOM.ringLightColor) DOM.ringLightColor.value = color;
            DOM.ringLightPresetBtns?.forEach(b => b.classList.toggle('active', b === btn));
            if (!state.ringLightEnabled) {
                state.ringLightEnabled = true;
                if (DOM.ringLightToggle) DOM.ringLightToggle.checked = true;
                if (DOM.ringLightControls) DOM.ringLightControls.style.display = 'flex';
            }
            syncRingLightOverlay();
            scheduleSaveStudioPrefs();
        });
    });
    DOM.ringLightColor?.addEventListener('input', (e) => {
        state.ringLightColor = e.target.value;
        DOM.ringLightPresetBtns?.forEach(b => b.classList.remove('active'));
        syncRingLightOverlay();
    });
    DOM.ringLightIntensitySlider?.addEventListener('input', (e) => {
        state.ringLightIntensity = parseInt(e.target.value, 10) || 85;
        if (DOM.ringLightIntensityBadge) DOM.ringLightIntensityBadge.textContent = `${state.ringLightIntensity}%`;
        syncRingLightOverlay();
    });
    DOM.ringLightSizeSlider?.addEventListener('input', (e) => {
        state.ringLightSize = parseInt(e.target.value, 10) || 90;
        if (DOM.ringLightSizeBadge) DOM.ringLightSizeBadge.textContent = `${state.ringLightSize}px`;
        syncRingLightOverlay();
    });

    // Social Safe Guides (TikTok / Reels / Shorts - UI overlay only)
    DOM.socialSafeGuideToggle?.addEventListener('change', (e) => {
        state.socialSafeGuide = Boolean(e.target.checked);
        if (DOM.socialSafeGuideOverlay) {
            DOM.socialSafeGuideOverlay.style.display = state.socialSafeGuide ? 'block' : 'none';
        }
        scheduleSaveStudioPrefs();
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
        state.beautyLevel = 0;
        state.beautyGlow = 0;
        state.beautyWarmth = 0;
        syncBeautyUIFromValues('natural');
        state.activeLUT = 'none';
        DOM.lutBtns.forEach(b => b.classList.toggle('active', b.dataset.lut === 'none'));
        updateDisplayMode();
        showToast('Ajustes restablecidos');
    });

    // Lower Thirds (Rendered directly on Canvas for recording and stream)
    DOM.lowerThirdsToggle?.addEventListener('change', (e) => {
        state.lowerThirdsActive = e.target.checked;
        DOM.lowerThirdsInputs.style.display = state.lowerThirdsActive ? 'flex' : 'none';
        updateDisplayMode();
    });

    DOM.ltNameInput?.addEventListener('input', (e) => {
        DOM.ltMainText.textContent = e.target.value || 'Creador de Contenido';
    });
    DOM.ltRoleInput?.addEventListener('input', (e) => {
        DOM.ltSubText.textContent = e.target.value || 'Streaming con EdmaCam Pro';
    });
    DOM.ltSocialInput?.addEventListener('input', (e) => {
        DOM.ltSocialText.textContent = (e.target.value || 'edmacampro').replace('@', '');
        state.visualStateRev++;
    });

    const applyLowerThirdColor = (hex) => {
        state.ltColor = hex || '#6366f1';
        if (DOM.ltColorInput) DOM.ltColorInput.value = state.ltColor;
        DOM.ltColorSwatches?.forEach((btn) => {
            btn.classList.toggle('active', (btn.dataset.ltColor || '').toLowerCase() === state.ltColor.toLowerCase());
        });
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
    };
    DOM.ltColorInput?.addEventListener('input', (e) => applyLowerThirdColor(e.target.value));
    DOM.ltColorSwatches?.forEach((btn) => {
        btn.addEventListener('click', () => applyLowerThirdColor(btn.dataset.ltColor));
    });

    DOM.ltAnimSelect?.addEventListener('change', (e) => {
        state.ltAnimation = e.target.value || 'none';
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
    });

    // Watermark Logo (Rendered directly on Canvas with transparent background, size & position)
    function processWatermarkImage() {
        const rawImg = state.watermarkRawImage;
        if (!rawImg) {
            state.watermarkImage = null;
            return;
        }
        if (!state.watermarkRemoveBg) {
            state.watermarkImage = rawImg;
            state.visualStateRev++;
            return;
        }

        const origW = rawImg.naturalWidth || rawImg.width || 0;
        const origH = rawImg.naturalHeight || rawImg.height || 0;
        if (!origW || !origH) {
            state.watermarkImage = rawImg;
            return;
        }

        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(origW, origH));
        const cw = Math.max(1, Math.round(origW * scale));
        const ch = Math.max(1, Math.round(origH * scale));

        const off = document.createElement('canvas');
        off.width = cw;
        off.height = ch;
        const octx = off.getContext('2d', { willReadFrequently: true });
        octx.clearRect(0, 0, cw, ch);
        octx.drawImage(rawImg, 0, 0, cw, ch);

        const imgData = octx.getImageData(0, 0, cw, ch);
        const data = imgData.data;

        // If the image already has real alpha transparency anywhere, leave it 100% intact
        let hasNativeAlpha = false;
        for (let i = 3; i < data.length; i += 8) {
            if (data[i] < 245) {
                hasNativeAlpha = true;
                break;
            }
        }
        if (hasNativeAlpha) {
            state.watermarkImage = rawImg;
            state.visualStateRev++;
            return;
        }

        // Check corner pixels to detect an opaque white/near-white background box
        const cornerCoords = [0, cw - 1, (ch - 1) * cw, (ch - 1) * cw + (cw - 1)];
        let sumR = 0, sumG = 0, sumB = 0, lightCorners = 0;
        for (const pIdx of cornerCoords) {
            const off4 = pIdx * 4;
            const r = data[off4], g = data[off4 + 1], b = data[off4 + 2];
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);
            if (r >= 205 && g >= 205 && b >= 205 && chroma <= 36) {
                sumR += r; sumG += g; sumB += b;
                lightCorners++;
            }
        }

        if (lightCorners < 2) {
            state.watermarkImage = rawImg;
            state.visualStateRev++;
            return;
        }

        const bgR = sumR / lightCorners;
        const bgG = sumG / lightCorners;
        const bgB = sumB / lightCorners;

        // Edge flood-fill removes only connected outer white background so interior white details stay crisp
        const visited = new Uint8Array(cw * ch);
        const queue = new Int32Array(cw * ch);
        let qHead = 0, qTail = 0;

        const isBgPixel = (pIdx) => {
            const o = pIdx * 4;
            const r = data[o], g = data[o + 1], b = data[o + 2];
            const dr = r - bgR, dg = g - bgG, db = b - bgB;
            const distSq = dr * dr + dg * dg + db * db;
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);
            return distSq <= 3000 && chroma <= 42;
        };

        const pushEdge = (pIdx) => {
            if (!visited[pIdx] && isBgPixel(pIdx)) {
                visited[pIdx] = 1;
                data[pIdx * 4 + 3] = 0;
                queue[qTail++] = pIdx;
            }
        };

        for (let x = 0; x < cw; x++) {
            pushEdge(x);
            pushEdge((ch - 1) * cw + x);
        }
        for (let y = 1; y < ch - 1; y++) {
            pushEdge(y * cw);
            pushEdge(y * cw + (cw - 1));
        }

        while (qHead < qTail) {
            const cur = queue[qHead++];
            const cx = cur % cw;
            const cy = (cur - cx) / cw;
            if (cx > 0) pushEdge(cur - 1);
            if (cx < cw - 1) pushEdge(cur + 1);
            if (cy > 0) pushEdge(cur - cw);
            if (cy < ch - 1) pushEdge(cur + cw);
        }

        // Anti-aliased halo softening for opaque pixels touching the removed background
        for (let y = 1; y < ch - 1; y++) {
            for (let x = 1; x < cw - 1; x++) {
                const idx = y * cw + x;
                if (visited[idx]) continue;
                if (visited[idx - 1] || visited[idx + 1] || visited[idx - cw] || visited[idx + cw]) {
                    const o = idx * 4;
                    const r = data[o], g = data[o + 1], b = data[o + 2];
                    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
                    if (dist < 85) {
                        data[o + 3] = Math.min(data[o + 3], Math.round(Math.max(0, (dist - 42) / 43) * 255));
                    }
                }
            }
        }

        octx.putImageData(imgData, 0, 0);
        state.watermarkImage = off;
        state.visualStateRev++;
    }

    DOM.watermarkToggle?.addEventListener('change', (e) => {
        state.watermarkActive = e.target.checked;
        DOM.watermarkInputs.style.display = state.watermarkActive ? 'flex' : 'none';
        updateDisplayMode();
    });

    DOM.watermarkFileInput?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (evt) => {
                const img = new Image();
                img.onload = () => {
                    state.watermarkRawImage = img;
                    processWatermarkImage();
                    DOM.watermarkImg.src = img.src;
                    updateDisplayMode();
                    showToast('Logo cargado sin fondo blanco', 'fa-image');
                };
                img.src = evt.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    DOM.wmSizeSlider?.addEventListener('input', (e) => {
        state.watermarkSize = parseInt(e.target.value, 10) || 15;
        if (DOM.wmSizeBadge) DOM.wmSizeBadge.textContent = `${state.watermarkSize}%`;
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
    });

    DOM.wmOpacitySlider?.addEventListener('input', (e) => {
        state.watermarkOpacity = parseInt(e.target.value) / 100;
        DOM.wmOpacityBadge.textContent = `${e.target.value}%`;
        DOM.watermarkImg.style.opacity = state.watermarkOpacity;
        state.visualStateRev++;
    });

    DOM.wmPositionSelect?.addEventListener('change', (e) => {
        state.watermarkPosition = e.target.value || 'top-right';
        if (DOM.wmCustomPosControls) {
            DOM.wmCustomPosControls.style.display = state.watermarkPosition === 'custom' ? 'flex' : 'none';
        }
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
    });

    DOM.wmPosXSlider?.addEventListener('input', (e) => {
        state.watermarkPosX = parseInt(e.target.value, 10) || 0;
        if (DOM.wmPosXBadge) DOM.wmPosXBadge.textContent = `${state.watermarkPosX}%`;
        state.visualStateRev++;
    });

    DOM.wmPosYSlider?.addEventListener('input', (e) => {
        state.watermarkPosY = parseInt(e.target.value, 10) || 0;
        if (DOM.wmPosYBadge) DOM.wmPosYBadge.textContent = `${state.watermarkPosY}%`;
        state.visualStateRev++;
    });

    DOM.wmRemoveBgToggle?.addEventListener('change', (e) => {
        state.watermarkRemoveBg = Boolean(e.target.checked);
        processWatermarkImage();
        scheduleSaveStudioPrefs();
    });

    // ==================== CAMERA MINIATURE (PIP) LISTENERS ====================
    function setCameraPipActive(enabled) {
        state.cameraPipActive = Boolean(enabled);
        if (DOM.pipToggle) DOM.pipToggle.checked = state.cameraPipActive;
        if (DOM.pipControls) DOM.pipControls.style.display = state.cameraPipActive ? 'flex' : 'none';
        DOM.quickPipBtn?.classList.toggle('btn-active-primary', state.cameraPipActive);
        syncFloatingPipState();
        updateDisplayMode();
        showToast(state.cameraPipActive ? 'Cámara en miniatura activada' : 'Cámara en pantalla completa', 'fa-window-restore');
    }

    DOM.pipToggle?.addEventListener('change', (e) => {
        setCameraPipActive(e.target.checked);
    });

    DOM.pipSizeSlider?.addEventListener('input', (e) => {
        state.pipSize = parseInt(e.target.value);
        DOM.pipSizeBadge.textContent = `${state.pipSize}%`;
        saveCameraPipStyle(getPipStyleTargetCameraId(), { pipSize: state.pipSize });
        syncFloatingPipState();
    });

    DOM.pipShapeSelect?.addEventListener('change', (e) => {
        state.pipShape = e.target.value;
        saveCameraPipStyle(getPipStyleTargetCameraId(), { pipShape: state.pipShape });
        syncFloatingPipState();
    });

    DOM.pipPositionSelect?.addEventListener('change', (e) => {
        state.pipPosition = e.target.value;
        if (state.pipPosition !== 'custom') {
            state.pipCustomPos = null;
        } else if (!state.pipCustomPos) {
            state.pipCustomPos = { normX: 0.95, normY: 0.95 };
        }
        saveCameraPipStyle(getPipStyleTargetCameraId(), {
            pipPosition: state.pipPosition,
            pipCustomPos: state.pipCustomPos ? { ...state.pipCustomPos } : null
        });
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
        if (DOM.pipVoiceReactiveGroup) {
            DOM.pipVoiceReactiveGroup.style.opacity = '1';
            DOM.pipVoiceReactiveGroup.style.pointerEvents = 'auto';
        }
    }
    refreshPipBorderUIFn = updatePipBorderUI;
    updatePipBorderUI();

    DOM.pipBorderColor?.addEventListener('input', (e) => {
        state.pipBorderColor = e.target.value;
        if (state.pipBorderMode !== 'pulse') {
            state.pipBorderMode = 'solid';
        }
        state.pipRainbowBorder = false;
        saveCameraPipStyle(getPipStyleTargetCameraId(), {
            pipBorderColor: state.pipBorderColor,
            pipBorderMode: state.pipBorderMode
        });
        updatePipBorderUI();
        syncFloatingPipState();
    });

    DOM.pipBorderModeBtns?.forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetMode = btn.dataset.borderMode || 'solid';
            state.pipBorderMode = (state.pipBorderMode === targetMode) ? 'solid' : targetMode;
            state.pipRainbowBorder = (state.pipBorderMode === 'argb');
            saveCameraPipStyle(getPipStyleTargetCameraId(), { pipBorderMode: state.pipBorderMode });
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
        saveCameraPipStyle(getPipStyleTargetCameraId(), { pipBorderWidth: state.pipBorderWidth });
        syncFloatingPipState();
    });

    DOM.pipVoiceReactiveToggle?.addEventListener('change', (e) => {
        state.pipVoiceReactive = Boolean(e.target.checked);
        if (DOM.pipVoiceStyleGroup) {
            DOM.pipVoiceStyleGroup.style.display = state.pipVoiceReactive ? 'flex' : 'none';
        }
        if (state.pipVoiceReactive) {
            if (state.pipBorderMode === 'none' && (state.pipVoiceStyle || 'border') === 'border') {
                state.pipBorderMode = 'argb';
                state.pipRainbowBorder = true;
                updatePipBorderUI();
            }
            if (!state.micStream || !state.audioAnalyser) {
                setupMicrophone().catch(() => {});
            }
            showToast('🎙️ Reacción al micrófono activada', 'fa-microphone-lines');
        } else {
            showToast('Reacción al micrófono desactivada', 'fa-palette');
        }
        saveCameraPipStyle(getPipStyleTargetCameraId(), {
            pipVoiceReactive: state.pipVoiceReactive,
            pipBorderMode: state.pipBorderMode
        });
        syncFloatingPipState();
    });

    DOM.pipVoiceStyleCards?.forEach((card) => {
        card.addEventListener('click', () => {
            const nextStyle = card.dataset.voiceStyle || 'border';
            state.pipVoiceStyle = nextStyle;
            state.pipVoiceReactive = true;
            if (DOM.pipVoiceReactiveToggle) DOM.pipVoiceReactiveToggle.checked = true;
            if (DOM.pipVoiceStyleGroup) DOM.pipVoiceStyleGroup.style.display = 'flex';
            DOM.pipVoiceStyleCards?.forEach(c => c.classList.toggle('active', c.dataset.voiceStyle === nextStyle));
            if (nextStyle === 'border' && state.pipBorderMode === 'none') {
                state.pipBorderMode = 'argb';
                state.pipRainbowBorder = true;
                updatePipBorderUI();
            }
            if (!state.micStream || !state.audioAnalyser) {
                setupMicrophone().catch(() => {});
            }
            saveCameraPipStyle(getPipStyleTargetCameraId(), {
                pipVoiceReactive: true,
                pipVoiceStyle: nextStyle,
                pipBorderMode: state.pipBorderMode
            });
            syncFloatingPipState();
            const styleNames = {
                'border': 'Solo Borde reactivo',
                'wave-rays': 'Ondas Radiales al hablar',
                'eq-blocks': 'Bloques Ecualizador al hablar',
                'dot-rays': 'Rayos de Puntos al hablar',
                'dash-bars': 'Barras LED al hablar',
                'dot-ring': 'Anillo Punteado al hablar',
                'pixel-matrix': 'Matriz Pixel al hablar'
            };
            showToast(`🎙️ Efecto de voz: ${styleNames[nextStyle] || nextStyle}`, 'fa-microphone-lines');
        });
    });

    DOM.multiCamToggle?.addEventListener('change', async (e) => {
        state.multiCamEnabled = Boolean(e.target.checked);
        await syncExtraCameraStreams(state.multiCamEnabled ? state.activeExtraCameras : []);
        syncDockControlsFromState();
        syncFloatingPipState();
        updateDisplayMode();
        scheduleSaveStudioPrefs();
        showToast(
            state.multiCamEnabled
                ? '📹 Multi-Cámara activado'
                : 'Multi-Cámara desactivado (solo cámara principal)',
            'fa-video'
        );
    });

    // Windows Desktop Capture with Floating Camera PiP
    DOM.nativePipBtn?.addEventListener('click', async () => {
        await toggleScreenShare();
    });

    // Safe Zone Desktop Crop (Personalizar área grabada del escritorio)
    function applyScreenCropState(nextCrop, toastMsg = '') {
        state.screenCrop = sanitizeScreenCrop(nextCrop);
        syncDockControlsFromState();
        updateDisplayMode();
        scheduleSaveStudioPrefs();
        if (toastMsg) showToast(toastMsg, 'fa-crop-simple');
    }

    function openDesktopSafeZoneSelector() {
        if (window.electronAPI?.openScreenCropOverlay) {
            window.electronAPI.openScreenCropOverlay(sanitizeScreenCrop(state.screenCrop));
        } else {
            showToast('Selector visual disponible en la aplicación de escritorio', 'fa-crop-simple');
        }
    }

    DOM.screenCropToggle?.addEventListener('change', (e) => {
        const enabled = Boolean(e.target.checked);
        const cur = sanitizeScreenCrop(state.screenCrop);
        const isFull = cur.x <= 0.002 && cur.y <= 0.002 && cur.w >= 0.996 && cur.h >= 0.996;
        if (enabled && isFull) {
            applyScreenCropState({ enabled: true, x: 0, y: 0, w: 1, h: 0.955 }, '✂️ Zona segura activa (puedes ajustarla con el cursor)');
        } else {
            applyScreenCropState({ ...cur, enabled }, enabled ? '✂️ Zona segura de escritorio activada' : 'Zona segura desactivada (pantalla completa)');
        }
    });

    DOM.screenCropDimToggle?.addEventListener('change', (e) => {
        state.screenCropDim = Boolean(e.target.checked);
        syncCropDim();
        scheduleSaveStudioPrefs();
    });

    DOM.openScreenCropBtn?.addEventListener('click', openDesktopSafeZoneSelector);

    DOM.hideTaskbarCropBtn?.addEventListener('click', async () => {
        let wa = { x: 0, y: 0, w: 1, h: 0.955 };
        if (window.electronAPI?.getScreenWorkAreaNorm) {
            try {
                const res = await window.electronAPI.getScreenWorkAreaNorm();
                if (res && res.w > 0 && res.h > 0) wa = res;
            } catch (_) {}
        }
        applyScreenCropState({ enabled: true, ...wa }, '🖥️ Barra de tareas de Windows oculta de la grabación');
    });

    DOM.resetScreenCropBtn?.addEventListener('click', () => {
        applyScreenCropState({ enabled: false, x: 0, y: 0, w: 1, h: 1 }, '🖥️ Escritorio restaurado al 100%');
    });

    // Miniature Recording Mode Selector (Dominancia cuando el usuario elige aquí)
    async function setPipRecMode(mode, silent = false) {
        if (state.isRecording && !silent) {
            showToast('⚠️ No puedes cambiar el modo durante una grabación activa', 'fa-triangle-exclamation');
            return;
        }
        const normalizedMode = (mode === 'camera' || mode === 'separate') ? mode : 'full';
        state.pipRecMode = normalizedMode;
        try { localStorage.setItem('edmacam-pip-rec-mode', state.pipRecMode); } catch (_) {}

        if (!silent) {
            const wantScreen = (normalizedMode === 'full' || normalizedMode === 'separate');
            if (wantScreen) {
                if (!state.isScreenSharing) {
                    const started = await toggleScreenShare({ skipRecModeSync: true, silent: true });
                    if (!started || !state.isScreenSharing) {
                        // User cancelled Windows screen picker -> revert safely to Solo Cámara
                        state.pipRecMode = 'camera';
                        state.outputSource = 'camera';
                        try { localStorage.setItem('edmacam-pip-rec-mode', 'camera'); } catch (_) {}
                        syncActiveSceneHighlightToMode(false);
                        syncDockControlsFromState();
                        scheduleSaveStudioPrefs();
                        return;
                    }
                }
                state.sceneShowScreen = true;
                state.cameraPipActive = true;
                state.outputSource = 'screen';
                syncActiveSceneHighlightToMode(true);
            } else {
                if (state.isScreenSharing) {
                    await toggleScreenShare({ skipRecModeSync: true, silent: true });
                }
                state.sceneShowScreen = false;
                state.cameraPipActive = false;
                state.outputSource = 'camera';
                syncActiveSceneHighlightToMode(false);
            }

            syncDockControlsFromState();
            syncFloatingPipState();
            updateDisplayMode();
            scheduleSaveStudioPrefs();

            let msg = '🖥️📹 Modo sincronizado: Completo (Escritorio + Miniatura)';
            let icon = 'fa-desktop';
            if (state.pipRecMode === 'camera') {
                msg = '📷 Modo sincronizado: Solo Cámara (sin escritorio)';
                icon = 'fa-camera';
            } else if (state.pipRecMode === 'separate') {
                msg = '🎞️ Modo sincronizado: Pistas Aparte (Pantalla + Cámara)';
                icon = 'fa-layer-group';
            }
            showToast(msg, icon);
        } else {
            if (DOM.pipRecModeFullBtn) DOM.pipRecModeFullBtn.classList.toggle('active', state.pipRecMode === 'full');
            if (DOM.pipRecModeCameraBtn) DOM.pipRecModeCameraBtn.classList.toggle('active', state.pipRecMode === 'camera');
            if (DOM.pipRecModeSeparateBtn) DOM.pipRecModeSeparateBtn.classList.toggle('active', state.pipRecMode === 'separate');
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
        scheduleSaveStudioPrefs();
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

    function createMaskDeleteBadge(titleText, onDelete) {
        const del = document.createElement('span');
        del.setAttribute('role', 'button');
        del.setAttribute('tabindex', '0');
        del.className = 'custom-mask-del-btn';
        del.title = titleText;
        del.textContent = '×';
        const triggerDelete = (e) => {
            e.stopPropagation();
            e.preventDefault();
            onDelete();
        };
        del.addEventListener('click', triggerDelete);
        del.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') triggerDelete(e);
        });
        return del;
    }

    function fallbackAfterMaskDeleted() {
        clearActiveMaskSelections();
        const defaultEmojiBtn = DOM.emojiPickerGrid?.querySelector('.emoji-btn');
        if (defaultEmojiBtn) {
            defaultEmojiBtn.classList.add('active');
            state.emojiMaskType = 'emoji';
            state.selectedEmoji = defaultEmojiBtn.dataset.emoji || '😎';
        } else {
            state.emojiMaskType = 'emoji';
            state.selectedEmoji = '😎';
            state.selectedMaskImageSrc = '';
        }
        state.visualStateRev++;
        scheduleSaveStudioPrefs();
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
        btn.className = 'emoji-btn custom-mask-item';
        btn.dataset.emoji = emojiStr;
        btn.title = `Personalizado: ${emojiStr}`;
        btn.textContent = emojiStr;
        btn.appendChild(createMaskDeleteBadge('Eliminar emoji personalizado', () => {
            btn.remove();
            try {
                const list = JSON.parse(localStorage.getItem('edmacam-custom-emojis') || '[]');
                const updated = Array.isArray(list) ? list.filter(item => item !== emojiStr) : [];
                localStorage.setItem('edmacam-custom-emojis', JSON.stringify(updated));
            } catch (_) {}
            if (state.emojiMaskType === 'emoji' && state.selectedEmoji === emojiStr) {
                fallbackAfterMaskDeleted();
            }
            showToast(`🗑️ Emoji eliminado: ${emojiStr}`);
        }));
        bindEmojiButton(btn);
        DOM.emojiPickerGrid.appendChild(btn);
        if (selectIt) btn.click();
    }

    function appendCustomImageMaskButton(dataUrl, label = 'Máscara personalizada', selectIt = false, maskId = '') {
        if (!DOM.imageMaskGrid || !dataUrl) return;
        const resolvedId = maskId || `mask_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'emoji-btn image-mask-btn custom-mask-item';
        btn.title = label;
        btn.dataset.maskSrc = dataUrl;
        btn.dataset.customMaskId = resolvedId;
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = label;
        btn.appendChild(img);
        btn.appendChild(createMaskDeleteBadge('Eliminar máscara subida', () => {
            btn.remove();
            try {
                const list = JSON.parse(localStorage.getItem('edmacam-custom-image-masks') || '[]');
                if (Array.isArray(list)) {
                    let removed = false;
                    const updated = list.filter((item) => {
                        if (!removed && ((item?.id && item.id === resolvedId) || (!item?.id && item?.src === dataUrl))) {
                            removed = true;
                            return false;
                        }
                        return true;
                    });
                    localStorage.setItem('edmacam-custom-image-masks', JSON.stringify(updated));
                }
            } catch (_) {}
            if (state.emojiMaskType === 'image' && state.selectedMaskImageSrc === dataUrl) {
                const anotherCopy = Array.from(DOM.imageMaskGrid?.querySelectorAll('.image-mask-btn') || [])
                    .find(b => (b.dataset.maskSrc || b.querySelector('img')?.src) === dataUrl);
                if (anotherCopy) {
                    clearActiveMaskSelections();
                    anotherCopy.classList.add('active');
                } else {
                    state.selectedMaskImageSrc = '';
                    fallbackAfterMaskDeleted();
                }
            }
            showToast(`🗑️ Máscara eliminada: ${label}`);
        }));
        bindImageMaskButton(btn);
        DOM.imageMaskGrid.appendChild(btn);
        if (selectIt) btn.click();
        return resolvedId;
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
            let needsIdMigration = false;
            savedMasks.forEach(m => {
                if (m && m.src) {
                    if (!m.id) {
                        m.id = `mask_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                        needsIdMigration = true;
                    }
                    appendCustomImageMaskButton(m.src, m.name || 'Máscara guardada', false, m.id);
                }
            });
            if (needsIdMigration) {
                localStorage.setItem('edmacam-custom-image-masks', JSON.stringify(savedMasks));
            }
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
        updateDisplayMode();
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
            const maskId = appendCustomImageMaskButton(dataUrl, file.name || 'Máscara subida', true);
            try {
                const list = JSON.parse(localStorage.getItem('edmacam-custom-image-masks') || '[]');
                const updated = Array.isArray(list) ? list : [];
                updated.push({ id: maskId, name: file.name || 'Máscara', src: dataUrl });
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

    DOM.emojiHeightSlider?.addEventListener('input', (e) => {
        state.emojiHeightScale = parseInt(e.target.value) / 100;
        if (DOM.emojiHeightBadge) DOM.emojiHeightBadge.textContent = `${e.target.value}%`;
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

    // Digital Zoom & Transform (Principal, Miniatura PiP, or Both)
    function getActiveTransformValues() {
        if (state.transformTarget === 'pip') {
            return {
                zoom: state.pipZoom,
                flipH: state.pipFlipH,
                flipV: state.pipFlipV,
                rotation: state.pipRotation
            };
        }
        return {
            zoom: state.zoom,
            flipH: state.flipH,
            flipV: state.flipV,
            rotation: state.rotation
        };
    }

    function syncTransformControlsUI() {
        const vals = getActiveTransformValues();
        DOM.transformTargetMainBtn?.classList.toggle('active', state.transformTarget === 'main');
        DOM.transformTargetPipBtn?.classList.toggle('active', state.transformTarget === 'pip');
        DOM.transformTargetBothBtn?.classList.toggle('active', state.transformTarget === 'both');

        if (DOM.zoomSlider) DOM.zoomSlider.value = String(Math.round(vals.zoom * 10));
        if (DOM.zoomValBadge) {
            DOM.zoomValBadge.textContent = vals.zoom === 1.0 ? '1.0x Nativo' : `${vals.zoom.toFixed(1)}x`;
        }
        DOM.flipHBtn?.classList.toggle('btn-active-primary', Boolean(vals.flipH));
        DOM.flipVBtn?.classList.toggle('btn-active-primary', Boolean(vals.flipV));
        if (DOM.rotationSlider) DOM.rotationSlider.value = String(vals.rotation);
        if (DOM.rotValBadge) DOM.rotValBadge.textContent = `${vals.rotation}°`;
    }
    refreshTransformUIFn = syncTransformControlsUI;

    function applyTransformSetting(patch) {
        const target = state.transformTarget || 'main';
        if (target === 'main' || target === 'both') {
            if (patch.zoom !== undefined) state.zoom = patch.zoom;
            if (patch.flipH !== undefined) state.flipH = patch.flipH;
            if (patch.flipV !== undefined) state.flipV = patch.flipV;
            if (patch.rotation !== undefined) state.rotation = patch.rotation;
        }
        if (target === 'pip' || target === 'both') {
            if (patch.zoom !== undefined) state.pipZoom = patch.zoom;
            if (patch.flipH !== undefined) state.pipFlipH = patch.flipH;
            if (patch.flipV !== undefined) state.pipFlipV = patch.flipV;
            if (patch.rotation !== undefined) state.pipRotation = patch.rotation;
        }
        syncTransformControlsUI();
        applyTransformToElements();
    }

    function setTransformTarget(target) {
        state.transformTarget = (target === 'pip' || target === 'both') ? target : 'main';
        if (state.transformTarget === 'both') {
            state.pipZoom = state.zoom;
            state.pipFlipH = state.flipH;
            state.pipFlipV = state.flipV;
            state.pipRotation = state.rotation;
        }
        syncTransformControlsUI();
        applyTransformToElements();
        const targetMsgs = {
            main: 'Encuadre aplicado solo a Cámara Principal',
            pip: 'Encuadre aplicado solo a Cámara Miniatura (PiP)',
            both: 'Encuadre sincronizado en Principal y Miniatura'
        };
        showToast(targetMsgs[state.transformTarget], 'fa-magnifying-glass');
    }

    DOM.transformTargetMainBtn?.addEventListener('click', () => setTransformTarget('main'));
    DOM.transformTargetPipBtn?.addEventListener('click', () => setTransformTarget('pip'));
    DOM.transformTargetBothBtn?.addEventListener('click', () => setTransformTarget('both'));
    syncTransformControlsUI();

    if (DOM.zoomValBadge) {
        DOM.zoomValBadge.style.cursor = 'pointer';
        DOM.zoomValBadge.title = 'Click para restablecer a 1.0x (Calidad Nativa 100%)';
        DOM.zoomValBadge.addEventListener('click', () => {
            applyTransformSetting({ zoom: 1.0 });
            showToast('Zoom restablecido a 1.0x (100% Calidad Nativa)', 'fa-magnifying-glass');
        });
    }

    if (DOM.rotValBadge) {
        DOM.rotValBadge.style.cursor = 'pointer';
        DOM.rotValBadge.title = 'Click para restablecer rotación a 0°';
        DOM.rotValBadge.addEventListener('click', () => {
            applyTransformSetting({ rotation: 0 });
            showToast('Rotación restablecida a 0°', 'fa-rotate');
        });
    }

    DOM.zoomSlider?.addEventListener('input', (e) => {
        applyTransformSetting({ zoom: parseInt(e.target.value, 10) / 10 });
    });

    DOM.flipHBtn?.addEventListener('click', () => {
        const cur = getActiveTransformValues();
        applyTransformSetting({ flipH: !cur.flipH });
    });

    DOM.flipVBtn?.addEventListener('click', () => {
        const cur = getActiveTransformValues();
        applyTransformSetting({ flipV: !cur.flipV });
    });

    DOM.rotationSlider?.addEventListener('input', (e) => {
        applyTransformSetting({ rotation: parseInt(e.target.value, 10) });
    });

    // Hardware Sensor Resolution & Device Live Switching
    DOM.resQualitySelect?.addEventListener('change', async () => {
        if (!state.isCameraRunning) return;
        const profile = getSelectedResolutionProfile();
        if (state.isIpCamera) {
            showToast(`Ajustando cámara móvil a ${profile.label === '4K' ? '4K Ultra HD (2160p)' : profile.label}...`, 'fa-mobile-screen');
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
        // FIX: Save user's manual camera selection immediately
        const selectedCameraId = e.target.value;
        
        if (selectedCameraId && (selectedCameraId.startsWith('http://') || selectedCameraId.startsWith('https://'))) {
            // Save IP camera preference immediately before connecting
            state.preferredPrimaryCameraId = selectedCameraId;
            state.hasSavedCameraPref = true;
            scheduleSaveStudioPrefs();
            if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = selectedCameraId;
            const ok = await connectIpCamera({ urlOverride: selectedCameraId });
            if (!ok) {
                populateDevices();
            }
            return;
        }

        if (selectedCameraId === 'ip_camera_custom') {
            if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'block';
            DOM.ipCamUrlInput?.focus();
            showToast('Ingresa la URL de la cámara de tu móvil', 'fa-wifi');
            return;
        }

        if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'none';

        // FIX: Save the user's manual selection immediately (before starting camera)
        if (selectedCameraId && selectedCameraId !== 'ip_camera_custom') {
            state.preferredPrimaryCameraId = selectedCameraId;
            state.hasSavedCameraPref = true;
            scheduleSaveStudioPrefs();
        }

        if (state.isCameraRunning) {
            showToast('Cambiando cámara...', 'fa-video');
            await startCamera();
        } else {
            applySavedShapeForCamera(selectedCameraId);
        }
    });

    // ==================== AUTO-DISCOVERY LISTENER FOR MOBILE APP ====================
    if (window.electronAPI && window.electronAPI.onPhoneDiscovered) {
        window.electronAPI.onPhoneDiscovered(async (phone) => {
            if (!phone || !phone.url) return;

            registerDiscoveredIpCamera(phone.url, `📱 ${phone.name} (Wi-Fi: ${phone.ip})`, { live: true });
            if (DOM.sceneEditorModal?.classList.contains('active')) {
                populateSceneEditorCameraControls({ onlyIfChanged: true });
            }

            const currentInputUrl = DOM.ipCamUrlInput?.value?.trim() || '';
            const inputIsUsb = isUsbCameraUrl(currentInputUrl);
            const activeIpSession = Boolean(state.isCameraRunning && state.isIpCamera);
            const activeIsUsb = Boolean(activeIpSession && (state.isIpUsbCamera || isUsbCameraUrl(state.activeIpCameraUrl)));
            const currentSelectVal = DOM.cameraDeviceSelect?.value || '';

            if (DOM.ipCamUrlInput && !activeIpSession && !inputIsUsb && !state.hasSavedCameraPref) {
                DOM.ipCamUrlInput.value = phone.url;
            }

            // Auto-connect via Wi-Fi only when no camera is active and the user has NOT manually picked a camera
            const preferredIsUsb = isUsbCameraUrl(state.preferredPrimaryCameraId);
            if (!state.isCameraRunning && !state.hasAutoConnected && !state.hasSavedCameraPref && !currentSelectVal && !activeIsUsb && !inputIsUsb && !preferredIsUsb) {
                state.hasAutoConnected = true;
                showToast(`📱 ${phone.name} detectado en tu red Wi-Fi. Conectando automáticamente...`, 'fa-bolt');
                if (DOM.cameraDeviceSelect) DOM.cameraDeviceSelect.value = phone.url;
                await connectIpCamera({ urlOverride: phone.url });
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
                    const setConnectedBadge = (el) => {
                        if (!el) return;
                        el.replaceChildren();
                        const icon = document.createElement('i');
                        icon.className = 'fab fa-android';
                        icon.style.color = '#22c55e';
                        const span = document.createElement('span');
                        span.style.color = '#22c55e';
                        span.style.fontWeight = '600';
                        span.textContent = `Móvil Conectado (${String(adb.devices[0])})`;
                        el.append(icon, document.createTextNode(' Cable USB: '), span);
                    };
                    setConnectedBadge(DOM.adbStatusBadge);
                    setConnectedBadge(DOM.edmaUsbStatusBadge);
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
        const usbUrl = 'http://localhost:8080/video';
        state.preferredPrimaryCameraId = usbUrl;
        state.hasSavedCameraPref = true;
        scheduleSaveStudioPrefs();
        if (DOM.ipCamUrlInput) DOM.ipCamUrlInput.value = usbUrl;
        if (DOM.phoneCamModal) DOM.phoneCamModal.classList.remove('active');
        if (DOM.ipCamControls) DOM.ipCamControls.style.display = 'block';
        const ok = await connectIpCamera({ urlOverride: usbUrl });
        if (ok && DOM.cameraDeviceSelect && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === usbUrl)) {
            DOM.cameraDeviceSelect.value = usbUrl;
        } else if (!ok) {
            populateDevices();
        }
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

    // ==================== AUDIO MIX PROFILES (VOICE VS YOUTUBE/PC EDITABLE GUIDE) ====================
    const MIX_PROFILES_STORAGE_KEY = 'edmacam_audio_mix_profiles_v1';
    const getDefaultAudioMixProfiles = () => ([
        {
            id: 'voice_lead',
            name: '🎙️ Voz Domina (YouTube fondo)',
            builtIn: true,
            micGain: 115,
            micStudioMode: true,
            micLimiterEnabled: true,
            systemAudioVolume: 60,
            micDuckingEnabled: true,
            micDuckingAmount: 60,
            voiceTargetCenter: 70,
            sysTargetCenter: 28
        },
        {
            id: 'balanced',
            name: '⚖️ Equilibrado (Podcast / Video)',
            builtIn: true,
            micGain: 105,
            micStudioMode: true,
            micLimiterEnabled: true,
            systemAudioVolume: 110,
            micDuckingEnabled: true,
            micDuckingAmount: 25,
            voiceTargetCenter: 68,
            sysTargetCenter: 54
        },
        {
            id: 'video_lead',
            name: '🎬 Video Domina (Clip / Música)',
            builtIn: true,
            micGain: 95,
            micStudioMode: false,
            micLimiterEnabled: true,
            systemAudioVolume: 180,
            micDuckingEnabled: false,
            micDuckingAmount: 25,
            voiceTargetCenter: 62,
            sysTargetCenter: 74
        },
        {
            // Commenting over a video with headphones: strong while you listen, back to 80% while you talk
            id: 'youtube_comment',
            name: '▶️ Comentar YouTube',
            builtIn: true,
            enableSystemAudio: true,
            micGain: 115,
            micStudioMode: true,
            micLimiterEnabled: true,
            systemAudioVolume: 200,
            micDuckingEnabled: true,
            micDuckingAmount: 60,
            voiceTargetCenter: 72,
            sysTargetCenter: 80
        }
    ]);

    const loadAudioMixProfiles = () => {
        const defaults = getDefaultAudioMixProfiles();
        try {
            const raw = localStorage.getItem(MIX_PROFILES_STORAGE_KEY);
            if (!raw) return defaults;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                // Saved lists from older versions lack the built-in profiles added since
                const missing = defaults.filter(d => !parsed.some(p => p.id === d.id));
                return [...parsed, ...missing];
            }
        } catch (_) {}
        return defaults;
    };

    const saveAudioMixProfiles = () => {
        try {
            localStorage.setItem(MIX_PROFILES_STORAGE_KEY, JSON.stringify(state.audioMixProfiles));
        } catch (_) {}
    };

    const getMixGuideSpan = (center, halfSpan, minBound, maxBound) => {
        const minVal = Math.max(minBound, center - halfSpan);
        const maxVal = Math.min(maxBound, center + halfSpan);
        return { min: minVal, max: maxVal, label: `${minVal}–${maxVal}%` };
    };

    const syncMixProfileUI = () => {
        if (!Array.isArray(state.audioMixProfiles) || state.audioMixProfiles.length === 0) {
            state.audioMixProfiles = loadAudioMixProfiles();
        }
        const active = state.audioMixProfiles.find(p => p.id === state.activeMixProfileId) || state.audioMixProfiles[0];
        if (active && active.id !== state.activeMixProfileId) {
            state.activeMixProfileId = active.id;
        }

        if (DOM.mixProfileSelect) {
            DOM.mixProfileSelect.innerHTML = '';
            for (const p of state.audioMixProfiles) {
                const opt = document.createElement('option');
                opt.value = p.id;
                opt.textContent = p.name;
                DOM.mixProfileSelect.appendChild(opt);
            }
            if (active) DOM.mixProfileSelect.value = active.id;
        }

        DOM.mixProfileChips?.forEach((chip) => {
            chip.classList.toggle('active', chip.dataset.mixProfile === state.activeMixProfileId);
        });
        if (DOM.deleteMixProfileBtn) {
            DOM.deleteMixProfileBtn.style.display = (active && !active.builtIn) ? 'inline-flex' : 'none';
        }
        if (DOM.mixBalanceModeTag && active) {
            DOM.mixBalanceModeTag.textContent = active.name.replace(/^[^\wÁÉÍÓÚÑáéíóúñ]+/, '').trim().slice(0, 18);
        }

        const vc = Math.max(35, Math.min(90, Number(state.mixVoiceTargetCenter ?? 70)));
        const sc = Math.max(10, Math.min(85, Number(state.mixSysTargetCenter ?? 28)));
        const vSpan = getMixGuideSpan(vc, 15, 15, 98);
        const sSpan = getMixGuideSpan(sc, 14, 5, 95);

        [DOM.mixVoiceGuideZone, DOM.tabVuGuideZone].forEach((el) => {
            if (!el) return;
            el.style.left = `${vSpan.min}%`;
            el.style.width = `${Math.max(4, vSpan.max - vSpan.min)}%`;
        });
        [DOM.mixSysGuideZone, DOM.systemVuGuideZone].forEach((el) => {
            if (!el) return;
            el.style.left = `${sSpan.min}%`;
            el.style.width = `${Math.max(4, sSpan.max - sSpan.min)}%`;
        });
        if (DOM.mixVoiceGuideText) DOM.mixVoiceGuideText.textContent = vSpan.label;
        if (DOM.mixVoiceTargetBadge) DOM.mixVoiceTargetBadge.textContent = vSpan.label;
        if (DOM.mixVoiceTargetSlider) DOM.mixVoiceTargetSlider.value = String(vc);

        if (DOM.mixSysGuideText) DOM.mixSysGuideText.textContent = sSpan.label;
        if (DOM.mixSysTargetBadge) DOM.mixSysTargetBadge.textContent = sSpan.label;
        if (DOM.mixSysTargetSlider) DOM.mixSysTargetSlider.value = String(sc);
    };
    refreshMixProfileUIFn = syncMixProfileUI;

    const applyAudioMixProfile = (profileId, silent = false) => {
        if (!Array.isArray(state.audioMixProfiles) || state.audioMixProfiles.length === 0) {
            state.audioMixProfiles = loadAudioMixProfiles();
        }
        const profile = state.audioMixProfiles.find(p => p.id === profileId);
        if (!profile) return;

        state.activeMixProfileId = profile.id;
        state.micGain = Number.isFinite(profile.micGain) ? profile.micGain : 100;
        state.micStudioMode = Boolean(profile.micStudioMode);
        state.micLimiterEnabled = profile.micLimiterEnabled !== false;
        state.systemAudioVolume = Number.isFinite(profile.systemAudioVolume) ? profile.systemAudioVolume : 50;
        state.micDuckingEnabled = Boolean(profile.micDuckingEnabled);
        state.micDuckingAmount = Number.isFinite(profile.micDuckingAmount) ? profile.micDuckingAmount : 50;
        state.mixVoiceTargetCenter = Number.isFinite(profile.voiceTargetCenter) ? profile.voiceTargetCenter : 70;
        state.mixSysTargetCenter = Number.isFinite(profile.sysTargetCenter) ? profile.sysTargetCenter : 28;

        applyMicProcessingSettings();
        if (state.systemAudioGain && state.audioCtx) {
            state.systemAudioGain.gain.setTargetAtTime(state.systemAudioVolume / 100, state.audioCtx.currentTime, 0.02);
        }
        syncDockControlsFromState();
        syncMixProfileUI();
        scheduleSaveStudioPrefs();
        if (profile.enableSystemAudio) {
            if (state.isSystemAudioActive) {
                state.userEnabledSystemAudio = true; // keep it on when the desktop scene ends
            } else if (DOM.systemAudioToggle) {
                DOM.systemAudioToggle.checked = true;
                DOM.systemAudioToggle.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
        if (!silent) {
            showToast(`🎛️ Perfil aplicado: ${profile.name}`, 'fa-scale-balanced');
        }
    };

    state.audioMixProfiles = loadAudioMixProfiles();
    syncMixProfileUI();

    DOM.mixProfileChips?.forEach((chip) => {
        chip.addEventListener('click', () => applyAudioMixProfile(chip.dataset.mixProfile));
    });
    DOM.mixProfileSelect?.addEventListener('change', (e) => applyAudioMixProfile(e.target.value));

    DOM.mixVoiceTargetSlider?.addEventListener('input', (e) => {
        state.mixVoiceTargetCenter = parseInt(e.target.value, 10) || 70;
        syncMixProfileUI();
    });
    DOM.mixSysTargetSlider?.addEventListener('input', (e) => {
        state.mixSysTargetCenter = parseInt(e.target.value, 10) || 28;
        syncMixProfileUI();
    });

    DOM.saveMixProfileBtn?.addEventListener('click', () => {
        const profile = state.audioMixProfiles.find(p => p.id === state.activeMixProfileId);
        if (!profile) return;
        profile.micGain = Number(state.micGain ?? 100);
        profile.micStudioMode = Boolean(state.micStudioMode);
        profile.micLimiterEnabled = Boolean(state.micLimiterEnabled);
        profile.systemAudioVolume = Number(state.systemAudioVolume ?? 80);
        profile.micDuckingEnabled = Boolean(state.micDuckingEnabled);
        profile.micDuckingAmount = Number(state.micDuckingAmount ?? 60);
        profile.voiceTargetCenter = Number(state.mixVoiceTargetCenter ?? 70);
        profile.sysTargetCenter = Number(state.mixSysTargetCenter ?? 28);
        saveAudioMixProfiles();
        scheduleSaveStudioPrefs();
        showToast(`💾 Cambios guardados en "${profile.name}"`, 'fa-floppy-disk');
    });

    DOM.addMixProfileBtn?.addEventListener('click', () => {
        const customCount = state.audioMixProfiles.filter(p => !p.builtIn).length + 1;
        const nextName = `⭐ Mi Perfil ${customCount}`;
        const nextId = `custom_mix_${Date.now()}`;
        state.audioMixProfiles.push({
            id: nextId,
            name: nextName,
            builtIn: false,
            micGain: Number(state.micGain ?? 100),
            micStudioMode: Boolean(state.micStudioMode),
            micLimiterEnabled: Boolean(state.micLimiterEnabled),
            systemAudioVolume: Number(state.systemAudioVolume ?? 80),
            micDuckingEnabled: Boolean(state.micDuckingEnabled),
            micDuckingAmount: Number(state.micDuckingAmount ?? 60),
            voiceTargetCenter: Number(state.mixVoiceTargetCenter ?? 70),
            sysTargetCenter: Number(state.mixSysTargetCenter ?? 28)
        });
        state.activeMixProfileId = nextId;
        saveAudioMixProfiles();
        syncMixProfileUI();
        scheduleSaveStudioPrefs();
        showToast(`✅ Nuevo perfil creado: "${nextName}"`, 'fa-plus');
    });

    DOM.deleteMixProfileBtn?.addEventListener('click', () => {
        const idx = state.audioMixProfiles.findIndex(p => p.id === state.activeMixProfileId);
        if (idx === -1 || state.audioMixProfiles[idx].builtIn) return;
        const removed = state.audioMixProfiles.splice(idx, 1)[0];
        state.activeMixProfileId = state.audioMixProfiles[0]?.id || 'voice_lead';
        saveAudioMixProfiles();
        syncMixProfileUI();
        scheduleSaveStudioPrefs();
        showToast(`🗑️ Perfil eliminado: "${removed.name}"`);
    });

    DOM.audioDeviceSelect?.addEventListener('change', async () => {
        showToast('Cambiando micrófono...', 'fa-microphone');
        await setupMicrophone(DOM.audioDeviceSelect.value);
    });

    DOM.noiseCancelToggle?.addEventListener('change', async () => {
        showToast('Actualizando audio...', 'fa-sliders');
        await setupMicrophone(DOM.audioDeviceSelect?.value);
    });

    DOM.micGainSlider?.addEventListener('input', (e) => {
        state.micGain = parseInt(e.target.value, 10);
        if (!Number.isFinite(state.micGain)) state.micGain = 100;
        if (DOM.micGainBadge) DOM.micGainBadge.textContent = `${state.micGain}%`;
        applyMicProcessingSettings();
    });

    DOM.micStudioToggle?.addEventListener('change', (e) => {
        state.micStudioMode = Boolean(e.target.checked);
        applyMicProcessingSettings();
        showToast(
            state.micStudioMode ? '🎙️ Modo Voz Estudio activado (85Hz + Compresor)' : 'Modo Voz Estudio desactivado',
            'fa-podcast'
        );
        scheduleSaveStudioPrefs();
    });

    DOM.micGateToggle?.addEventListener('change', (e) => {
        state.micGateEnabled = Boolean(e.target.checked);
        if (DOM.micGateControls) DOM.micGateControls.style.display = state.micGateEnabled ? 'flex' : 'none';
        applyMicProcessingSettings();
        showToast(state.micGateEnabled ? '🔇 Puerta de Ruido activada' : 'Puerta de Ruido desactivada', 'fa-filter');
        scheduleSaveStudioPrefs();
    });

    DOM.micGateThresholdSlider?.addEventListener('input', (e) => {
        state.micGateThresholdDb = parseInt(e.target.value, 10);
        if (!Number.isFinite(state.micGateThresholdDb)) state.micGateThresholdDb = -45;
        if (DOM.micGateThresholdBadge) DOM.micGateThresholdBadge.textContent = `${state.micGateThresholdDb} dB`;
    });

    DOM.micLimiterToggle?.addEventListener('change', (e) => {
        state.micLimiterEnabled = Boolean(e.target.checked);
        applyMicProcessingSettings();
        showToast(state.micLimiterEnabled ? '🛡️ Limitador Anti-Clip + De-Esser activo' : 'Limitador desactivado', 'fa-shield-halved');
        scheduleSaveStudioPrefs();
    });

    DOM.micMonoToggle?.addEventListener('change', (e) => {
        state.micMono = Boolean(e.target.checked);
        applyMicProcessingSettings();
        showToast(state.micMono ? '🎧 Audio centrado en Mono (L+R)' : 'Audio en modo estándar', 'fa-arrows-to-dot');
        scheduleSaveStudioPrefs();
    });

    DOM.micMonitorToggle?.addEventListener('change', (e) => {
        state.micMonitorEnabled = Boolean(e.target.checked);
        if (DOM.micMonitorControls) DOM.micMonitorControls.style.display = state.micMonitorEnabled ? 'flex' : 'none';
        applyMicProcessingSettings();
        const blockedNow = Boolean(state.isRecording && state.isSystemAudioActive);
        showToast(
            state.micMonitorEnabled
                ? (blockedNow
                    ? '🎧 En pausa mientras grabas con "Audio Externo / PC" activo (evita voz doble)'
                    : (state.isSystemAudioActive
                        ? '🎧 Monitoreo activo (al grabar YouTube/PC se pausará para no duplicar tu voz)'
                        : '🎧 Monitoreo en vivo activo (usa audífonos para evitar eco)'))
                : 'Monitoreo en vivo desactivado',
            'fa-headphones'
        );
        scheduleSaveStudioPrefs();
    });

    DOM.micMonitorVolSlider?.addEventListener('input', (e) => {
        state.micMonitorVolume = parseInt(e.target.value, 10) || 60;
        if (DOM.micMonitorVolBadge) DOM.micMonitorVolBadge.textContent = `${state.micMonitorVolume}%`;
        applyMicProcessingSettings();
    });

    DOM.micDelaySlider?.addEventListener('input', (e) => {
        const ms = parseInt(e.target.value, 10) || 0;
        if (state.isIpCamera) {
            state.phoneMicDelayMs = ms;
            state.phoneMicDelayAuto = false; // a manual value wins over the measured one
        } else {
            state.micDelayMs = ms;
        }
        syncMicDelayUI();
        applyMicProcessingSettings();
        scheduleSaveStudioPrefs();
    });

    DOM.phoneMicDelayAutoToggle?.addEventListener('change', (e) => {
        state.phoneMicDelayAuto = e.target.checked;
        syncMicDelayUI();
        applyMicProcessingSettings();
        scheduleSaveStudioPrefs();
    });

    DOM.phoneForceMjpegToggle?.addEventListener('change', async (e) => {
        state.phoneForceMjpeg = Boolean(e.target.checked);
        syncPhoneCodecUI();
        scheduleSaveStudioPrefs();

        if (state.isIpCamera && state.isCameraRunning && window.electronAPI?.startMobileStream) {
            const url = (state.activeIpCameraUrl || DOM.ipCamUrlInput?.value || '').trim();
            if (!url) return;
            const myConnectSeq = connectIpSeq;
            activeMobileStreamToken = -1;
            phoneH264Player?.reset();
            resetPhoneVideoDelay();
            const wantH264 = await canDecodePhoneH264();
            if (myConnectSeq !== connectIpSeq) return;
            const res = await window.electronAPI.startMobileStream(url, { h264: wantH264 });
            if (myConnectSeq !== connectIpSeq) return;
            if (res?.success) {
                state.mobileCodec = res.codec;
                activeMobileStreamToken = (res.streamToken !== undefined) ? res.streamToken : null;
                syncDirectMobileBridgeMode();
                syncPhoneCodecUI();
                showToast(
                    res.codec === 'h264' ? '📱 Teléfono cambiado a H.264' : '📱 Teléfono en modo compatible (MJPEG)',
                    'fa-mobile-screen'
                );
            } else {
                activeMobileStreamToken = null;
                syncPhoneCodecUI();
                showToast('No se pudo cambiar el flujo del teléfono', 'fa-triangle-exclamation');
            }
        }
    });

    const MIC_EQ_PRESETS = {
        natural: { low: 0, mid: 0, high: 0, label: 'Natural' },
        podcast: { low: 4, mid: -1, high: 3, label: 'Podcast Cálido' },
        radio: { low: 3, mid: 3, high: 4, label: 'Radio / Locución' },
        crystal: { low: -2, mid: 2, high: 5, label: 'Voz Cristalina' }
    };

    const syncMicEqUI = (presetKey = 'custom') => {
        state.micEqPreset = presetKey;
        const fmtDb = (v) => (v > 0 ? `+${v} dB` : `${v} dB`);
        if (DOM.micEqLowSlider) DOM.micEqLowSlider.value = String(state.micEqLow);
        if (DOM.micEqLowBadge) DOM.micEqLowBadge.textContent = fmtDb(state.micEqLow);
        if (DOM.micEqMidSlider) DOM.micEqMidSlider.value = String(state.micEqMid);
        if (DOM.micEqMidBadge) DOM.micEqMidBadge.textContent = fmtDb(state.micEqMid);
        if (DOM.micEqHighSlider) DOM.micEqHighSlider.value = String(state.micEqHigh);
        if (DOM.micEqHighBadge) DOM.micEqHighBadge.textContent = fmtDb(state.micEqHigh);
        DOM.micEqPresetBtns?.forEach((b) => b.classList.toggle('active', b.dataset.eqPreset === state.micEqPreset));
        applyMicProcessingSettings();
        scheduleSaveStudioPrefs();
    };

    DOM.micEqPresetBtns?.forEach((btn) => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.eqPreset || 'natural';
            const preset = MIC_EQ_PRESETS[key] || MIC_EQ_PRESETS.natural;
            state.micEqLow = preset.low;
            state.micEqMid = preset.mid;
            state.micEqHigh = preset.high;
            syncMicEqUI(key);
            showToast(`Ecualizador: ${preset.label}`, 'fa-sliders');
        });
    });

    DOM.micEqLowSlider?.addEventListener('input', (e) => {
        state.micEqLow = parseInt(e.target.value, 10) || 0;
        syncMicEqUI(state.micEqLow === 0 && state.micEqMid === 0 && state.micEqHigh === 0 ? 'natural' : 'custom');
    });
    DOM.micEqMidSlider?.addEventListener('input', (e) => {
        state.micEqMid = parseInt(e.target.value, 10) || 0;
        syncMicEqUI(state.micEqLow === 0 && state.micEqMid === 0 && state.micEqHigh === 0 ? 'natural' : 'custom');
    });
    DOM.micEqHighSlider?.addEventListener('input', (e) => {
        state.micEqHigh = parseInt(e.target.value, 10) || 0;
        syncMicEqUI(state.micEqLow === 0 && state.micEqMid === 0 && state.micEqHigh === 0 ? 'natural' : 'custom');
    });

    DOM.micVoiceFxSelect?.addEventListener('change', (e) => {
        state.micVoiceFx = e.target.value || 'none';
        applyMicProcessingSettings();
        scheduleSaveStudioPrefs();
    });

    DOM.micDuckingToggle?.addEventListener('change', (e) => {
        state.micDuckingEnabled = Boolean(e.target.checked);
        if (DOM.micDuckingControls) DOM.micDuckingControls.style.display = state.micDuckingEnabled ? 'flex' : 'none';
        if (!state.micDuckingEnabled && state.systemAudioGain && state.audioCtx) {
            state.systemAudioGain.gain.setTargetAtTime((Number(state.systemAudioVolume ?? 80) || 0) / 100, state.audioCtx.currentTime, 0.12);
        }
        showToast(
            state.micDuckingEnabled ? '🎙️ Auto-Ducking activo al hablar' : 'Auto-Ducking desactivado',
            'fa-arrow-down-wide-short'
        );
        scheduleSaveStudioPrefs();
    });

    DOM.micDuckingAmountSlider?.addEventListener('input', (e) => {
        state.micDuckingAmount = parseInt(e.target.value, 10) || 65;
        if (DOM.micDuckingAmountBadge) DOM.micDuckingAmountBadge.textContent = `${state.micDuckingAmount}%`;
    });

    DOM.centerStageToggle?.addEventListener('change', (e) => {
        state.centerStageEnabled = Boolean(e.target.checked);
        if (state.centerStageEnabled) {
            if (!state.isFaceDetectorReady && !isFaceDetectorInitializing) {
                initFaceDetector();
            }
            showToast('🎯 Auto-Encuadre IA (Center Stage) activado', 'fa-crosshairs');
        } else {
            state.centerStagePanX = 0;
            state.centerStagePanY = 0;
            showToast('Auto-Encuadre IA desactivado');
        }
        applyTransformToElements();
        scheduleSaveStudioPrefs();
    });

    DOM.recCountdownToggle?.addEventListener('change', (e) => {
        state.recCountdownEnabled = Boolean(e.target.checked);
        showToast(
            state.recCountdownEnabled ? '⏱️ Cuenta regresiva 3 · 2 · 1 · GO activada al grabar' : 'Grabación instantánea (sin cuenta regresiva)',
            'fa-stopwatch'
        );
        scheduleSaveStudioPrefs();
    });

    DOM.studioSoundVolSlider?.addEventListener('input', (e) => {
        state.studioSoundVolume = parseInt(e.target.value, 10);
        if (!Number.isFinite(state.studioSoundVolume)) state.studioSoundVolume = 25;
        if (DOM.studioSoundVolBadge) DOM.studioSoundVolBadge.textContent = `${state.studioSoundVolume}%`;
    });

    DOM.refreshAudioDevicesBtn?.addEventListener('click', async () => {
        showToast('Buscando micrófonos...', 'fa-rotate');
        await populateDevices();
        await setupMicrophone(DOM.audioDeviceSelect?.value);
    });

    // System Audio / External PC Sound Listeners
    DOM.systemAudioToggle?.addEventListener('change', async (e) => {
        state.userEnabledSystemAudio = Boolean(e.target.checked);
        if (e.target.checked) {
            const ok = await startSystemAudioCapture();
            if (!ok) {
                e.target.checked = false;
                state.userEnabledSystemAudio = false;
            }
        } else {
            stopSystemAudioCapture();
            if (DOM.systemAudioControls) DOM.systemAudioControls.style.display = 'none';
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
        if (state.floatingSceneMenuEnabled && window.electronAPI?.sendFloatingSceneMicLevel) {
            window.electronAPI.sendFloatingSceneMicLevel({
                level: 0,
                muted: Boolean(state.isMicMuted),
                active: Boolean(state.micStream && state.audioAnalyser)
            });
        }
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
        updateDisplayMode();
        showToast(state.emojiMaskActive ? `Máscara activa: ${state.selectedEmoji}` : 'Máscara desactivada');
    });

    DOM.quickPrompterBtn?.addEventListener('click', () => {
        setPrompterActive(!state.prompterActive);
    });

    const toggleScreenDrawOverlay = async () => {
        if (!window.electronAPI?.toggleScreenDraw) {
            showToast('La pizarra sobre pantalla solo funciona en la app de escritorio', 'fa-pen-nib');
            return;
        }
        const res = await window.electronAPI.toggleScreenDraw();
        state.screenDrawActive = Boolean(res?.active);
        DOM.quickScreenDrawBtn?.classList.toggle('btn-active-primary', state.screenDrawActive);
        showToast(
            state.screenDrawActive ? '✏️ Pizarra activada (dibuja sobre cualquier app, ESC para salir)' : 'Pizarra cerrada',
            'fa-pen-nib'
        );
    };
    DOM.quickScreenDrawBtn?.addEventListener('click', toggleScreenDrawOverlay);

    // Gallery Drawer Open/Close & Refresh
    const toggleGallery = () => {
        const willOpen = !DOM.galleryDrawer?.classList.contains('active');
        DOM.galleryDrawer?.classList.toggle('active');
        if (willOpen) {
            renderGallery();
            syncGalleryFromDisk({ silent: true });
        } else {
            clearGalleryGridMedia();
        }
    };
    DOM.toggleGalleryBtn?.addEventListener('click', toggleGallery);
    DOM.quickGalleryBtn?.addEventListener('click', toggleGallery);
    DOM.closeGalleryBtn?.addEventListener('click', toggleGallery);
    DOM.galleryRefreshBtn?.addEventListener('click', () => syncGalleryFromDisk({ silent: false }));
    DOM.galleryRepairAllBtn?.addEventListener('click', repairAllBrokenGalleryVideos);
    DOM.clearGalleryBtn?.addEventListener('click', clearGallery);
    DOM.closeGalleryPreviewBtn?.addEventListener('click', closeGalleryPreviewModal);
    DOM.galleryPreviewModal?.addEventListener('click', (e) => {
        if (e.target === DOM.galleryPreviewModal) closeGalleryPreviewModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && DOM.galleryPreviewModal?.classList.contains('active')) {
            closeGalleryPreviewModal();
        }
    });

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

    // EdmaCam PRO Output Source Switcher (Solo Cámara / Pantalla)
    DOM.streamSourceCameraBtn?.addEventListener('click', () => setOutputSource('camera'));
    DOM.streamSourceScreenBtn?.addEventListener('click', () => setOutputSource('screen'));
    DOM.streamOutTopBadge?.addEventListener('click', async () => {
        const info = await refreshOutputDriverStatus();
        const hasAnyDriver = info
            ? Boolean(info.anyDriverReady || info.directShowInstalled || info.mfInstalled || info.universalReady)
            : (state.anyDriverReady !== false);

        if (info && !hasAnyDriver) {
            await installOutputDriver();
            return;
        }

        state.outputStreamEnabled = !state.outputStreamEnabled;
        try { localStorage.setItem('edmacam_output_enabled', String(state.outputStreamEnabled)); } catch (_) {}

        if (state.outputStreamEnabled) {
            state.streamBridgeError = '';
            updateOutputStreamUI(state.isOutputStreamRunning);
            if (!state.isOutputStreamRunning) {
                startOutputStreamBridge();
            }
        } else {
            if (outputReconnectTimeout) {
                clearTimeout(outputReconnectTimeout);
                outputReconnectTimeout = null;
            }
            if (state.outputWs && state.outputWs.readyState === WebSocket.OPEN) {
                try { state.outputWs.send('standby'); } catch (_) {}
            }
            updateOutputStreamUI(state.isOutputStreamRunning);
        }

        updateDisplayMode();
        syncDirectMobileBridgeMode();
        showToast(
            state.outputStreamEnabled
                ? '🎥 Salida universal "edmacam PRO" activada (30 FPS)'
                : '⏸️ Salida "edmacam PRO" pausada (modo bajo consumo CPU)',
            state.outputStreamEnabled ? 'fa-circle-check' : 'fa-circle-pause'
        );
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable) return;

        if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key >= '1' && e.key <= '9') {
            const sceneIdx = parseInt(e.key, 10) - 1;
            const targetScene = state.scenes[sceneIdx];
            if (targetScene) {
                e.preventDefault();
                switchToScene(targetScene.id);
                return;
            }
        }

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
                setPrompterActive(!state.prompterActive);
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
            case 'd':
                e.preventDefault();
                DOM.quickScreenDrawBtn?.click();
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
            saveCameraPipStyle(getPipStyleTargetCameraId(), {
                pipPosition: 'custom',
                pipCustomPos: { normX: pos.normX, normY: pos.normY }
            });
            scheduleSaveStudioPrefs();
        });

        window.electronAPI.onExtraPipPositionChanged?.((data) => {
            if (!data || !data.id) return;
            const idx = parseInt(String(data.id).replace('extra_', ''), 10);
            if (!Number.isFinite(idx) || !state.activeExtraCameras[idx]) return;
            state.activeExtraCameras[idx].position = 'custom';
            state.activeExtraCameras[idx].customPos = { normX: data.normX, normY: data.normY };
            saveCameraPipStyle(state.activeExtraCameras[idx].deviceId, {
                pipPosition: 'custom',
                pipCustomPos: { normX: data.normX, normY: data.normY }
            });
            scheduleSaveStudioPrefs();
        });

        window.electronAPI.onPipSizeAndPosChanged?.((data) => {
            if (!data) return;
            const patch = {};
            if (typeof data.pipSize === 'number') {
                state.pipSize = data.pipSize;
                patch.pipSize = data.pipSize;
                const roundedPct = Math.round(data.pipSize);
                if (DOM.pipSizeSlider) DOM.pipSizeSlider.value = String(roundedPct);
                if (DOM.pipSizeBadge) DOM.pipSizeBadge.textContent = `${roundedPct}%`;
            }
            if (typeof data.normX === 'number' && typeof data.normY === 'number') {
                state.pipCustomPos = { normX: data.normX, normY: data.normY };
                state.pipPosition = 'custom';
                patch.pipPosition = 'custom';
                patch.pipCustomPos = { normX: data.normX, normY: data.normY };
                if (DOM.pipPositionSelect) DOM.pipPositionSelect.value = 'custom';
            }
            saveCameraPipStyle(getPipStyleTargetCameraId(), patch);
            scheduleSaveStudioPrefs();
        });

        window.electronAPI.onPipStopRecording?.(() => {
            if (state.isRecording) stopRecording();
        });

        window.electronAPI.onPipTogglePauseRecording?.(() => {
            togglePauseRecording();
        });

        window.electronAPI.onSceneMenuSelect?.((sceneId) => {
            if (sceneId) switchToScene(sceneId);
        });

        window.electronAPI.onSceneMenuClosed?.(() => {
            setFloatingSceneMenuEnabled(false, true);
        });

        window.electronAPI.onSceneMenuStartRecording?.(() => {
            if (!state.isRecording) startRecording();
        });

        window.electronAPI.onSceneMenuToggleMicMute?.(() => {
            toggleMicMute();
        });

        window.electronAPI.onSceneMenuToggleSystemAudio?.(() => {
            if (!DOM.systemAudioToggle) return;
            const currentlyOn = Boolean(state.isSystemAudioActive || DOM.systemAudioToggle.checked);
            DOM.systemAudioToggle.checked = !currentlyOn;
            DOM.systemAudioToggle.dispatchEvent(new Event('change', { bubbles: true }));
        });

        window.electronAPI.onScreenCropUpdated?.((rect) => {
            if (!rect) return;
            state.screenCrop = sanitizeScreenCrop(rect);
            syncDockControlsFromState();
            updateDisplayMode();
            scheduleSaveStudioPrefs();
        });

        window.electronAPI.onScreenCropOpenRequested?.(() => {
            window.electronAPI.openScreenCropOverlay?.(sanitizeScreenCrop(state.screenCrop));
        });

        window.electronAPI.onFloatingPrompterAction?.((action) => {
            if (!action || !action.type) return;
            if (action.type === 'togglePlay') {
                setPrompterPlaying(!state.prompterPlaying);
            } else if (action.type === 'restart') {
                restartPrompter();
            } else if (action.type === 'toggleMirror') {
                togglePrompterMirror(true);
            } else if (action.type === 'close') {
                setPrompterActive(false);
                scheduleSaveStudioPrefs();
            } else if (action.type === 'finished') {
                setPrompterPlaying(false, 'FINALIZADO');
            }
        });

        window.electronAPI.onScreenDrawClosed?.(() => {
            state.screenDrawActive = false;
            DOM.quickScreenDrawBtn?.classList.remove('btn-active-primary');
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
                cancelNextMasterRender();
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

    // Auto-persist changes across all Dock sections & Studio Action Bar
    const dockContent = document.querySelector('.dock-content');
    if (dockContent) {
        dockContent.addEventListener('input', () => { state.visualStateRev++; scheduleSaveStudioPrefs(); });
        dockContent.addEventListener('change', () => { state.visualStateRev++; scheduleSaveStudioPrefs(); });
        dockContent.addEventListener('click', (e) => {
            if (e.target.closest('button')) {
                state.visualStateRev++;
                scheduleSaveStudioPrefs();
            }
        });
    }
    const actionBar = document.querySelector('.studio-action-bar');
    if (actionBar) {
        actionBar.addEventListener('click', (e) => {
            if (e.target.closest('button')) {
                state.visualStateRev++;
                scheduleSaveStudioPrefs();
            }
        });
    }
    window.addEventListener('beforeunload', () => {
        saveScenesToStorage();
        saveStudioPrefsToStorage();
    });
}

// ==================== APP BOOTSTRAP ====================
async function initApp() {
    console.log('🚀 Initializing EdmaCam Pro 3.0...');
    cacheDOMElements();
    setupEventListeners();
    await initSceneController();
    setTheme(state.theme, false);
    await initStorageSystem();
    initTeleprompter();

    // Auto-initialize audio system and microphone (respecting saved choice if present)
    try {
        await setupMicrophone(state.hasSavedAudioPref ? state.preferredAudioDeviceId : undefined);
    } catch (e) {
        console.warn('Initial setupMicrophone:', e);
    }

    await populateDevices();
    updateSystemStatus('STANDBY', false);

    // Initialize AI models lazily only when active features require them (zero idle CPU on launch)
    if (state.bgMode !== 'none' && state.bgMode !== 'chroma') {
        initMediaPipeSegmentation();
    }
    if (state.emojiMaskActive || state.centerStageEnabled) {
        initFaceDetector();
    }

    // Auto-start stream output bridge as 'edmacam PRO' (unless user left output paused)
    refreshOutputDriverStatus();
    if (state.outputStreamEnabled !== false) {
        startOutputStreamBridge();
    } else {
        updateOutputStreamUI(false);
    }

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
