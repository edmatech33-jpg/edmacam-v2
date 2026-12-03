# 📝 Historial de Cambios - EdmaCam Pro

## 📱 Suite Móvil - EdmaCam Mobile APK v1.5.0 (Build 6) (Actual)
* **Rediseño Visual Obsidian Glassmorphism (Familiar a EdmaCam Pro PC):**
  * Tarjetas redondeadas oscuras (`#07090E` / `#0C101A`), insignia degradada Indigo/Púrpura, píldora de estado en vivo, iconografía vectorial nítida y visor de cámara sin distorsión de aspecto.
* **Detección USB / Wi-Fi en Vivo + Copia Rápida:**
  * Tarjetas separadas con estado en tiempo real para **USB** (`localhost:8080/video`) y **Wi-Fi** (`192.168.X.X:8080/video`), filtrando interfaces celulares 4G/5G cuando no hay Wi-Fi, más botones de refresco de red y vista limpia.
* **Controles Pro de Cámara y Transmisión:**
  * Rotación real del stream (`0° / 90° / 180° / 270°`) y modo Espejo en buffers NV21.
  * Toque para enfocar con retícula animada, Zoom por pellizco o chips (`1x`, `1.5x`, `2x`), Compensación de Exposición (`EV`), Calidad JPEG (`50% / 70% / 85%`), Guía 3×3 y Modo Ahorro OLED con telemetría en vivo.
  * Pool de buffers `setPreviewCallbackWithBuffer` (zero-GC), `WakeLock` + `WifiLock High-Perf`, telemetría de batería y consola web remota renovada.

---

## 📱 Suite Móvil - EdmaCam Mobile APK v1.4.0 (Build 5)
* **Auto-Descubrimiento Inalámbrico Zero-Config (UDP Beacon Protocol):**
  * Conexión 100% automática entre celular y PC cuando comparten la misma red Wi-Fi, sin necesidad de escribir direcciones IP ni puertos.
* **Integración con Carpeta Centralizada de Compilaciones:**
  * Generación y firmado automático de APK en `compilaciones APK\EdmaCamMobile-v1.4.0.apk` y `compilaciones APK\EdmaCamMobile.apk`.
* **Motor de Transmisión Zero-Lag:**
  * Compresión en segundo plano a calidad 65% (50% menos ancho de banda).
  * Descarte de cuadros viejos para eliminar la acumulación de retraso.
* **Gestión Formal de Versiones:**
  * Identificación de versión en `AndroidManifest.xml` (`versionCode="5"`, `versionName="1.4.0"`).
  * Indicador de versión visible en la interfaz del móvil.

---

## 🚀 Versión 3.4.0 - MediaPipe Face Detection, Phone Cam AI Effects & Sub-Pixel Teleprompter (Actual)

### 🎭 Máscara Facial con Emojis y Seguimiento en Tiempo Real
- ✅ **MediaPipe Face Detection 100% Offline (SIMD WebAssembly):** Detección facial ultra-rápida en menos de 5 ms sin depender de conexiones externas.
- ✅ **Inclinación y Rotación de Cabeza:** El emoji calcula el ángulo de los ojos en tiempo real y rota automáticamente cuando inclinas la cabeza a la izquierda o derecha.
- ✅ **Escalado Proporcional:** El emoji se agranda o achica dinámicamente según la distancia a la cámara para cubrir el rostro con precisión.
- ✅ **Interpolación de Alta Respuesta (Lerp 0.65):** Seguimiento facial instantáneo sin retrasos ni temblores.

### 🖼️ Soporte Completo de Fondos e IA con Cámara del Celular
- ✅ **Pipeline Unificado de Video:** El desenfoque Bokeh (IA), fondos animados, gradientes, recorte de silueta y Chroma Key ahora se procesan directamente sobre la señal del teléfono móvil (`getActiveVideoSource()`), eliminando el problema de pantalla negra.
- ✅ **Presets de Escena Sincronizados:** Al cambiar de preset visual ("Streamer Pro", "Reunión Formal", etc.), las capas gráficas se actualizan de inmediato sin perder la señal de la cámara.

### 📜 Teleprompter de Precisión Sub-Píxel
- ✅ **Movimiento Continuo en 1x y 2x:** Eliminado el truncamiento a números enteros mediante un acumulador flotante por delta de tiempo (`performance.now()`), permitiendo lecturas pausadas y tranquilas a 60 FPS sin atascarse.
- ✅ **Desactivado el Easing de CSS:** Reemplazado `scroll-behavior: smooth` por `scroll-behavior: auto` para permitir control fotograma a fotograma sin interferencias del navegador.
- ✅ **Memoria de Posición con Ratón:** Si ajustas el guion con la rueda del ratón, el teleprompter reanuda la lectura suavemente desde ese punto exacto.

