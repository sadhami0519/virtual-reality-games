@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "LOG=setup_log.txt"
echo ======================================== >> "%LOG%"
echo BalanceQuest Start Session (%DATE% %TIME%) >> "%LOG%"

set "HERE=%~dp0"
if not "%HERE%"=="%HERE: =%" goto :bad_path
echo %HERE% | findstr /i /c:"OneDrive" >nul
if %errorlevel%==0 goto :bad_path
echo %HERE% | findstr /i /c:"\Temp\" >nul
if %errorlevel%==0 goto :bad_path
goto :path_ok

:bad_path
echo STOP: Please move this folder to C:\BalanceQuest and run this file again.
echo STOP: Please move this folder to C:\BalanceQuest and run this file again. >> "%LOG%"
pause
exit /b 1

:path_ok
netstat -ano | findstr ":4173 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo STOP: Another copy is already running. Close it first.
  echo STOP: Another copy is already running. Close it first. >> "%LOG%"
  pause
  exit /b 1
)

for /f "delims=" %%a in ('powershell -NoProfile -Command "$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -ExpandProperty IPAddress; $hs = $ips | Where-Object { $_ -like '192.168.137.*' } | Select-Object -First 1; if ($hs) { $hs } else { ($ips | Where-Object { $_ -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } | Select-Object -First 1) }"') do set "LAPTOP_IP=%%a"

if "%LAPTOP_IP%"=="" (
  echo STOP: Could not find a Wi-Fi or Hotspot network address. Turn on Mobile Hotspot or connect Wi-Fi, then try again.
  echo STOP: Could not find laptop IPv4 address. >> "%LOG%"
  pause
  exit /b 1
)

set "PHONE_URL=https://%LAPTOP_IP%:4173"
(
  echo ============================================================
  echo   %PHONE_URL%
  echo ============================================================
  echo Type this into Chrome on the phone.
  echo Phone and laptop must be on the same network.
  echo A warning page will appear; tap Advanced, then Proceed.
) > START_ADDRESS.txt

type START_ADDRESS.txt
type START_ADDRESS.txt >> "%LOG%"
start "" notepad START_ADDRESS.txt

start "BalanceQuest app" cmd /k "npm run clinic"
start "BalanceQuest camera" cmd /k "tools\venv\Scripts\python tools\tracker.py"

echo.
echo WHAT TO DO NOW:
echo 1. Put the phone address (%PHONE_URL%) into Chrome on the phone.
echo 2. Check that the camera window shows your hands clearly.
echo 3. Helper keys in the camera window: p=pause, s=stop, b=back, c=recentre, d=save report, n=next camera, q=quit.
echo 4. To finish after the session, close both black windows.
echo DONE: Session windows started (%PHONE_URL%). >> "%LOG%"
pause
