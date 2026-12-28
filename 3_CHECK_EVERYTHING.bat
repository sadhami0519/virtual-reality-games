@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "LOG=setup_log.txt"
set "OUT=CHECK_RESULT.txt"
echo ======================================== > "%OUT%"
echo BalanceQuest System Check (%DATE% %TIME%) >> "%OUT%"
echo ======================================== >> "%OUT%"

set "HERE=%~dp0"
if not "%HERE%"=="%HERE: =%" goto :bad_path
echo %HERE% | findstr /i /c:"OneDrive" >nul
if %errorlevel%==0 goto :bad_path
echo %HERE% | findstr /i /c:"\Temp\" >nul
if %errorlevel%==0 goto :bad_path
goto :path_ok

:bad_path
call :both "STOP: Please move this folder to C:\BalanceQuest and run this file again."
pause
exit /b 1

:path_ok
for /f "delims=" %%w in ('powershell -NoProfile -Command "[System.Environment]::OSVersion.VersionString"') do set "WINVER=%%w"
powershell -NoProfile -Command "if ([System.Environment]::OSVersion.Version.Major -lt 10) { exit 1 }"
if errorlevel 1 (
  call :both "FIX THIS: Windows 10 or newer is required (%WINVER%)."
) else (
  call :both "OK: Windows (%WINVER%)"
)

node -v >nul 2>&1
if errorlevel 1 (
  call :both "FIX THIS: Node.js is not installed. Run 1_FIRST_TIME_SETUP.bat."
) else (
  for /f "delims=" %%v in ('node -v') do call :both "OK: Node.js %%v"
)

py -3.12 --version >nul 2>&1
if errorlevel 1 (
  call :both "FIX THIS: Python 3.12 is not installed. Run 1_FIRST_TIME_SETUP.bat."
) else (
  for /f "delims=" %%p in ('py -3.12 --version') do call :both "OK: %%p"
)

if exist "tools\venv\Scripts\python.exe" (
  tools\venv\Scripts\python -c "import mediapipe as mp, cv2, numpy, websockets; assert hasattr(mp,'solutions')" >nul 2>&1
  if errorlevel 1 (
    call :both "FIX THIS: Camera packages missing. Run 1_FIRST_TIME_SETUP.bat."
  ) else (
    call :both "OK: Camera tools import cleanly"
  )
) else (
  call :both "FIX THIS: Camera environment missing. Run 1_FIRST_TIME_SETUP.bat."
)

if exist "dist\index.html" (
  call :both "OK: Clinic app is built (dist exists)"
) else (
  call :both "FIX THIS: App is not built yet. Run 1_FIRST_TIME_SETUP.bat."
)

netstat -ano | findstr ":4173 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  call :both "OK: Port 4173 is in use (app may already be running)"
) else (
  call :both "OK: Port 4173 is free"
)

powershell -NoProfile -Command "$r1 = Get-NetFirewallRule -DisplayName 'BalanceQuest 4173' -ErrorAction SilentlyContinue; $r2 = Get-NetFirewallRule -DisplayName 'BalanceQuest 5173' -ErrorAction SilentlyContinue; if ($r1 -and $r2) { exit 0 } else { exit 1 }"
if errorlevel 1 (
  call :both "FIX THIS: Firewall rules missing. Run 1_FIRST_TIME_SETUP.bat as Administrator."
) else (
  call :both "OK: Firewall rules exist for 4173 and 5173"
)

set "LAPTOP_IP="
for /f "delims=" %%a in ('powershell -NoProfile -Command "$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -ExpandProperty IPAddress; $hs = $ips | Where-Object { $_ -like '192.168.137.*' } | Select-Object -First 1; if ($hs) { $hs } else { ($ips | Where-Object { $_ -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } | Select-Object -First 1) }"') do set "LAPTOP_IP=%%a"
if "%LAPTOP_IP%"=="" (
  call :both "FIX THIS: No Wi-Fi or Hotspot network address found."
  call :both "FIX THIS: Turn on Windows Mobile Hotspot or connect Wi-Fi."
) else (
  call :both "OK: Laptop address found (%LAPTOP_IP%)"
  echo %LAPTOP_IP% | findstr /b "192.168.137." >nul
  if %errorlevel%==0 (
    call :both "OK: Windows Mobile Hotspot detected"
  ) else (
    call :both "OK: Local Wi-Fi network detected"
  )
)

for /f "delims=" %%c in ('powershell -NoProfile -Command "(Get-PnpDevice -Class Camera -Status OK -ErrorAction SilentlyContinue | Measure-Object).Count"') do set "CAM_COUNT=%%c"
if "%CAM_COUNT%"=="" set "CAM_COUNT=0"
if %CAM_COUNT% GEQ 1 (
  call :both "OK: Webcam detected (%CAM_COUNT% camera device(s))"
) else (
  call :both "FIX THIS: No working webcam found. Plug in the webcam."
)

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  call :both "OK: Google Chrome is installed"
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  call :both "OK: Google Chrome is installed"
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
  call :both "OK: Google Chrome is installed"
) else (
  call :both "FIX THIS: Google Chrome not found. Install Chrome."
)

echo. >> "%OUT%"
echo COPY THIS and send it to the technical person: >> "%OUT%"
echo Date: %DATE% %TIME% >> "%OUT%"
echo Windows: %WINVER% >> "%OUT%"
if exist "%LOG%" (
  echo --- Last lines of setup_log.txt --- >> "%OUT%"
  powershell -NoProfile -Command "Get-Content '%LOG%' -Tail 15" >> "%OUT%"
)

echo.
echo COPY THIS and send it to the technical person (saved to CHECK_RESULT.txt):
type "%OUT%"
echo DONE: Check finished. >> "%LOG%"
if not defined BQ_NO_NOTEPAD start "" notepad "%OUT%"
pause
exit /b 0

:both
echo %~1
echo %~1 >> "%OUT%"
echo %~1 >> "%LOG%"
goto :eof
