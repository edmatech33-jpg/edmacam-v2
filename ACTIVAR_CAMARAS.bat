@echo off
title ACTIVADOR DE CAMARAS VIRTUALES PARA FILMORA - EDMACAM PRO
color 0B

:: Verificar permisos de Administrador
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo ======================================================================
    echo   SOLICITANDO PERMISOS DE ADMINISTRADOR...
    echo   Por favor haz clic en "SI" en el aviso de Windows.
    echo ======================================================================
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process cmd -ArgumentList '/c `\"%~f0`\"' -Verb RunAs"
    exit /B
)

cd /d "%~dp0"
echo ======================================================================
echo    ACTIVADOR DE CAMARAS VIRTUALES PARA FILMORA Y EDMACAM PRO
echo ======================================================================
echo.

echo [1/3] Habilitando driver e2eSoft iVCam en Windows...
if exist "ejemplo\iVCam\devcon.exe" (
    "ejemplo\iVCam\devcon.exe" enable iVCamDevice
    "ejemplo\iVCam\devcon.exe" enable "ROOT\IMAGE\0000"
)

echo [2/3] Registrando Camara Virtual DirectShow para Filmora...
if exist "virtualcam\UnityCaptureFilter64.dll" (
    regsvr32 /s "%~dp0virtualcam\UnityCaptureFilter32.dll"
    regsvr32 /s "%~dp0virtualcam\UnityCaptureFilter64.dll"
)

if exist "virtualcam\OBS-VirtualCam-Installer.exe" (
    echo [3/3] Registrando OBS Virtual Camera...
    start /wait "" "%~dp0virtualcam\OBS-VirtualCam-Installer.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
)

echo.
echo ======================================================================
echo   ACTIVACION COMPLETADA CON EXITO!
echo.
echo   1. Cierra la ventana del grabador de Filmora y vuelve a abrirla.
echo   2. En el menu de camara de Filmora veras:
echo      - "Unity Video Capture" (Camara Virtual de EdmaCam Pro)
echo      - "e2eSoft iVCam"
echo ======================================================================
echo.
pause
