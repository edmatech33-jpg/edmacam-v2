'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const mainJs = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const bridgePy = fs.readFileSync(path.join(root, 'edmacam_stream_bridge.py'), 'utf8');
const stylesCss = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const sceneMenuHtml = fs.readFileSync(path.join(root, 'scene_menu.html'), 'utf8');

// 1. Hardware passthrough must remain decoupled from output stream and recording flags
assert.ok(
    appJs.includes('function needsCanvasStageDisplay()'),
    'Missing needsCanvasStageDisplay()'
);
assert.ok(
    appJs.includes('const canHardwareBypass = Boolean(!needsCanvasStageDisplay());'),
    'updateDisplayMode must keep hardware bypass decoupled from bridge/recording'
);

// 2. rVFC sensor sync and anti-jitter threshold (< 10.5ms, never >= 15ms)
assert.ok(
    appJs.includes('renderMasterLoop(true);'),
    'onFrame rVFC must drive renderMasterLoop(true) directly on new frames'
);
assert.ok(
    !appJs.includes('lastMasterRenderTime || 0) < 15'),
    '60Hz VSync threshold must stay below 11ms to avoid dropping 60Hz frames to 30 FPS'
);

// 3. Dedicated output720Canvas bridge dispatch (never calling .toBlob directly on DOM.outputCanvas)
assert.ok(
    appJs.includes('function dispatchBridgeFrame(') && appJs.includes('output720Canvas.toBlob('),
    'Bridge dispatch must encode via dedicated offscreen output720Canvas'
);

// 4. Recording deduplication & pause guard in bypass mode
assert.ok(
    appJs.includes('state.isRecording && !state.isRecordingPaused') &&
    appJs.includes('lastRecordedCamSeq !== state.cameraFrameSeq'),
    'Recording in bypass mode must skip duplicate frames and respect pause'
);
const continuousBlockMatch = appJs.match(/const hasContinuousRedraw = Boolean\(([\s\S]*?)\);/);
assert.ok(continuousBlockMatch, 'hasContinuousRedraw block must exist');
assert.ok(
    !continuousBlockMatch[1].includes('isRecording'),
    'state.isRecording must NOT be inside hasContinuousRedraw (causes recording lag)'
);

// 5. Python stream bridge must keep RGB @ 30 FPS
assert.ok(
    bridgePy.includes('fps = 30') && bridgePy.includes('PixelFormat.RGB'),
    'edmacam_stream_bridge.py must keep 30 FPS and PixelFormat.RGB'
);

// 6. MP4 faststart remuxer packaged and wired
assert.ok(
    Array.isArray(pkgJson.build?.files) && pkgJson.build.files.includes('mp4Remuxer.js'),
    'package.json build.files must include mp4Remuxer.js'
);
assert.ok(
    mainJs.includes('finalizeRecordedVideoFile'),
    'main.js must invoke finalizeRecordedVideoFile'
);

// 7. Gallery grid must never compress cards when scrolling
assert.ok(
    /\.drawer-grid\s*\{[\s\S]*?min-height:\s*0;[\s\S]*?grid-auto-rows:\s*max-content;/m.test(stylesCss),
    '.drawer-grid must include min-height: 0 and grid-auto-rows: max-content'
);

// 8. Floating scene menu collapsible controls present
assert.ok(
    sceneMenuHtml.includes('collapseMenuBtn') && mainJs.includes("ipcMain.on('sceneMenu:toggleCollapse'"),
    'Floating scene menu must support collapsible compact mode'
);

// 9. Fast screen capture without window thumbnail enumeration or background cache leak
assert.ok(
    mainJs.includes("thumbnailSize: { width: 0, height: 0 }") &&
    mainJs.includes("types: ['screen']"),
    'setDisplayMediaRequestHandler must request screen sources with zero-size thumbnails'
);
assert.ok(
    !appJs.includes('warmScreenStream') && appJs.includes('userEnabledSystemAudio'),
    'Must not retain hidden background screen-capture cache when returning to camera scenes'
);

// 10. Single-frame timer guard (prevent rAF multiplication from rVFC) & open-window recording UI offload
const schedMatch = appJs.match(/function scheduleNextMasterRender\(\)\s*\{([\s\S]*?)\n\}/);
assert.ok(
    schedMatch &&
    schedMatch[1].includes('cancelAnimationFrame(state.animFrameId)') &&
    schedMatch[1].includes('clearTimeout(state.animFrameId)'),
    'scheduleNextMasterRender must cancel prior animFrameId to prevent exponential rAF multiplication'
);
assert.ok(
    appJs.includes("document.body.classList.add('is-recording')") &&
    stylesCss.includes('body.is-recording .top-bar'),
    'Open window during recording must disable backdrop-filter blur and heavy CSS animations'
);

console.log('ALL PERFORMANCE & UI INVARIANTS PASSED');