---

## 🚀 Versión 3.3.0 - Decoupled Studio Audio Engine, Auto M13 Mic & Zero-Config Mobile Ecosystem

### 🎙️ Sistema de Audio Desacoplado y Detección Automática de Micrófono M13
- ✅ **Canal de Audio 100% Independiente del Video:** El audio ya no depende de si la cámara es física, virtual o teléfono móvil por Wi-Fi. Puedes usar la cámara del celular a 60 FPS y recibir audio de estudio cristalino de tu micrófono de PC (M13).
- ✅ **Detección y Priorización Inteligente de Micrófonos de Estudio (M13 USB):** `populateDevices()` detecta automáticamente nombres de dispositivos como M13 o USB, los resalta con etiqueta `⭐ 🎤 [Nombre] (Tu Micrófono M13)` y los auto-selecciona sin configuración manual.
- ✅ **Nuevo Medidor VU de Onda en Tiempo Real (RMS + Picos de Voz):** Medición de energía acústica en tiempo real basada en dominio del tiempo (`getByteTimeDomainData`), con respuesta logarítmica ultra sensible y natural al habla.
- ✅ **Barra de Prueba en Vivo en Pestaña Audio:** Nueva barra visual de nivel de entrada con lectura de porcentaje en tiempo real dentro del panel de ajustes de audio.
- ✅ **Control de Silencio Rápido en Barra Superior:** El icono de micrófono y el medidor VU de la barra superior ahora son cliqueables para alternar silencio/activo con un clic.
- ✅ **Soporte Plug & Play OS:** Detector de eventos `devicechange` a nivel de sistema operativo para reconocer micrófonos USB recién conectados sin reiniciar la aplicación.
- ✅ **Mezcla en Grabaciones MP4:** La pista de audio de tu micrófono M13 y los efectos de sonido del Soundboard se mezclan automáticamente en cada grabación MP4 generada.
- ✅ **Carpeta Centralizada de Salida:** Salida de instaladores de PC configurada en `compilaciones PC`.

---

## 🚀 Versión 3.2.0 - GPU Bilinear Feathering & Ultra-Fast 1080p Engine

### ⚡ Eliminación de Cuello de Botella a 1080p (26–30 FPS Constantes)
- ✅ **Suavizado de Bordes por GPU (Hardware Bilinear Feathering):** Traslado del desenfoque de máscara a un lienzo dedicado de 480p (`smoothMaskCanvas`). La GPU interpola y suaviza los bordes en hardware a 1080p en <0.1 ms (eliminando el lag de 4–7 FPS causado por el filtro convolucional de 2 millones de píxeles).
- ✅ **Fondo Desenfocado Cinemático Ultrarrápido (`fastBlurCanvas`):** Reducción de 20 ms a 0.1 ms en el cálculo del desenfoque de fondo bokeh, compartiendo el búfer procesado con la cámara virtual de Filmora sin duplicar trabajo.
- ✅ **Sincronización Inteligente de Inferencia IA (33 ms ~ 30 FPS):** MediaPipe ahora procesa a la frecuencia real del sensor de la cámara, evitando la acumulación de fotogramas duplicados y liberando más del 40% de recursos de GPU.
- ✅ **Mantenimiento del Modelo de Silueta de Alta Precisión (Model 1):** Máxima fidelidad en el recorte del cuerpo, ropa y cabello sin pérdida de resolución ni bordes recortados bruscamente.

---

## 🚀 Versión 3.1.0 - Broadcast Engine Optimization & Stability

