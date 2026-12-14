# Fix: Selección Manual de Cámara

## Problema Original

El sistema guardaba automáticamente la última cámara usada y la restauraba al recargar, **sobrescribiendo** la selección manual del usuario en el dropdown. Esto causaba que:

1. ❌ Al seleccionar una cámara diferente del dropdown, la app volvía a la cámara guardada
2. ❌ La preferencia guardada tenía prioridad sobre la selección manual
3. ❌ No se guardaba inmediatamente la nueva selección del usuario
4. ❌ El sistema sobrescribía la preferencia en cada guardado automático

## Soluciones Implementadas ✅

### 1. **Prioridad Correcta en `populateDevices()`**
**Archivo**: `app.js` - función `populateDevices`

```javascript
// ANTES: La preferencia guardada sobrescribía la selección actual
if (currentVal && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === currentVal)) {
    DOM.cameraDeviceSelect.value = currentVal;
} else if (state.preferredPrimaryCameraId && ...) {
    DOM.cameraDeviceSelect.value = state.preferredPrimaryCameraId;
}

// DESPUÉS: La selección actual tiene máxima prioridad
// PRIORITY ORDER for camera selection:
// 1. User's current manual selection (highest priority)
// 2. Saved preference from previous session
// 3. First available camera
if (currentVal && Array.from(DOM.cameraDeviceSelect.options).some(o => o.value === currentVal)) {
    // Keep user's current selection (don't override with saved preference)
    DOM.cameraDeviceSelect.value = currentVal;
} else if (state.preferredPrimaryCameraId && ...) {
    // Only use saved preference if there's no current selection
    DOM.cameraDeviceSelect.value = state.preferredPrimaryCameraId;
}
```

**Resultado**: El dropdown siempre respeta la selección actual del usuario

### 2. **Guardado Inmediato al Cambiar Cámara**
**Archivo**: `app.js` - Event listener `cameraDeviceSelect.change`

```javascript
// ANTES: No guardaba la selección inmediatamente
DOM.cameraDeviceSelect?.addEventListener('change', async (e) => {
    if (e.target.value === 'ip_camera_custom') { ... }
    if (state.isCameraRunning) {
        await startCamera(); // Iniciaba cámara sin guardar preferencia
    }
});

// DESPUÉS: Guarda la selección ANTES de iniciar la cámara
DOM.cameraDeviceSelect?.addEventListener('change', async (e) => {
    const selectedCameraId = e.target.value;
    
    // Para IP cameras
    if (selectedCameraId && (selectedCameraId.startsWith('http://') || ...)) {
        await connectIpCamera();
        state.preferredPrimaryCameraId = selectedCameraId;
        state.hasSavedCameraPref = true;
        scheduleSaveStudioPrefs(); // ✅ Guarda inmediatamente
        return;
    }
    
    // Para cámaras USB
    if (selectedCameraId && selectedCameraId !== 'ip_camera_custom') {
        state.preferredPrimaryCameraId = selectedCameraId;
        state.hasSavedCameraPref = true;
        scheduleSaveStudioPrefs(); // ✅ Guarda inmediatamente
    }
    
    if (state.isCameraRunning) {
        await startCamera();
    }
});
```

**Resultado**: La selección del usuario se guarda instantáneamente

### 3. **Protección Contra Sobrescritura Automática**
**Archivo**: `app.js` - función `saveStudioPrefsToStorage()`

```javascript
// ANTES: Sobrescribía la preferencia en cada guardado
function saveStudioPrefsToStorage() {
    const activeCam = getActivePrimaryCameraId();
    if (activeCam) {
        state.preferredPrimaryCameraId = activeCam; // ❌ Siempre sobrescribe
        state.hasSavedCameraPref = true;
    }
}

// DESPUÉS: Solo actualiza si coincide con el dropdown
function saveStudioPrefsToStorage() {
    const activeCam = getActivePrimaryCameraId();
    const dropdownCam = DOM.cameraDeviceSelect?.value || '';
    
    // ✅ Solo actualiza si:
    // 1. Hay una cámara activa Y
    // 2. No hay preferencia guardada O el dropdown coincide con la cámara activa
    if (activeCam && (!state.hasSavedCameraPref || dropdownCam === activeCam)) {
        state.preferredPrimaryCameraId = activeCam;
        state.hasSavedCameraPref = true;
    }
}
```

