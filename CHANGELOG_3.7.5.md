# Changelog — EdmaCam Pro 3.7.5

## Selector de cámara principal en Editar Escena
- **Corrección de reversión automática:** el evento `change` de `Cámara Principal de la Escena` (`sceneEdPrimaryCamSelect`) ahora actualiza inmediatamente `sceneEditorDraftConfig.primaryCameraId`.
- **Sin reconstruir el menú durante anuncios UDP:** `onPhoneDiscovered` invoca `populateSceneEditorCameraControls({ onlyIfChanged: true })`, evitando cerrar el desplegable o reiniciar las cámaras adicionales cuando la lista de cámaras no cambió.
- **Apertura y guardado coherentes:** `openSceneEditorModal()` fuerza la sincronización con la escena abierta y `applySceneConfig()` actualiza la cámara seleccionada incluso si estaba detenida al guardar/aplicar.

## Personalización completa de miniatura por cámara
- **Perfil persistente por cámara (`state.cameraPipStyles`):** cada cámara recuerda de forma independiente `pipShape` (incluido Vertical 9:16), `pipSize`, `pipPosition` / `pipCustomPos`, `pipBorderMode`, `pipBorderColor`, `pipBorderWidth`, `pipVoiceReactive` y `pipVoiceStyle`.
- **Paridad con Overlays en Editar Escena:** agregados controles de color del borde y grosor del borde para la cámara principal, además de color, grosor, posición libre, reacción al micrófono y efecto visual al hablar para cada cámara adicional en Multi-Cámara.
- **Reacción al micrófono independiente:** `renderMasterLoop`, `syncFloatingPipState` y `sendPipVoiceDataIfNeeded()` ahora respetan la configuración de voz de cada cámara adicional.
- **Sin sobrescrituras accidentales:** `sceneEdDirtyPipFields` solo persiste en la cámara destino los campos de miniatura modificados en el modal.

## Aislamiento USB vs Wi-Fi y prevención de congelamientos
- **Token de sesión IPC (`streamToken`) y secuencia (`connectIpSeq`):** descarta paquetes H.264/JPEG atrasados tras cambiar o detener la cámara, y emite `mobile:codec` antes del primer cuadro para conservar el primer keyframe.
- **Watchdogs anti-congelamiento:**
  - En H.264, ignora heartbeats al medir inactividad, solicita keyframe tras `2 s` sin video, corta y cambia automáticamente a MJPEG tras `4.5 s` o 2 fallos seguidos de reconexión, y añade `reconnectKeyTimer`.
  - En MJPEG directo, reconecta limpiamente tras `4.5 s` sin frames.
- **Deduplicación USB/Wi-Fi en Multi-Cámara:** `mobile:setupUsbBridge` devuelve `apkInfo.wifiIp` incluso en el reintento, y `syncExtraCameraStreams()` omite abrir una segunda conexión Wi-Fi hacia el mismo teléfono ya conectado por USB.

## Menú flotante de escenas y Resplandor / Borde Neón
- **Menú flotante solo fuera del panel:** `syncFloatingSceneMenuWindow()` ahora solo muestra el menú flotante cuando está activado y EdmaCam está minimizado o en los iconos ocultos de la bandeja.
- **Resplandor / Borde Neón:** eliminada la propagación `carryGlowEffect` entre escenas y añadido `syncGlowControlsAvailability()`, que apaga, deshabilita y atenúa la tarjeta en `Cámara Natural` (`bgMode === 'none'`), evitando además trabajo extra en `needsPipCleanBuffer`.

## Notas
- La app móvil (`mobile_app/`, APK `v1.7.1` Build 9) no se modificó en esta versión.
- Las versiones anteriores en `instalable PC/3.7.3/` y `instalable PC/3.7.4/` se mantienen intactas.
