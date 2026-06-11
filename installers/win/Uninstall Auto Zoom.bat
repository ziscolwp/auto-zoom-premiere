@echo off
rem Removes the Auto Zoom panel for the current user. Double-click to run.
rem Leaves the Adobe PlayerDebugMode registry value alone - other panels
rem may rely on it.
setlocal

set "EXTDIR=%APPDATA%\Adobe\CEP\extensions"
if defined AUTOZOOM_EXTENSIONS_DIR set "EXTDIR=%AUTOZOOM_EXTENSIONS_DIR%"
set "DEST=%EXTDIR%\AutoZoom"

echo Auto Zoom uninstaller (Windows)
echo ===============================
echo.

if not exist "%DEST%" goto not_installed

rmdir /S /Q "%DEST%"
if exist "%DEST%" goto locked

echo Removed:
echo   %DEST%
echo.
echo Restart Premiere Pro and the panel will be gone.
echo.
pause
exit /b 0

:not_installed
echo Auto Zoom was not installed - nothing at:
echo   %DEST%
echo.
pause
exit /b 0

:locked
echo *** Could not remove:
echo ***   %DEST%
echo *** Close Premiere Pro completely and run this again.
echo.
pause
exit /b 1
