@echo off
setlocal
chcp 65001 >nul
title VOICE Installer
cd /d "%~dp0"

rem ---- 0. Unblock downloaded files (Windows Smart App Control MOTW) ---
powershell -NoProfile -Command "Get-ChildItem -Path '%~dp0*' -Recurse | Unblock-File -ErrorAction SilentlyContinue" >nul 2>&1

echo ============================================================
set "APP_VER=1.4.3"
if exist "%~dp0VERSION" set /p APP_VER=<"%~dp0VERSION"
echo   VOICE - Speak. Clean. Write.   (Installer v%APP_VER%)
echo ============================================================
echo.

rem Canonical per-user application installation directory
set "TARGET=%LOCALAPPDATA%\Programs\VOICE"
set "LEGACY_TARGET=%LOCALAPPDATA%\VOICE-App"
set "USER_DATA=%APPDATA%\VOICE"

if not exist "%USER_DATA%" mkdir "%USER_DATA%" >nul 2>&1

rem Migrate legacy user settings from VOICE-App if present
if exist "%LEGACY_TARGET%\voice_settings.json" (
    if not exist "%USER_DATA%\voice_settings.json" (
        copy /Y "%LEGACY_TARGET%\voice_settings.json" "%USER_DATA%\" >nul 2>&1
    )
)
if exist "%LEGACY_TARGET%\clones" (
    if not exist "%USER_DATA%\clones" (
        xcopy /E /I /Y /Q "%LEGACY_TARGET%\clones" "%USER_DATA%\clones" >nul 2>&1
    )
)

if "%~1"=="--repair" (
    echo [*] Running in REPAIR mode: rebuilding virtual environment...
    if exist "%TARGET%\.venv" rd /s /q "%TARGET%\.venv" >nul 2>&1
)
if "%~1"=="repair" (
    echo [*] Running in REPAIR mode: rebuilding virtual environment...
    if exist "%TARGET%\.venv" rd /s /q "%TARGET%\.venv" >nul 2>&1
)

rem ---- Check if standalone bundled Python runtime exists in installer ---
if exist "%~dp0runtime\pythonw.exe" (
    echo [1/4] Found bundled standalone Python runtime.
    goto have_runtime
)
if exist "%~dp0runtime\Scripts\pythonw.exe" (
    echo [1/4] Found bundled standalone Python runtime.
    goto have_runtime
)
if exist "%TARGET%\runtime\pythonw.exe" (
    echo [1/4] Existing standalone Python runtime detected.
    goto have_runtime
)

rem ---- 1. Find Python 3.10+ on host if no bundled runtime --------------
set "PY="

rem Check py -3 launcher
py -3 -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>&1
if not errorlevel 1 (
    set "PY=py -3"
    goto have_python
)

rem Check python command in PATH
python -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>&1
if not errorlevel 1 (
    set "PY=python"
    goto have_python
)

rem Check python3 command in PATH
python3 -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>&1
if not errorlevel 1 (
    set "PY=python3"
    goto have_python
)

rem Check WindowsApps Microsoft Store Python
if exist "%LOCALAPPDATA%\Microsoft\WindowsApps\python.exe" (
    "%LOCALAPPDATA%\Microsoft\WindowsApps\python.exe" -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>&1
    if not errorlevel 1 (
        set "PY=%LOCALAPPDATA%\Microsoft\WindowsApps\python.exe"
        goto have_python
    )
)

echo [!] Python 3.10 or newer was not detected.
echo [*] Attempting automatic install via Windows Package Manager (winget)...
winget --version >nul 2>&1
if not errorlevel 1 (
    winget install Python.Python.3.12 --silent --accept-package-agreements --accept-source-agreements
    if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" (
        set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
        goto have_python
    )
    if exist "%ProgramFiles%\Python312\python.exe" (
        set "PY=%ProgramFiles%\Python312\python.exe"
        goto have_python
    )
    py -3 -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>&1
    if not errorlevel 1 (
        set "PY=py -3"
        goto have_python
    )
    python -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>&1
    if not errorlevel 1 (
        set "PY=python"
        goto have_python
    )
)

echo.
echo [!] Python 3.10+ installation is required to run VOICE.
echo     Please download and install Python from:
echo     https://www.python.org/downloads/
echo.
echo     IMPORTANT: During Python setup, make sure to check:
echo       1. [x] Add python.exe to PATH
echo       2. [x] tcl/tk and IDLE (required for floating FlowBar)
echo.
echo     After installing Python, run Install-VOICE.bat again.
echo.
pause
exit /b 1

