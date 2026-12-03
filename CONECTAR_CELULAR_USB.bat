@echo off
title CONECTOR USB AUTOMATICO - EDMACAM PRO
color 0B

echo ======================================================================
echo          CONECTOR DE CAMARA POR CABLE USB (EDMACAM PRO)
echo ======================================================================
echo.

set "ADB=D:\ANDROID_INSTALL\sdk\platform-tools\adb.exe"
if not exist "%ADB%" (
    set "ADB=%~dp0tools\adb\adb.exe"
)
if not exist "%ADB%" (
    set "ADB=%~dp0ejemplo\iVCam\adb\adb.exe"
)

cd /d "%~dp0"

echo [1/3] Buscando telefono conectado por cable USB...
"%ADB%" devices -l

echo.
echo [2/3] Creando puente USB de alta velocidad (Forwarding puerto 8080)...
"%ADB%" forward tcp:8080 tcp:8080
if %errorlevel% neq 0 (
    echo.
    echo ======================================================================
    echo   ATENCION: No se pudo comunicar con el telefono por USB.
    echo   Verifica lo siguiente:
    echo   1. Asegurate de que el cable USB transfiera datos (no solo carga).
    echo   2. En tu celular entra a Ajustes > Opciones de desarrollador >
    echo      activa "Depuracion por USB".
    echo   3. En la pantalla del celular presiona "PERMITIR SIEMPRE" cuando
    echo      aparezca el cartel de autorizacion USB.
    echo ======================================================================
    echo.
    pause
    exit /b
)

echo.
echo [3/3] Puente USB establecido correctamente!
echo.
echo ======================================================================
echo   CONEXION USB ACTIVA: http://localhost:8080/video
echo.
echo   1. Abre la app "EdmaCam Mobile" en tu telefono.
echo   2. En EdmaCam Pro (en tu PC), presiona "Conectar por USB"
echo      o selecciona "http://localhost:8080/video"
echo ======================================================================
echo.

set /p installApk="Deseas instalar/actualizar la APK EdmaCamMobile.apk directamente en tu telefono ahora mismo? (S/N): "
if /i "%installApk%"=="S" (
    echo.
    echo Instalando EdmaCamMobile.apk en tu movil...
    "%ADB%" install -r "%~dp0EdmaCamMobile.apk"
    echo.
    echo Iniciando EdmaCam Mobile en la pantalla del telefono...
    "%ADB%" shell am start -n com.edmacam.camera/.MainActivity
)

echo.
echo Todo listo. Ya puedes usar la camara de tu celular en EdmaCam Pro!
echo.
pause

