# 🎥 EdmaCam Pro 3.2 - Next-Gen Broadcast & Camera Suite

Suite profesional de transmisión y grabación de video de escritorio con aceleración por GPU, recorte de fondos por inteligencia artificial (MediaPipe), teleprompter flotante, soundboard en vivo, pantalla compartida con PIP y diseño oscuro Glassmorphism de última generación.

---

## 🌟 Novedades de la Versión 3.0

### 🖥️ Aplicación de Escritorio Autónoma (Windows)
* **Ventana Nativa Frameless:** Barra superior personalizada con controles integrados de Minimizar, Maximizar y Cerrar.
* **Sistema de Almacenamiento Local:** Integración directa con el Explorador de Windows para seleccionar carpetas de destino y abrir archivos guardados.

### 🚀 Rendimiento 60 FPS con GPU
* **Migración a MediaPipe Selfie Segmentation:** Procesamiento acelerado por hardware WebGL sin sobrecargar la CPU.
* **Bordes Suaves y Antialiasing:** Composición en GPU con desenfoque alfa para evitar recortes pixelados.
* **Chroma Key Offline Instantáneo:** Algoritmo por distancia euclidiana en color para telas verdes o azules físicas sin necesidad de modelos pesados de IA.

### 🎨 Diseño y Workspace Glassmorphism
* **Top Navigation Pro:**
  * Indicador de estado en directo y reloj de grabación sincronizado.
  * Medidor de volumen **Audio VU Meter** en tiempo real con barra LED.
  * Contador dinámico de **FPS**.
  * Selector rápido de formato de aspecto (**16:9 Landscape**, **9:16 Reels/TikTok**, **1:1 Cuadrado**, **4:3 Clásico**).
* **Studio Dock Izquierdo con 6 Pestañas Modulares:**
  1. **Fondos y Escenas:**
     * Presets de 1 clic: *Streamer Pro, Reunión Formal, Reels/Shorts, Podcast Studio*.
     * Fondos de video en bucle procedurales: *Lluvia Cyberpunk, Red Neón Grid, Luces Cálidas Bokeh, Partículas Studio*.
     * Fondos fotográficos de alta resolución: *Oficina Ejecutiva, Modern Loft, Cyber Neon, Atardecer, Bosque, Minimal*.
     * Borde y Resplandor Neón de persona con color y grosor ajustable.
  2. **Filtros y Belleza:**
     * **Filtro de Belleza Facial (Skin Smooth):** Suavizado de piel e iluminación cálida en vivo.
     * **LUTs Cinematográficos:** *Original, Teal & Orange, Noir 35mm, Golden Hour, Cyberpunk, 90s Vintage, Pastel Soft, Crisp Studio*.
     * Ajustes de sensor: Brillo, Contraste, Saturación, Temperatura cálido/frío y Viñeta.
  3. **Overlays y Branding:**
     * **Lower Thirds Animados:** Banners estilo televisión/streamer para Nombre, Rol y Red Social (@handle) impresos directo en la grabación.
     * Marca de agua / Logo con control de opacidad.
     * Picture-in-Picture (PIP) con forma redondeada o circular.
  4. **Teleprompter Flotante:**
     * Ventana transparente sobre la cámara para leer sin perder contacto visual con línea focal de mirada.
     * Control de reproducción/pausa, velocidad de scroll, tamaño de texto y **Modo Espejo (Flip Horizontal)** para hardware de teleprompter.
  5. **Audio y Soundboard en Vivo:**
     * Selector de micrófono y supresor de ruido/eco.
     * **Botonera Soundboard:** Sonidos sintetizados mediante Web Audio API (*Aplausos, Campana Ding, Redoble de Tambor, Airhorn, Éxito, Bip*) mezclados directamente en el audio de grabación.
  6. **Ajustes de Sensor:**
     * Selector de cámara y calidad de resolución (Full HD 1080p, HD 720p, SD 480p).
     * Zoom digital continuo (1.0x a 3.0x), espejo horizontal/vertical y rotación libre (0-360°).
* **Stage Central (Monitor de Emisión):**
  * Guía de encuadre cinematográfica con **Regla de Tercios** y marcas neon en puntos áureos.
  * **Compartir Pantalla (Screen Share) + PIP de Cámara:** Modo tutorial para mostrar tu pantalla o ventana y mantener tu cámara recortada en una esquina flotante.
  * **Barra Flotante de Acciones Rápidas:** Botón Cámara, Silenciar Micrófono, Screen Share, Foto Rápida con sonido y flash, Botón Master REC de grabación, Switcher de Formato y accesos directos.
* **Drawer de Galería:**
  * Panel deslizable con reproductor de video en vivo, previsualización de capturas, descarga con nombre formateado y eliminación selectiva.

---

## ⌨️ Atajos de Teclado Profesionales

| Tecla | Acción |
| :---: | :--- |
| <kbd>ESPACIO</kbd> | Iniciar / Detener Cámara |
| <kbd>R</kbd> | Iniciar / Detener Grabación de Video |
| <kbd>S</kbd> | Tomar Foto / Captura HD con efecto obturador |
| <kbd>P</kbd> | Activar / Desactivar Compartir Pantalla |
| <kbd>T</kbd> | Mostrar / Ocultar Teleprompter Flotante |
| <kbd>G</kbd> | Alternar Guía de Regla de Tercios |
| <kbd>M</kbd> | Silenciar / Activar Micrófono |
| <kbd>U</kbd> | Cambiar Tema (Obsidian / Day) |
| <kbd>F</kbd> | Modo Pantalla Completa |

---

## 🛠️ Ejecución de la Aplicación de Escritorio

Para iniciar la aplicación de escritorio nativa:
```bash
npm start
```

Para compilar el instalador para Windows (.exe / NSIS):
```bash
npm run dist
```
O versión portable:
```bash
npm run dist:portable
```
