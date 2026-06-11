@echo off
rem ==============================================================
rem  Auto Zoom for Premiere Pro - Windows installer
rem  Installs for the current user only. No admin rights needed.
rem  If anything fails this window stays open - send a photo of it
rem  to whoever gave you the plugin.
rem
rem  Test override: set AUTOZOOM_EXTENSIONS_DIR to install into a
rem  different folder; registry writes are skipped in that mode.
rem ==============================================================
setlocal

set "SRC=%~dp0AutoZoom"
set "EXTDIR=%APPDATA%\Adobe\CEP\extensions"
set "SKIPREG="
if defined AUTOZOOM_EXTENSIONS_DIR set "EXTDIR=%AUTOZOOM_EXTENSIONS_DIR%"
if defined AUTOZOOM_EXTENSIONS_DIR set "SKIPREG=1"
set "DEST=%EXTDIR%\AutoZoom"

echo Auto Zoom installer (Windows)
echo =============================
echo.

if not defined APPDATA goto no_appdata
if not exist "%SRC%\CSXS\manifest.xml" goto no_source

if not exist "%EXTDIR%" mkdir "%EXTDIR%"
if not exist "%EXTDIR%" goto no_extdir

rem Idempotent: remove any previous install before copying.
if exist "%DEST%" rmdir /S /Q "%DEST%"
if exist "%DEST%" goto locked

xcopy "%SRC%" "%DEST%" /E /I /Q /Y >nul
if errorlevel 1 goto copy_failed
if not exist "%DEST%\CSXS\manifest.xml" goto copy_failed

if defined SKIPREG goto skip_reg

rem Lets Premiere load panels that are not from the Adobe marketplace.
rem Per-user values; both CSXS versions Premiere 2024/2025 may read.
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
if errorlevel 1 goto reg_failed
reg add "HKCU\Software\Adobe\CSXS.12" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
if errorlevel 1 goto reg_failed
goto installed

:skip_reg
echo (test mode: skipped the registry writes)

:installed
echo.
echo Done! Auto Zoom is installed.
echo.
echo Next steps:
echo   1. Close Premiere Pro completely if it is open.
echo   2. Open Premiere Pro and any project.
echo   3. Top menu: Window ^> Extensions ^> Auto Zoom.
echo.
pause
exit /b 0

:no_appdata
echo *** INSTALL FAILED: Windows did not provide the APPDATA folder.
echo *** This is unusual - send a photo of this window for help.
goto fail

:no_source
echo *** INSTALL FAILED: the AutoZoom folder is missing next to this file.
echo.
echo *** Most likely this was run from INSIDE the zip. Right-click the
echo *** downloaded zip, choose "Extract All...", open the extracted
echo *** folder, and double-click "Install Auto Zoom.bat" in there.
goto fail

:no_extdir
echo *** INSTALL FAILED: could not create this folder:
echo ***   %EXTDIR%
goto fail

:locked
echo *** INSTALL FAILED: could not replace the old install at:
echo ***   %DEST%
echo *** Close Premiere Pro completely and run this installer again.
goto fail

:copy_failed
echo *** INSTALL FAILED: could not copy the extension files to:
echo ***   %DEST%
goto fail

:reg_failed
echo *** INSTALL FAILED: could not write the Adobe PlayerDebugMode
echo *** registry value under HKCU\Software\Adobe.
goto fail

:fail
echo.
echo *** Send a photo of this whole window to whoever gave you the
echo *** plugin so they can see the exact error above.
echo.
pause
exit /b 1
