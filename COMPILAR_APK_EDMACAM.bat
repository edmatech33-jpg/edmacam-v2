@echo off
title COMPILADOR AUTOMATICO - EDMACAM MOBILE APK
color 0A

echo ======================================================================
echo       COMPILADOR DE EDMACAM MOBILE APK v1.5.0 (BUILD 6)
echo ======================================================================
echo.

set "SDK_ROOT=D:\ANDROID_INSTALL\sdk"
set "BUILD_TOOLS=%SDK_ROOT%\build-tools\35.0.0"
set "PLATFORM=%SDK_ROOT%\platforms\android-36\android.jar"
set "JAVA_BIN=D:\ANDROID_INSTALL\jdk17\bin"
set "KEYSTORE=D:\EDICION COD1\TV BOX DAD\debug.keystore"

cd /d "%~dp0"

echo [1/6] Generando R.java con AAPT...
"%BUILD_TOOLS%\aapt.exe" package -f -m -J "mobile_app\gen" -M "mobile_app\AndroidManifest.xml" -S "mobile_app\res" -I "%PLATFORM%"
if %errorlevel% neq 0 ( echo ERROR en paso 1 & pause & exit /b )

echo [2/6] Compilando codigo Java...
"%JAVA_BIN%\javac.exe" -encoding UTF-8 -d "mobile_app\bin" -cp "%PLATFORM%;mobile_app\gen;mobile_app\src" "mobile_app\gen\com\edmacam\camera\R.java" mobile_app\src\com\edmacam\camera\*.java
if %errorlevel% neq 0 ( echo ERROR en paso 2 & pause & exit /b )

echo [3/6] Convirtiendo a DEX con D8...
call "%BUILD_TOOLS%\d8.bat" --min-api 21 --lib "%PLATFORM%" --output "mobile_app\bin\dex" mobile_app\bin\com\edmacam\camera\*.class
if %errorlevel% neq 0 ( echo ERROR en paso 3 & pause & exit /b )

echo [4/6] Empaquetando recursos y DEX...
"%BUILD_TOOLS%\aapt.exe" package -f -M "mobile_app\AndroidManifest.xml" -S "mobile_app\res" -I "%PLATFORM%" -F "mobile_app\bin\app.unsigned.apk"
pushd "mobile_app\bin\dex"
"%BUILD_TOOLS%\aapt.exe" add "..\app.unsigned.apk" classes.dex
popd

echo [5/6] Optimizando alineacion con Zipalign...
if exist "mobile_app\bin\app.aligned.apk" del "mobile_app\bin\app.aligned.apk"
"%BUILD_TOOLS%\zipalign.exe" -f -p 4 "mobile_app\bin\app.unsigned.apk" "mobile_app\bin\app.aligned.apk"

echo [6/6] Firmando APK con APKSigner...
call "%BUILD_TOOLS%\apksigner.bat" sign --ks "%KEYSTORE%" --ks-pass pass:android --ks-key-alias androiddebugkey --out "EdmaCamMobile.apk" "mobile_app\bin\app.aligned.apk"

if not exist "compilaciones APK" mkdir "compilaciones APK"
copy /y "EdmaCamMobile.apk" "compilaciones APK\EdmaCamMobile-v1.5.0.apk" >nul
copy /y "EdmaCamMobile.apk" "compilaciones APK\EdmaCamMobile.apk" >nul

echo.
echo ======================================================================
echo    APK GENERADA CON EXITO:
echo    - EdmaCamMobile.apk (Raiz)
echo    - compilaciones APK\EdmaCamMobile-v1.5.0.apk
echo ======================================================================
echo.
REM pause