### 🎥 Mejoras de Transmisión para Filmora y Cámaras Virtuales
- ✅ **Selector de Fuente para Filmora / Apps Externas:** Control rápido en la barra superior con los modos **`[ Solo Cámara ]`** (Predeterminado) y **`[ Pantalla ]`**. Evita duplicaciones del escritorio y asegura que la cámara virtual reciba tu imagen limpia a pantalla completa.
- ✅ **Horneado de Filtros y LUTs en GPU (Canvas Context):** Los filtros de color, brillo, contraste, saturación, temperatura, desenfoque de fondo y LUTs cinematográficos se imprimen directamente en los píxeles de salida a Filmora.
- ✅ **Soporte de Miniatura Vertical 9:16 (PiP):** Añadido soporte para miniatura vertical 9:16 (Reels / TikTok / Shorts) con recorte inteligente para no distorsionar la imagen.
- ✅ **Teleprompter Redimensionable y Arrastrable con el Cursor:** Ahora puedes jalar la esquina inferior derecha para expandir el ancho y alto del teleprompter libremente, o arrastrarlo desde la cabecera para ubicarlo en cualquier posición de la pantalla.
- ✅ **Watchdog Autónomo de Fondo Antilag:** Garantiza 30 FPS constantes hacia Filmora incluso cuando la ventana de EdmaCam está minimizada en Windows.
- ✅ **Corrección de Buffer D3D11 MediaFoundation:** Eliminado el error `Failed to reserve output capture buffer` mediante optimización del pipeline de captura en Windows.
- ✅ **Integración de PowerSaveBlocker:** Previene que el sistema operativo suspenda los subprocesos de códecs y GPU.

---

## 🚀 Versión 3.0 - Next-Gen Broadcast & Camera Suite

### 🎨 Remodelación Total de la Interfaz (Frontend)
- ✅ **Diseño Dark Glassmorphism de Nivel Profesional:** Paleta de colores obsidiana (`#07090E`), tarjetas esmeriladas con desenfoque de fondo (`backdrop-filter: blur(18px)`), bordes luminosos y acentos neón violeta, cian y carmesí.
- ✅ **Top Navigation Bar Renovada:** Con logo interactivo, estado de transmisión, medidor VU de audio en tiempo real, contador de FPS en vivo, badge de formato de aspecto y botón REC pulsante.
- ✅ **Barra de Acciones Flotante Inferior:** Controles rápidos para Cámara, Silenciar Micrófono, Screen Share, Obturador de Foto, Botón Master REC con animación de pulso y selector de relación de aspecto.
- ✅ **Dock Lateral Modular con 6 Pestañas:**
  - *Fondos y Escenas*
  - *Filtros y Belleza*
  - *Overlays y Lower Thirds*
  - *Teleprompter*
  - *Audio y Soundboard*
  - *Ajustes de Sensor y Cámara*

### ⚡ Rendimiento y Segmentación de Fondo 60 FPS
- ✅ **Integración de MediaPipe Selfie Segmentation:** Aceleración por hardware mediante WebGL a 60 FPS sin los bucles de CPU de versiones anteriores.
- ✅ **Bordes Suaves con Antialiasing:** Composición GPU con máscara alfa difuminada.
- ✅ **Chroma Key Clásico en Tiempo Real:** Selector de color cuentagotas con tolerancia y suavizado ajustables.
- ✅ **Fondos de Video en Bucle Procedurales:** Lluvia Cyberpunk, Red Neón Synthwave, Luces Cálidas Bokeh y Partículas Studio flotantes.
- ✅ **Resplandor / Borde Neón de Persona:** Color y grosor configurable con efecto resplandor exterior.

### 🌟 Nuevas Funcionalidades "PRO"
- ✅ **Teleprompter Flotante Integrado:** Control de velocidad de lectura, tamaño de fuente, editor de guion y modo espejo horizontal.
- ✅ **Filtro de Belleza Facial (Smooth Skin):** Suavizado de piel y realce de iluminación en vivo.
- ✅ **8 LUTs Cinematográficos:** Original, Teal & Orange, Noir 35mm, Golden Hour, Cyberpunk, 90s Vintage, Pastel Soft y Crisp Studio.
- ✅ **Lower Thirds Animados de Emisión:** Banners para Nombre, Cargo y Red Social impresos directamente en video y capturas.
- ✅ **Screen Sharing + PIP de Cámara:** Compartir pantalla manteniendo la cámara recortada en una esquina flotante.
- ✅ **Soundboard en Vivo con Web Audio API:** Aplausos, Campana, Redoble, Airhorn, Éxito y Bip que se graban en el video.
- ✅ **Selector de Relación de Aspecto:** 16:9 Landscape, 9:16 Vertical para TikTok/Reels, 1:1 Cuadrado y 4:3 Clásico con encuadre automático.
- ✅ **Guía de Regla de Tercios:** Cuadrícula cinematográfica de encuadre superpuesta.
- ✅ **Drawer de Galería Deslizable:** Previsualización en reproductor de video, descarga directa y borrado selectivo.

---

## 📦 Versión 2.0 - Professional Edition
- Navegación básica por pestañas
- Ajustes de brillo, contraste y rotación
- TensorFlow BodyPix básico
- Grabación elemental WebM