:have_python
echo [1/4] Python found: %PY%

:have_runtime
rem ---- 1b. Stop any running VOICE engine so new code takes effect ------
echo [*] Stopping running VOICE engines ...
powershell -NoProfile -Command "$sf = \"$env:APPDATA\VOICE\session.json\"; $tk = if (Test-Path $sf) { try { (Get-Content $sf | ConvertFrom-Json).token } catch { '' } } else { '' }; $qh = if ($tk) { @{ 'X-Session-Token' = $tk } } else { @{} }; try { Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/quit' -Method Post -Headers $qh -TimeoutSec 2 } catch { }" >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*VOICE*tts_server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
ping 127.0.0.1 -n 3 >nul

rem ---- 2. Copy app files ------------------------------------------------
echo [2/4] Copying files to %TARGET% ...
if not exist "%TARGET%" mkdir "%TARGET%"
if exist "%~dp0out" xcopy /E /I /Y /Q "%~dp0out" "%TARGET%\out" >nul
if exist "%~dp0public" xcopy /E /I /Y /Q "%~dp0public" "%TARGET%\public" >nul
if exist "%~dp0tools" xcopy /E /I /Y /Q "%~dp0tools" "%TARGET%\tools" >nul
if exist "%~dp0models" xcopy /E /I /Y /Q "%~dp0models" "%TARGET%\models" >nul
if exist "%~dp0runtime" xcopy /E /I /Y /Q "%~dp0runtime" "%TARGET%\runtime" >nul

for %%F in (dsp_compat.py tts_server.py voice_core.py voice_dsp.py mongolian_grammar.py voice_cloning.py audio_separator.py karaoke_ass.py auto_updater.py requirements.txt requirements-tray.txt requirements-offline.txt VERSION Start-VOICE.bat Uninstall-VOICE.bat make-shortcut.ps1 README.md LICENSE Diagnose-VOICE.bat diagnose_flowbar.py) do (
    if exist "%~dp0%%F" copy /Y "%~dp0%%F" "%TARGET%\" >nul
)

rem Clean up any blocked legacy files if present
if exist "%TARGET%\VOICE-Silent.vbs" del /f /q "%TARGET%\VOICE-Silent.vbs" >nul 2>&1
if exist "%TARGET%\VOICE.exe" del /f /q "%TARGET%\VOICE.exe" >nul 2>&1
powershell -NoProfile -Command "Get-ChildItem -Path '%TARGET%\*' -Recurse | Unblock-File -ErrorAction SilentlyContinue" >nul 2>&1

rem If bundled runtime exists, skip venv creation entirely!
if exist "%TARGET%\runtime\pythonw.exe" (
    echo [3/4] Standalone Python runtime configured.
    goto make_shortcut
)

rem ---- 3. Private virtual environment + dependencies ------------------------
echo [3/4] Setting up private Python environment (first time only) ...
if not exist "%TARGET%\.venv\Scripts\pythonw.exe" (
    %PY% -m venv "%TARGET%\.venv"
    if errorlevel 1 goto fail
)
"%TARGET%\.venv\Scripts\python.exe" -m pip install --disable-pip-version-check --quiet --upgrade pip
if errorlevel 1 echo [!] pip upgrade skipped ^(not fatal^).
"%TARGET%\.venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r "%TARGET%\requirements.txt"
if errorlevel 1 goto fail
if exist "%TARGET%\requirements-tray.txt" (
    "%TARGET%\.venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r "%TARGET%\requirements-tray.txt"
)

rem Verify tkinter is available for floating FlowBar
"%TARGET%\.venv\Scripts\python.exe" -c "import tkinter" >nul 2>&1
if errorlevel 1 (
    echo.
    echo [!] WARNING: Python was installed without Tcl/Tk.
    echo     The floating FlowBar will not appear until Python is reinstalled
    echo     with "tcl/tk and IDLE" checked.
    echo.
)

:make_shortcut
rem ---- 4. Desktop shortcut + start ------------------------------------------
echo [4/4] Creating Desktop shortcut ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%TARGET%\make-shortcut.ps1" -AppDir "%TARGET%"

echo.
echo ============================================================
echo   Installation complete! Starting VOICE ...
echo ============================================================
echo.
start "" "%TARGET%\Start-VOICE.bat"
exit /b 0

:fail
echo.
echo [!] Installation failed. Check your internet connection and try again.
pause
exit /b 1
