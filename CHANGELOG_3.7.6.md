# Changelog — EdmaCam Pro 3.7.6

## Optimización del manejo de video al grabar
- **Sin doble render en Solo Cámara / Pistas Aparte:** `updateRecordingCanvasFrame(isCameraOnly, prebuiltCleanBuffer)` ahora reutiliza el `cleanCameraBuffer` ya calculado en `renderMasterLoop()`, `launchRecordingSegment()` y `startRecording()`.
- **Sin copias redundantes de `recordingCanvas`:** cuando no hay pantalla ni animación continua (`!hasContinuousRedraw`), solo copia cuando llega un cuadro nuevo o cambia el estado visual; en modos continuos alinea la cadencia a `33 ms` (30 FPS) / `20 ms`.
- **Chunks más ligeros y uniformes:** `MediaRecorder.start(1000)` en lugar de `2500` ms para suavizar las escrituras IPC/disco y evitar tirones periódicos.
- **Límite estable de `30 FPS` en grabación exigente:** `captureFps = 30` con cámara del teléfono (`isIpCamera`), miniatura PiP, Multi-Cámara, pantalla compartida, efectos de fondo, `Pistas Aparte` o `1080p+` (mantiene `60 FPS` solo en webcam local `720p/480p` sin capas).
- **Menor carga del puente `edmacam PRO` durante grabación:** intervalo JPEG de `60 ms` aumentado a `100 ms` (~10 FPS) mientras grabas.

## Incluye todos los cambios de 3.7.5
- Selector de cámara principal en **Editar Escena** sin reversión por anuncios UDP.
- Perfil completo e independiente de miniatura por cámara (Overlays y Multi-Cámara).
- Aislamiento USB vs Wi-Fi con `streamToken`, watchdogs anti-congelamiento y fallback automático a MJPEG.
- Menú flotante de escenas visible solo al minimizar o enviar a iconos ocultos.
- Control real de **Resplandor / Borde Neón** (apagado y deshabilitado en `Cámara Natural`).

## Notas
- La app móvil (`mobile_app/`, APK `v1.7.1` Build 9) no se modificó en esta versión.
- Las versiones anteriores en `instalable PC/3.7.3/`, `instalable PC/3.7.4/` y `instalable PC/3.7.5/` se mantienen intactas.
