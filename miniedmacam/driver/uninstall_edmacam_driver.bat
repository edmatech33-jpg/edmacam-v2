@echo off
title Desinstalar Driver - edmacam PRO
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process cmd -ArgumentList '/c \"\"%~f0\"\"' -Verb RunAs"
    exit /B
)

cd /d "%~dp0"
if exist "%SystemRoot%\SysWOW64\regsvr32.exe" (
    "%SystemRoot%\SysWOW64\regsvr32.exe" /s /u "%~dp0EdmaCamFilter32.dll"
) else (
    regsvr32 /s /u "%~dp0EdmaCamFilter32.dll"
)

if exist "%SystemRoot%\System32\regsvr32.exe" (
    "%SystemRoot%\System32\regsvr32.exe" /s /u "%~dp0EdmaCamFilter64.dll"
    if exist "%~dp0EdmaCamMFSource.dll" (
        "%SystemRoot%\System32\regsvr32.exe" /s /u "%~dp0EdmaCamMFSource.dll"
    )
) else (
    regsvr32 /s /u "%~dp0EdmaCamFilter64.dll"
    if exist "%~dp0EdmaCamMFSource.dll" (
        regsvr32 /s /u "%~dp0EdmaCamMFSource.dll"
    )
)
echo Driver de camara edmacam PRO desinstalado.
