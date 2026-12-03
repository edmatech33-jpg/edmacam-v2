@echo off
title Instalador de Camara Virtual - EdmaCam Pro
echo ========================================================
echo   Instalando Driver de Camara Virtual para EdmaCam Pro
echo ========================================================
echo.

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Solicitando permisos de Administrador de Windows (UAC)...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process cmd -ArgumentList '/c `\"%~f0`\"' -Verb RunAs"
    exit /B
)

cd /d "%~dp0"
echo Registrando filtros DirectShow de Camara Virtual en Windows...
regsvr32 /s "%~dp0UnityCaptureFilter32.dll"
regsvr32 /s "%~dp0UnityCaptureFilter64.dll"

if exist "%~dp0OBS-VirtualCam-Installer.exe" (
    echo Instalando driver OBS VirtualCam...
    start /wait "" "%~dp0OBS-VirtualCam-Installer.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
)

echo.
echo ========================================================
echo  INSTALACION EXITOSA: Camara Virtual Registrada!
echo  Ahora aparecera en Filmora, Zoom, Google Meet y Teams
echo  como "Unity Video Capture" o "OBS-Camera".
echo ========================================================
timeout /t 3 >nul

