# 💎 Tips y Trucos Avanzados - EdmaCam Pro

## 🚀 Optimización de Rendimiento

### Para PC de gama baja
```javascript
// Edita app.js línea ~340
bodyPixNet = await bodyPix.load({
    architecture: 'MobileNetV1',
    outputStride: 32,        // Cambia de 16 a 32
    multiplier: 0.50,        // Cambia de 0.75 a 0.50
    quantBytes: 1            // Cambia de 2 a 1
});
```

### Para máxima calidad (PC potente)
```javascript
bodyPixNet = await bodyPix.load({
    architecture: 'ResNet50',  // Cambia de MobileNetV1
    outputStride: 8,           // Cambia de 16 a 8
    multiplier: 1.0,
    quantBytes: 4              // Cambia de 2 a 4
});
```

## 🎨 Personalización Visual

### Cambiar el tema de colores

1. Abre `styles.css`
2. Modifica las variables CSS al inicio:

```css
:root {
    /* Tema azul verdoso */
    --primary-color: #06b6d4;
    --secondary-color: #14b8a6;
    
    /* Tema naranja */
    --primary-color: #f97316;
    --secondary-color: #fb923c;
    
    /* Tema rosa */
    --primary-color: #ec4899;
    --secondary-color: #f472b6;
}
```

### Cambiar el fondo de la interfaz

```css
body {
    background: linear-gradient(135deg, #TU_COLOR_1 0%, #TU_COLOR_2 100%);
}
```

## 🎥 Trucos para Mejores Resultados

### 1. Iluminación Óptima
- ✅ Luz frontal uniforme
- ✅ Evita luz fuerte desde atrás
- ✅ Luz natural difusa es ideal
- ❌ Evita sombras duras

### 2. Mejor Segmentación
- ✅ Usa ropa que contraste con el fondo real
- ✅ Mantén distancia del fondo (mínimo 1 metro)
- ✅ Fondos reales uniformes funcionan mejor
- ❌ Evita patrones complejos detrás

### 3. Rendimiento Óptimo
- ✅ Cierra aplicaciones innecesarias
- ✅ Usa Chrome/Edge (mejor soporte WebGL)
- ✅ Conecta el portátil a la corriente
- ✅ Reduce resolución si va lento

## 🔧 Configuraciones Avanzadas

### Grabación de alta calidad

Edita `app.js` línea ~840:

```javascript
// Para YouTube/Streaming profesional
mediaRecorder = new MediaRecorder(streamToRecord, {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 5000000  // 5 Mbps
});

// Para archivos más pequeños
videoBitsPerSecond: 1000000  // 1 Mbps

// Para máxima calidad
videoBitsPerSecond: 10000000  // 10 Mbps
```

### Agregar más fondos predefinidos

Edita `app.js` línea ~730:

```javascript
const presets = {
    // ... existentes ...
    
    // Añade tus propios fondos
    neon: { 
        type: 'gradient', 
        color1: '#00f5ff', 
        color2: '#ff00ea' 
    },
    gold: { 
        type: 'gradient', 
        color1: '#f7971e', 
        color2: '#ffd200' 
    }
};
```

Luego añade el botón en `index.html`:

```html
<div class="preset-bg" data-preset="neon" 
     style="background: linear-gradient(135deg, #00f5ff 0%, #ff00ea 100%);">
    Neón
</div>
```

## 🎯 Efectos Creativos

### 1. Efecto "Hollywood"
- Fondo: Gradiente Púrpura
- Filtro: Sepia
- Viñeta: 7
- Contraste: 120%

