@echo off
title Registro de Camara - edmacam PRO
echo ========================================================
echo   Registrando dispositivo de camara: edmacam PRO
echo ========================================================
echo.

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Solicitando permisos de Administrador de Windows ^(UAC^)...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process cmd -ArgumentList '/c \"\"%~f0\"\"' -Verb RunAs"
    exit /B
)

cd /d "%~dp0"
if exist "%SystemRoot%\SysWOW64\regsvr32.exe" (
    "%SystemRoot%\SysWOW64\regsvr32.exe" /s "%~dp0EdmaCamFilter32.dll"
) else (
    regsvr32 /s "%~dp0EdmaCamFilter32.dll"
)

if exist "%SystemRoot%\Sysnative\regsvr32.exe" (
    "%SystemRoot%\Sysnative\regsvr32.exe" /s "%~dp0EdmaCamFilter64.dll"
    if exist "%~dp0EdmaCamMFSource.dll" (
        "%SystemRoot%\Sysnative\regsvr32.exe" /s "%~dp0EdmaCamMFSource.dll"
    )
) else if exist "%SystemRoot%\System32\regsvr32.exe" (
    "%SystemRoot%\System32\regsvr32.exe" /s "%~dp0EdmaCamFilter64.dll"
    if exist "%~dp0EdmaCamMFSource.dll" (
        "%SystemRoot%\System32\regsvr32.exe" /s "%~dp0EdmaCamMFSource.dll"
    )
) else (
    regsvr32 /s "%~dp0EdmaCamFilter64.dll"
    if exist "%~dp0EdmaCamMFSource.dll" (
        regsvr32 /s "%~dp0EdmaCamMFSource.dll"
    )
)

echo.
echo ========================================================
echo  LISTO: Dispositivo universal registrado como "edmacam PRO"
echo  Compatible con DirectShow y Media Foundation (Win11)
echo ========================================================
timeout /t 2 >nul
