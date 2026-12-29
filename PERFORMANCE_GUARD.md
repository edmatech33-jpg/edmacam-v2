# 🔒 Reglas Permanentes de Rendimiento Zero-Lag (`v3.6.0+`)

Este documento y el script de verificación [tests/verify_invariants.js](tests/verify_invariants.js) protegen la configuración que eliminó el lag de cámara, el retraso al grabar MP4 y el alto consumo de CPU.

## Invariantes Obligatorias (NO revertir en futuras mejoras)

1. **Passthrough directo por hardware (`needsCanvasStageDisplay` en `app.js`):**
   * `<video id="webcamVideo">` debe permanecer visible en primer plano (`currentDisplayMode === 'bypass'`) incluso cuando `isOutputStreamRunning` (`Transmitiendo` a `edmacam PRO`) o `isRecording` (grabación MP4) estén activos, salvo que haya capas que requieran lienzo (`isIpCamera`, `bgMode !== 'none'`, `emojiMaskActive`, `cameraPipActive`, `isMultiCamActive()`, `isScreenSharing`, `lowerThirdsActive`, `watermarkActive`, `vignette > 0`).
   * Los filtros CSS (`brightness`, `contrast`, `saturation`, `temperature`, `beautyLevel`, `LUT`) y transformaciones (`zoom`, `flipH`, `flipV`, `rotation`) se aplican directo por GPU sobre `#webcamVideo`.

2. **Sincronización con el sensor (`requestVideoFrameCallback` en `startRealFpsTracker`):**
   * `onFrame` incrementa `state.cameraFrameSeq` y dispara `renderMasterLoop(true)` en microtarea cuando `currentDisplayMode === 'running'` o `state.isRecording`, evitando esperas de hasta `16.6 ms` respecto a `requestAnimationFrame`.
   * El limitador de alta frecuencia usa umbral `< 10.5 ms` (nunca `>= 15 ms`, que corta monitores de 60 Hz a 30 FPS).

3. **Grabación MP4 sin tirones (`startRecording` y `renderMasterLoop` en `app.js`):**
   * `state.isRecording` **NO** debe incluirse dentro de `hasContinuousRedraw`.
   * En modo `bypass`, `recordingCanvas` solo se actualiza cuando `lastRecordedCamSeq !== cameraFrameSeq` o cambia `visualStateRev`, y nunca mientras `isRecordingPaused === true`.
   * `captureFps` se mantiene en `30 FPS` para 1080p/4K, pantalla compartida o fondos virtuales, con `imageSmoothingQuality = 'low'` en lienzos de grabación y timeslice `2500 ms`.
   * `mp4Remuxer.js` finaliza cada MP4 fragmentado en `progressive faststart` para que Windows 11 muestre duración y permita adelantar/atrasar.

4. **Puente externo `edmacam PRO` ligero (`dispatchBridgeFrame` + `edmacam_stream_bridge.py`):**
   * Nunca llamar `.toBlob()` directo sobre `DOM.outputCanvas`; siempre renderizar antes en `output720Canvas` (`1280×720`, JPEG `0.65`) a máximo `33 ms` (30 FPS) en vivo y `66 ms` (15 FPS) grabando, omitiendo cuadros repetidos.
   * `edmacam_stream_bridge.py` utiliza `fps = 30` y `pyvirtualcam.PixelFormat.RGB` para evitar conversión software `RGB → RGBA` por cuadro en Python.
   * Hacer clic en `#streamOutTopBadge` alterna `outputStreamEnabled` (`Transmitiendo` ↔ `Salida Pausada`) para consumo 0 % del puente cuando no se usa salida externa.

5. **IA bajo demanda y UI eficiente:**
   * `SelfieSegmentation` y `FaceDetection` se cargan de forma diferida solo cuando se activan fondos virtuales/desenfoque o máscara facial (`320×180`), y saltan cuadros repetidos (`lastAiCameraSeq`).
   * La máscara busca la cara en un recorte de `192×192` alrededor de ella (`faceTracker.js`), como máximo cada `28 ms` y dejando libre al menos el 60 % del tiempo (`getFaceAiDelay`).
   * Nunca cancelar con `clearTimeout` un identificador de `requestAnimationFrame` ni al revés: los números coinciden y se detiene un temporizador ajeno. Usar `cancelNextMasterRender()` y `cancelNextStreamLoop()`.
   * La galería (`.drawer-grid`) mantiene `min-height: 0` y `grid-auto-rows: max-content` con scrollbar visible para no comprimir tarjetas cuando hay muchas grabaciones.

6. **Cambio rápido entre escenas sin caché en segundo plano (`main.js` y `app.js`):**
   * `setDisplayMediaRequestHandler` en `main.js` solicita `desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })` (sin enumerar ni capturar miniaturas de todas las ventanas de Windows, evitando bloqueos de ~2–5 s).
   * Al volver a una escena de solo cámara (`!wantScreen`), `toggleScreenShare` detiene por completo `screenStream` y `systemAudio` (salvo que `userEnabledSystemAudio === true`), evitando capturas ocultas en segundo plano que causen lag en el video.
   * `scheduleNextMasterRender()` cancela cualquier `animFrameId` previo antes de programar el siguiente `requestAnimationFrame`/`setTimeout` para evitar multiplicación de bucles desde `rVFC` cuando la ventana está abierta.
   * Mientras `state.isRecording` está activo, `body.is-recording` desactiva `backdrop-filter: blur(...)` y animaciones CSS continuas (`box-shadow`) en la interfaz para evitar lag en el compositor al abrir la ventana durante una grabación.

## Comprobación rápida antes de compilar o subir cambios
```bash
node tests/verify_invariants.js
```
