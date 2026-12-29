# 📱 Historial de Versiones - EdmaCam Mobile APK

### 🚀 v1.7.1 (Build 9) - Menos congelamientos por Wi-Fi (Actual)
* **Pausas breves del Wi-Fi:** los cuadros pendientes se guardan hasta 1,5 s y se envían al volver la red. Antes se descartaban a los 0,2 s y la imagen podía quedar quieta hasta 2 s más.
* **Cuadro completo:** si hay que descartar, se vuelve a pedir hasta que llegue.
* **Wi-Fi de baja latencia** en Android 10 o superior, con la app en pantalla.

---

### 🚀 v1.7.0 (Build 8) - Video H.264 por hardware
* **`/h264`:** mientras EdmaCam Pro está conectado, la cámara escribe directo en el codificador H.264 del teléfono. A 1080p y 4K va a 30 FPS. Si el teléfono no puede codificar ese tamaño, vuelve solo a JPEG (`/video`).
* **Red lenta:** si el PC no alcanza a recibir, se descartan cuadros viejos y baja el bitrate; luego se recupera poco a poco.
* **Sincronía de voz:** cada cuadro lleva su hora de captura (`X-Capture-Us` en JPEG) y `/clock` permite al PC calcular el retraso real.
* **Límite conocido:** mientras un PC usa H.264, la imagen de la consola web y de `/video` no se actualiza.

---

### 🚀 v1.6.0 (Build 7) - 4K Ultra HD & Motor Camera2
* **Soporte Real hasta 4K UHD (`3840×2160` @ 30 FPS):**
  * Migración del motor de captura a **Android `Camera2` API** nativo (`ImageReader YUV_420_888`), desbloqueando resoluciones 4K que la API anterior limitaba a 1080p en la mayoría de teléfonos.
  * Ciclo de resolución ampliado en el dock móvil: **`720p` → `1080p` → `4K` (`3840×2160`) → `480p`**, con respaldo automático si una lente secundaria no soporta 4K.
  * Nuevo botón **🎥 4K UHD** en la consola web remota (`http://IP:8080/`) y soporte de control remoto desde EdmaCam Pro PC (`/control?quality=2160`).
  * Conversión `YUV_420_888 → NV21` sin asignaciones por cuadro (buffers reutilizables) y búfer TCP de envío ampliado a `256 KB` en `StreamServer` para fluidez en tramas JPEG 4K.

---

### 🚀 v1.5.0 (Build 6) - Studio Glass Edition
* **Rediseño Visual Obsidian Glassmorphism (Familiar a EdmaCam Pro PC):**
  * Nueva paleta oscura (`#07090E`), tarjetas esmeriladas con bordes especulares, insignia degradada (`EDMACAM MOBILE v1.5`), píldora de estado en vivo y barra flotante inferior.
  * Iconografía vectorial nativa nítida y visor de cámara centrado con relación de aspecto real sin estiramiento.
* **Estado Dual USB / Wi-Fi en Vivo y Copia con 1 Toque:**
  * Tarjetas dedicadas para conexión por **Cable USB** (`localhost:8080/video`) y **Wi-Fi / IP** con detección en tiempo real (ignorando IPs celulares 4G/5G cuando el Wi-Fi está apagado) y toque para copiar URL.
  * Botones rápidos para refrescar red/beacon (`↻`) y ocultar HUD para vista limpia.
* **Controles Profesionales de Cámara y Encuadre:**
  * **Rotación Real del Stream (`0° / 90° / 180° / 270°`) y Espejo Horizontal** integrados sobre buffers NV21.
  * **Toque para Enfocar (Tap-to-Focus)** con retícula animada y **Zoom por Gestos (Pinch) o Chips (`1x`, `1.5x`, `2x`)**.
  * Control de **Exposición (`EV`)**, **Calidad JPEG (`Fluido 50%` / `Balance 70%` / `Nítido 85%`)** y **Guía de Regla de Tercios (3×3)**.
  * Telemetría de batería en tiempo real (`%`) y modo **Ahorro OLED** con estado en vivo en pantalla negra.
* **Rendimiento Zero-GC y Estabilidad de Red:**
  * Pool de buffers de cámara (`setPreviewCallbackWithBuffer`) y selección automática del rango máximo de FPS.
  * Bloqueos `PARTIAL_WAKE_LOCK` + `WIFI_MODE_FULL_HIGH_PERF` y consola web remota renovada en `http://IP:8080/`.

---

### 🌟 v1.3.0 (Build 4)
* **Conexión Automática Zero-Config (Protocolo UDP Beacon):**
  * La aplicación emite una señal de presencia en la red local.
  * EdmaCam Pro en la computadora detecta automáticamente el celular y lo conecta a la pantalla sin intervención del usuario (sin escribir IPs ni presionar botones).
* **Etiqueta de versión visual:**
  * Indicador visible en la barra superior de la pantalla del celular (`v1.3.0`).
* **Auto-corrección de URLs:**
  * El programa en PC autocompleta el puerto `:8080` y la ruta `/video` automáticamente.

---

### ⚡ v1.2.0 (Build 3)
* **Motor de Transmisión Zero-Lag:**
  * Compresión JPEG optimizada al 65% (reduce el peso de los datos en un 50% para Wi-Fi).
  * Hilo dedicado en segundo plano para no saturar el hilo de la cámara.
  * Descarte inteligente de fotogramas atrasados para eliminar la acumulación de retraso.
* **Buffer de red ultra-reducido (16 KB):**
  * Previene el estancamiento de paquetes en el buffer TCP del sistema operativo.

---

### 🛠️ v1.1.0 (Build 2)
* **Corrección de flujo de video:**
  * Estandarización de delimitadores multipart MIME RFC 2046 (`boundary=jpgboundary`).
  * Flujo continuo con `setPreviewCallback`.

---

### 🚀 v1.0.0 (Build 1)
* **Lanzamiento base de la aplicación:**
  * Servidor HTTP/MJPEG integrado en puerto 8080.
  * Selector de cámara frontal y trasera.
  * Control de linterna/flash y resoluciones (720p, 1080p, 480p).
  * Modo dimmer de ahorro de pantalla y batería.

