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

if exist "%SystemRoot%\System32\regsvr32.exe" (
    "%SystemRoot%\System32\regsvr32.exe" /s "%~dp0EdmaCamFilter64.dll"
) else (
    regsvr32 /s "%~dp0EdmaCamFilter64.dll"
)

echo.
echo ========================================================
echo  LISTO: Dispositivo registrado como "edmacam PRO"
echo ========================================================
timeout /t 2 >nul
