# Changelog - EdmaCam Pro 3.7.4

## 📱 Teléfono como cámara (USB / Wi-Fi)
- **Interruptor H.264 / MJPEG (`Modo compatible teléfono (MJPEG)`):** permite cambiar en vivo entre H.264 y MJPEG desde la pestaña **Cámara** y ver el códec activo.
- **USB real sin salto a Wi-Fi:** la URL activa se guarda en `state.activeIpCameraUrl` para que cambiar de códec, resolución o guardar escenas no se desvíe a la IP Wi-Fi. `onPhoneDiscovered` ya no sobrescribe el campo cuando ya hay una cámara conectada o seleccionada.
- **ADB por cable físico:** el puente USB filtra dispositivos ADB inalámbricos (`:` / `_adb-tls-connect`) y dirige `adb forward` / `am start` con `-s <serial>`.

## ⚡ Estabilidad de transmisión, grabación y miniatura
- **Sin bloqueo GPU→CPU en H.264:** eliminado `mjpegCtx.getImageData(0, 0, 1, 1)` cada 3 cuadros.
- **`phoneH264.js`:** reducido `MAX_BACKLOG_MS` de `1000` a `250 ms` y reemplazados los timestamps fijos de `1 ms` por timestamps monotónicos reales en microsegundos.
- **Grabación sincronizada:** restaurado `captureStream(captureFps)` para mantener el ritmo de video alineado con el audio.
- **Blur/recorte con cámara IP:** restaurado el límite de `28 ms` en `updateFastBlurCanvas()` y `updatePersonCutout()`.
- **Prioridad de procesos:** eliminada la elevación continua a `PRIORITY_HIGH` sobre todos los procesos de Chromium en `main.js`.
- **Miniatura fluida en iconos ocultos y barra:** restaurada la codificación `toBlob('image/webp')` (`0.85` / `0.68`, `40 ms` en vivo / `50 ms` grabando) y decodificación `image/webp` en `pip.html` (eliminado el Worker JPEG).

## 🎬 Escenas y selector de cámaras
- **Cambio de escenas restaurado a `3.7.1`** con corrección para que **Cámara Full** no se congele en la miniatura cuando el teléfono está activo con **Salida Pausada**.
- **Editar Escena estricto:** *Guardar y Aplicar* aplica exactamente lo configurado en el modal (`skipCarryover: true`) sin arrastrar efectos previos.
- **Selector de cámaras sin cambios automáticos:** filtra cámaras IP/USB que no están disponibles (expiración de `10 s` para Wi-Fi, sin registrar URLs muertas desde escenas o fallos de conexión) y evita que `onPhoneDiscovered`, `populateDevices()` o escenas con cámara ausente sustituyan la cámara elegida.

## 🔊 Menú flotante de escenas
- **Control rápido de sonido del PC:** tocar el indicador de sonido del PC (`#pcMeter`) activa o desactiva la captura de audio del sistema (videos/YouTube) sin cortar la pista compartida de pantalla al apagar y volver a encender.
- Ajustado el ancho del medidor de micrófono (`48 px`) y de la barra flotante (`545 px` comprimido / `820–960 px` expandido).

---

**Fecha**: 29 de diciembre de 2026  
**Versión**: 3.7.4
