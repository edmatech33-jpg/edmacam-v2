# Changelog - EdmaCam Pro 3.7.1

## 🔧 Correcciones

### Grabación de Pantalla sin Zoom
- **Problema resuelto**: La grabación de pantalla mostraba un zoom indeseado que cortaba partes de la pantalla
- **Nueva función**: `drawVideoContain()` - Implementa modo "contain" que muestra la pantalla completa con letterbox/pillarbox (barras negras) cuando es necesario
- **Comportamiento corregido**: 
  - Sin crop manual: Muestra la pantalla completa sin cortes
  - Con crop manual: Aplica el crop seleccionado desde el menú flotante de escenas
- **Archivos modificados**: `app.js` (nueva función y actualización de `drawScreenShareCropped()`)

## 📋 Detalles Técnicos

### drawVideoContain() vs drawVideoCover()
- **drawVideoCover()** (anterior): Modo "cover" - rellena el canvas cortando bordes del source
- **drawVideoContain()** (nuevo): Modo "contain" - muestra el source completo ajustando el destino

### Preservación de Funcionalidad
- ✅ Herramienta de crop manual desde menú flotante funciona correctamente
- ✅ Aspect ratio preservado en todos los casos
- ✅ Sin degradación de rendimiento

## 🔄 Continuidad desde 3.7.0
Mantiene todas las mejoras de la versión 3.7.0:
- Optimización 1080p (+40-50% FPS, -60% latencia, -40% CPU)
- Fix selección de cámara (prioridad manual > guardada > automática)
- Transmisión universal (sin búsqueda infinita, -50% lag, 30 FPS)

---

**Fecha**: Enero 2025  
**Versión**: 3.7.1  
**Build**: Estable
