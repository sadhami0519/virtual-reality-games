@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "LOG=setup_log.txt"
echo ======================================== > "%LOG%"
echo BalanceQuest First Time Setup (%DATE% %TIME%) >> "%LOG%"
echo ======================================== >> "%LOG%"

call :log "Checking folder location..."
set "HERE=%~dp0"
if not "%HERE%"=="%HERE: =%" goto :bad_path
echo %HERE% | findstr /i /c:"OneDrive" >nul
if %errorlevel%==0 goto :bad_path
echo %HERE% | findstr /i /c:"\Temp\" >nul
if %errorlevel%==0 goto :bad_path
goto :path_ok

:bad_path
call :log "STOP: Please move this folder to C:\BalanceQuest and run this file again."
pause
exit /b 1

:path_ok
call :log "Step 1 of 6: Checking Windows version..."
powershell -NoProfile -Command "if ([System.Environment]::OSVersion.Version.Major -lt 10) { exit 1 }"
if errorlevel 1 (
  call :log "STOP: This program needs Windows 10 or newer."
  pause
  exit /b 1
)
call :log "DONE: Windows 10 or newer."

call :log "Step 2 of 6: Checking Node.js..."
node -v >nul 2>&1
if errorlevel 1 (
  call :log "Node.js not found. Trying automatic install..."
  winget --version >nul 2>&1
  if errorlevel 1 goto :node_manual
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements >> "%LOG%" 2>&1
  if errorlevel 1 goto :node_manual
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
  node -v >nul 2>&1
  if errorlevel 1 goto :node_manual
)
for /f "delims=" %%v in ('node -v') do call :log "DONE: Node.js %%v"

call :log "Step 3 of 6: Checking Python 3.12 (Python 3.13 or newer is NOT supported)..."
py -3.12 --version >nul 2>&1
if errorlevel 1 (
  call :log "Python 3.12 not found. Trying automatic install..."
  winget --version >nul 2>&1
  if errorlevel 1 goto :py_manual
  winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements >> "%LOG%" 2>&1
  if errorlevel 1 goto :py_manual
  py -3.12 --version >nul 2>&1
  if errorlevel 1 goto :py_manual
)
for /f "delims=" %%p in ('py -3.12 --version') do call :log "DONE: %%p"

call :log "Step 4 of 6: Setting up camera tools..."
if not exist "tools\venv\Scripts\python.exe" (
  py -3.12 -m venv tools\venv >> "%LOG%" 2>&1
  if errorlevel 1 (
    call :log "STOP: Could not create Python environment. Check setup_log.txt."
    pause
    exit /b 1
  )
)
tools\venv\Scripts\python -m pip install --upgrade pip >> "%LOG%" 2>&1
tools\venv\Scripts\python -m pip install -r requirements.txt >> "%LOG%" 2>&1
if errorlevel 1 (
  call :log "STOP: Camera package install failed. Check internet connection and setup_log.txt."
  pause
  exit /b 1
)
tools\venv\Scripts\python -c "import mediapipe as mp, cv2, numpy, websockets; assert hasattr(mp,'solutions'); print('camera tools OK')" >> "%LOG%" 2>&1
if errorlevel 1 (
  call :log "STOP: Camera tools check failed. Check setup_log.txt."
  pause
  exit /b 1
)
call :log "DONE: Camera tools ready."

call :log "Step 5 of 6: Installing web app and building clinic version..."
call npm ci >> "%LOG%" 2>&1
if errorlevel 1 (
  call :log "STOP: Web package install failed. Check internet connection and setup_log.txt."
  pause
  exit /b 1
)
call npm run build:clinic >> "%LOG%" 2>&1
if errorlevel 1 (
  call :log "STOP: Clinic build failed. Check setup_log.txt."
  pause
  exit /b 1
)
call :log "DONE: Clinic app built."

call :log "Step 6 of 6: Checking Windows Firewall rules..."
net session >nul 2>&1
if errorlevel 1 (
  call :log "Asking for Administrator permission to add firewall rules..."
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b 0
)
powershell -NoProfile -Command "if (-not (Get-NetFirewallRule -DisplayName 'BalanceQuest 4173' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'BalanceQuest 4173' -Direction Inbound -Protocol TCP -LocalPort 4173 -Action Allow -Profile Any | Out-Null }" >> "%LOG%" 2>&1
powershell -NoProfile -Command "if (-not (Get-NetFirewallRule -DisplayName 'BalanceQuest 5173' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'BalanceQuest 5173' -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Any | Out-Null }" >> "%LOG%" 2>&1
call :log "DONE: Firewall rules ready."

call :log ""
call :log "ALL DONE. Next time just double-click 2_START_SESSION.bat"
pause
exit /b 0

:node_manual
call :log "STOP: Please open https://nodejs.org/ in Chrome, install the LTS version, then run this file again."
pause
exit /b 1

:py_manual
call :log "STOP: Please open https://www.python.org/downloads/ in Chrome. Choose Python 3.12 (Python 3.13 or newer is NOT supported) and tick Add python.exe to PATH, then run this file again."
pause
exit /b 1

:log
echo %~1
echo %~1 >> "%LOG%"
goto :eof