### 2. Efecto "Vintage"
- Fondo: Color sólido beige (#e6d5b8)
- Filtro: Sepia
- Saturación: 80%
- Exposición: +10

### 3. Efecto "Cyberpunk"
- Fondo: Gradiente (Neón azul-rosa)
- Filtro: Original
- Saturación: 150%
- Contraste: 110%
- Borde: Cyan (#00ffff), 5px

### 4. Efecto "Profesional"
- Fondo: Desenfoque
- Sin filtro
- Brillo: 105%
- Contraste: 105%
- Miniatura: Circular, esquina inferior derecha

## 💡 Soluciones Creativas

### Usar como pantalla verde virtual
1. Efecto de fondo: Color sólido verde (#00ff00)
2. Graba el video
3. Usa en software de edición (Premiere, DaVinci)
4. Aplica chroma key para cambiar el fondo

### Crear transiciones suaves
1. Inicia con "Sin efecto"
2. Lentamente aumenta la intensidad del blur
3. Cambia a imagen de fondo
4. Reduce intensidad para mostrar detalles

### Presentaciones profesionales
1. Añade tu logo corporativo
2. Texto overlay con título de la presentación
3. Miniatura circular en esquina
4. Fondo de gradiente corporativo

## 🛠️ Integración con OBS Studio

### Para usar con OBS:

1. **Opción 1: Captura de Ventana**
   - En OBS: Fuente → Captura de ventana
   - Selecciona la ventana de EdmaCam Pro
   - Activa pantalla completa en EdmaCam Pro

2. **Opción 2: Captura de Pantalla**
   - En OBS: Fuente → Captura de pantalla
   - Recorta solo el área del video

3. **Tips para mejor integración**:
   - Desactiva miniaturas y overlays (usa los de OBS)
   - Usa resolución 1920x1080 para Full HD
   - Configura el mismo framerate (30/60 FPS)

## 📱 Uso en Videollamadas

### Zoom, Teams, Meet:

1. Instala un virtual camera driver:
   - Windows: OBS Virtual Camera, ManyCam
   - Mac: OBS Virtual Camera, CamTwist
   
2. Usa OBS para capturar EdmaCam Pro

3. En Zoom/Teams:
   - Selecciona "OBS Virtual Camera" como cámara
   - Disfruta de efectos profesionales

## 🎓 Casos de Uso Creativos

### Para Educadores
```
Setup recomendado:
- Fondo: Imagen de pizarra o aula virtual
- Texto: Nombre del curso en la parte superior
- Miniatura: Desactivada (pantalla completa del docente)
- Calidad: 720p (para que cargue rápido)
```

### Para Streamers
```
Setup recomendado:
- Fondo: Imagen personalizada con marca
- Logo: Esquina inferior izquierda, 70% opacidad
- Borde: Color de marca, 4px
- Miniatura: Activada si compartes pantalla
- Calidad: 1080p a 30 FPS
```

### Para Reuniones Corporativas
```
Setup recomendado:
- Fondo: Desenfoque o imagen de oficina
- Sin filtros (profesional)
- Logo corporativo: Esquina, 50% opacidad
- Sin texto overlay
- Calidad: 720p
```

## 🔐 Privacidad y Seguridad

### Datos locales
- ✅ Todo el procesamiento es local (en tu navegador)
- ✅ No se envían datos a servidores externos
- ✅ Las grabaciones se guardan solo en tu PC
- ✅ El modelo de IA se descarga una sola vez

### Permisos
- 📹 Cámara: Solo cuando haces click en "Iniciar"
- 🎤 Micrófono: Solo si grabas con audio
- 💾 Descargas: Solo cuando descargas explícitamente

## 📱 Conexión Directa con Teléfono Móvil (Suite iVCam Integrada)

EdmaCam Pro cuenta con integración nativa con la suite **iVCam** (ubicada en la carpeta `ejemplo/iVCam`):

### Pasos para conectar tu celular con la app/APK:
1. **Instalar el Driver Virtual de Windows:**
   - En EdmaCam Pro ve a **Ajustes > Conectar Teléfono Móvil como Cámara**.
   - Presiona **"1. Instalar Driver Virtual"** y acepta el permiso de Administrador de Windows (UAC).
   - El script ejecutará `devcon.exe install driver\iVCam.inf iVCamDevice` registrando la cámara en el sistema.
2. **Instalar la app en tu teléfono:**
   - Presiona **"Descargar APK Android"** o **"App Store (iPhone)"**.
   - Instala la app oficial de iVCam en tu dispositivo.
3. **Iniciar la transmisión:**
   - Presiona **"2. Iniciar Servidor iVCam"** en EdmaCam Pro (ejecuta el puente `iVCam.exe`).
   - Abre la aplicación en tu celular (por cable USB o conectado a la misma red Wi-Fi).
   - En el selector de cámaras de EdmaCam Pro aparecerá: `📱 e2eSoft iVCam (Teléfono Móvil)` a 60 FPS con calidad 1080p/4K.

## 🎥 Salida de Cámara Virtual (Para Filmora, Zoom, Google Meet y Teams)

Permite usar **EdmaCam Pro** como motor de imagen en tiempo real para otros programas de grabación y edición:

### ¿Por qué ocurre el error de "Cámara utilizada por otra aplicación"?
En Windows, las cámaras físicas USB (`USB Camera`) solo pueden ser abiertas por un programa a la vez por protección de hardware. Al activar la **Cámara Virtual de EdmaCam Pro**, EdmaCam Pro envía el video editado (con IA de fondo eliminado, filtros y overlays) a un driver de cámara virtual que **Filmora puede abrir sin ningún conflicto**.

### Pasos para transmitir a Filmora:
1. **Instalar el Driver DirectShow:**
   - En EdmaCam Pro ve a **Ajustes > Salida de Cámara Virtual**.
   - Presiona **"1. Instalar Driver (1 Clic)"** y acepta el permiso de Administrador de Windows.
2. **Iniciar la Transmisión:**
   - Presiona **"2. Iniciar Transmisión"** (o el botón **"Cámara Virtual"** en la barra superior).
3. **Seleccionar en Filmora:**
   - Abre el grabador de **Wondershare Filmora**.
   - En el menú desplegable donde dice `USB Camera`, selecciona:
     👉 **`Unity Video Capture`** (o `OBS-Camera`).
   - ¡Listo! Filmora recibirá tu imagen editada en vivo a 60 FPS con fondo eliminado y filtros.

## 🆘 Soporte y Comunidad

### Reportar problemas
Si encuentras bugs o tienes sugerencias:
1. Describe el problema detalladamente
2. Incluye tu navegador y versión
3. Especifica tu sistema operativo
4. Adjunta capturas de pantalla si es posible

### Contribuir
Ideas para mejorar el proyecto:
- Nuevos efectos y filtros
- Optimizaciones de rendimiento
- Mejoras de UI/UX
- Traducción a otros idiomas
- Documentación adicional

## 📚 Recursos Adicionales

### Aprender más sobre las tecnologías:
- [TensorFlow.js Docs](https://www.tensorflow.org/js)
- [BodyPix Guide](https://github.com/tensorflow/tfjs-models/tree/master/body-pix)
- [Canvas API MDN](https://developer.mozilla.org/es/docs/Web/API/Canvas_API)
- [MediaDevices API](https://developer.mozilla.org/es/docs/Web/API/MediaDevices)

### Fondos gratuitos para usar:
- [Unsplash](https://unsplash.com) - Fotos de alta calidad
- [Pexels](https://www.pexels.com) - Imágenes y videos gratis
- [Pixabay](https://pixabay.com) - Millones de recursos

### Iconos y recursos:
- [Font Awesome](https://fontawesome.com) - Iconos
- [Google Fonts](https://fonts.google.com) - Tipografías
- [Coolors](https://coolors.co) - Paletas de colores

---

## 🎉 ¡Diviértete Creando!

Experimenta con diferentes combinaciones de efectos, fondos y filtros para encontrar tu estilo único. 

**¿Creaste algo increíble?** ¡Compártelo!

---

**EdmaCam Pro** - Creando contenido visual profesional para creadores y streamers 🚀
