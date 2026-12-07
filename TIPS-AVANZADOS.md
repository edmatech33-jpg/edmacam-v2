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

## 📱 Conexión Directa con Teléfono Móvil (EdmaCam Mobile USB / Wi-Fi)

EdmaCam Pro se conecta de forma nativa con **EdmaCam Mobile** por cable USB (ADB) o red Wi-Fi local a 60 FPS y hasta 1080p/4K sin depender de software externo.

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
