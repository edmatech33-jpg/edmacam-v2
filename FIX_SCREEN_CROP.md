# Fix: Grabación de Pantalla sin Zoom Indeseado

## Problema
La grabación de pantalla mostraba un zoom indeseado, cortando partes de la pantalla cuando el crop manual estaba desactivado.

## Causa
La función `drawScreenShareCropped()` usaba `drawVideoCover()` en modo "cover" que rellena el canvas cortando bordes, en lugar de mostrar la pantalla completa.

## Solución
1. **Nueva función `drawVideoContain()`**: Implementa modo "contain" que muestra el contenido completo con letterbox/pillarbox (barras negras) en lugar de crop
2. **Actualización de `drawScreenShareCropped()`**: Ahora usa `drawVideoContain()` cuando el crop está desactivado (`!isCropped`)
3. **Preservación de funcionalidad manual**: El crop manual desde el menú flotante de escenas sigue funcionando correctamente

## Cambios Técnicos

### Nueva Función: `drawVideoContain()`
```javascript
// Modo "contain" - muestra todo el contenido con barras negras
function drawVideoContain(targetCtx, source, dx, dy, dw, dh) {
    // Ajusta el destino para caber todo el source
    if (srcRatio > dstRatio) {
        // Source más ancho: letterbox arriba/abajo
        fitW = dw;
        fitH = dw / srcRatio;
        fitY = dy + (dh - fitH) / 2;
    } else {
        // Source más alto: pillarbox izquierda/derecha
        fitH = dh;
        fitW = dh * srcRatio;
        fitX = dx + (dw - fitW) / 2;
    }
}
```

### Comparación: Cover vs Contain
- **drawVideoCover()** (anterior): Corta source para llenar destino sin barras negras
- **drawVideoContain()** (nuevo): Muestra source completo con barras negras si es necesario

### Actualización en `drawScreenShareCropped()`
```javascript
// Antes:
if (!vw || !vh) {
    drawVideoCover(targetCtx, videoEl, dx, dy, dw, dh); // ❌ Zoom indeseado
    return;
}
if (!isCropped) {
    drawVideoCover(targetCtx, videoEl, dx, dy, dw, dh); // ❌ Zoom indeseado
    return;
}

// Después:
if (!vw || !vh) {
    drawVideoContain(targetCtx, videoEl, dx, dy, dw, dh); // ✅ Pantalla completa
    return;
}
if (!isCropped) {
    drawVideoContain(targetCtx, videoEl, dx, dy, dw, dh); // ✅ Pantalla completa
    return;
}
```

## Resultado
- ✅ Grabación de pantalla muestra el escritorio completo sin zoom
- ✅ No se cortan bordes cuando el crop está desactivado
- ✅ Herramienta de crop manual desde menú flotante sigue funcionando
- ✅ Mantenimiento de aspect ratio correcto con letterbox/pillarbox

## Archivos Modificados
- `app.js`: Nueva función `drawVideoContain()` y actualización de `drawScreenShareCropped()`

## Testing
1. Grabar pantalla sin crop manual → debe mostrar pantalla completa
2. Activar crop manual desde menú flotante → debe aplicar crop correctamente
3. Verificar aspect ratio correcto en ambos casos