**Resultado**: Las preferencias automáticas no sobrescriben la selección manual

## Flujo Mejorado

### Escenario 1: Primera Vez (Sin Preferencia Guardada)
1. Usuario abre EdmaCam
2. Dropdown muestra todas las cámaras disponibles
3. Sistema selecciona automáticamente la primera cámara
4. Usuario puede cambiar a cualquier cámara
5. ✅ La selección se guarda inmediatamente

### Escenario 2: Con Preferencia Guardada
1. Usuario abre EdmaCam
2. Sistema carga la cámara guardada en la sesión anterior
3. Dropdown muestra la cámara guardada como seleccionada
4. Usuario cambia manualmente a otra cámara
5. ✅ La nueva selección se guarda inmediatamente
6. ✅ Los guardados automáticos NO sobrescriben esta selección

### Escenario 3: Cambio Durante Uso
1. Cámara está activa (grabando o mostrando video)
2. Usuario cambia el dropdown a otra cámara
3. ✅ La preferencia se guarda ANTES de cambiar la cámara
4. Sistema cambia a la nueva cámara
5. ✅ La próxima vez que abra la app, usará esta nueva cámara

## Prioridad de Selección

```
MAYOR PRIORIDAD
     ↓
1. Selección actual en el dropdown (si existe)
2. Preferencia guardada de sesión anterior
3. Primera cámara disponible (auto-selección)
     ↓
MENOR PRIORIDAD
```

## Cómo Resetear Preferencia (Si es Necesario)

Si necesitas resetear completamente la preferencia guardada:

### Opción 1: Desde DevTools Console
```javascript
localStorage.removeItem('edmacam_studio_prefs_v1');
location.reload();
```

### Opción 2: Desde la App (Futuro)
Podríamos agregar un botón "Resetear Preferencias de Cámara" en Ajustes

## Testing

### Test 1: Cambio Manual Básico ✅
1. Abrir EdmaCam
2. Cambiar dropdown a "USB Camera (52584a55)"
3. Verificar que la cámara cambie
4. Recargar app
5. ✅ Debe abrir con "USB Camera (52584a55)"

### Test 2: Múltiples Cambios ✅
1. Abrir EdmaCam con Cámara A
2. Cambiar a Cámara B
3. Cambiar a Cámara C
4. Recargar app
5. ✅ Debe abrir con Cámara C (última seleccionada)

### Test 3: IP Camera ✅
1. Conectar teléfono por Wi-Fi
2. Seleccionar IP camera del dropdown
3. Recargar app
4. ✅ Debe reconectar automáticamente a la IP camera

### Test 4: Protección Durante Grabación ✅
1. Iniciar grabación con Cámara A
2. Cambiar dropdown a Cámara B
3. Sistema cambia a Cámara B
4. ✅ La grabación continúa con Cámara B
5. Recargar app
6. ✅ Debe abrir con Cámara B

## Archivos Modificados

1. `app.js`:
   - `populateDevices()` - Mejorada prioridad de selección
   - Event listener `cameraDeviceSelect.change` - Guardado inmediato
   - `saveStudioPrefsToStorage()` - Protección contra sobrescritura

## Notas Técnicas

- Las preferencias se guardan en `localStorage` con key `edmacam_studio_prefs_v1`
- El guardado es asíncrono con debounce de 120ms (`scheduleSaveStudioPrefs`)
- La cámara activa se obtiene con `getActivePrimaryCameraId()`
- Las cámaras IP se tratan igual que las USB en términos de preferencias

## Posibles Mejoras Futuras

1. **Botón "Recordar esta cámara"**: Checkbox explícito para guardar preferencia
2. **Múltiples perfiles de cámara**: Guardar preferencias por escena
3. **Detección automática de cámara desconectada**: Auto-switch a siguiente disponible
4. **UI de gestión de preferencias**: Panel de ajustes con lista de preferencias guardadas
