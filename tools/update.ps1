param(
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$logPath = Join-Path $root 'update_log.txt'
[System.IO.File]::WriteAllText($logPath, "", [System.Text.Encoding]::ASCII)

function Say {
  param([string]$Text)
  Write-Host $Text
  [System.IO.File]::AppendAllText($logPath, $Text + "`r`n", [System.Text.Encoding]::ASCII)
}

function Fail-Stop {
  param([string]$Text)
  Say $Text
  exit 1
}

function Get-HashOrEmpty {
  param([string]$Path)
  if (Test-Path $Path) {
    return (Get-FileHash -Path $Path -Algorithm SHA256).Hash
  }
  return ''
}

function Convert-TreeToCrlf {
  param([string]$BaseDir)
  $files = Get-ChildItem -Path $BaseDir -Include *.bat,*.ps1 -Recurse -File -ErrorAction SilentlyContinue
  foreach ($f in $files) {
    if ($f.FullName -match '\\(node_modules|dist|tools\\venv|_backup)\\') { continue }
    $txt = [System.IO.File]::ReadAllText($f.FullName)
    $crlf = [System.Text.RegularExpressions.Regex]::Replace($txt, "\r?\n", "`r`n")
    [System.IO.File]::WriteAllText($f.FullName, $crlf, [System.Text.Encoding]::ASCII)
  }
}

# Step 1 of 7: folder path and port 4173
Say "Step 1 of 7: Checking folder location and open windows..."
if ($root -match ' ' -or $root -match 'OneDrive') {
  Fail-Stop "Please move this folder to C:\BalanceQuest"
}

$portBusy = $false
$listener = $null
try {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 4173)
  $listener.Start()
} catch [System.Net.Sockets.SocketException] {
  if ($_.Exception.SocketErrorCode -eq [System.Net.Sockets.SocketError]::AddressAlreadyInUse) {
    $portBusy = $true
  } else {
    $ns = cmd /c 'netstat -ano | findstr ":4173 " | findstr "LISTENING"' 2>$null
    if ($ns) { $portBusy = $true }
  }
} catch {
} finally {
  if ($listener) {
    try { $listener.Stop() } catch {}
  }
}
if ($portBusy) {
  Fail-Stop "Please close the two black windows first"
}

# Step 2 of 7: update_source.txt
Say "Step 2 of 7: Checking update settings..."
$sourceFile = Join-Path $root 'update_source.txt'
if (-not (Test-Path $sourceFile)) {
  Fail-Stop "The updater is not set up yet. Please tell the technical person."
}
$sourceRepo = ([System.IO.File]::ReadAllText($sourceFile)).Trim()
if ([string]::IsNullOrWhiteSpace($sourceRepo) -or $sourceRepo -eq 'REPLACE_WITH_OWNER/REPO') {
  Fail-Stop "The updater is not set up yet. Please tell the technical person."
}

# Step 3 of 7: check installed vs latest version
Say "Step 3 of 7: Checking for a newer version..."
$versionFile = Join-Path $root 'VERSION.txt'
if (-not (Test-Path $versionFile)) {
  Fail-Stop "Cannot find the installed version number. Please tell the technical person."
}
$installedStr = ([System.IO.File]::ReadAllText($versionFile)).Trim()

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$release = $null
try {
  $release = Invoke-RestMethod -Uri ("https://api.github.com/repos/" + $sourceRepo + "/releases/latest") -Headers @{ 'User-Agent' = 'BalanceQuest-Updater' } -TimeoutSec 20
} catch {
  Fail-Stop "No internet connection, or GitHub is not reachable. Connect to the internet and try again."
}

if (-not $release -or -not $release.tag_name -or -not $release.zipball_url) {
  Fail-Stop "No internet connection, or GitHub is not reachable. Connect to the internet and try again."
}

$latestStr = ($release.tag_name -replace '^v', '').Trim()
$zipUrl = $release.zipball_url

try {
  $installedVer = [version]$installedStr
  $latestVer = [version]$latestStr
} catch {
  Fail-Stop "The version number could not be read. Please tell the technical person."
}

if ($installedVer -ge $latestVer) {
  Say ("You already have the newest version (" + $installedStr + ").")
  Say "DONE"
  exit 0
}

if ($DryRun) {
  Say ("Dry run: a newer version (" + $latestStr + ") is available (installed: " + $installedStr + ").")
  Say "Dry run: would download the update, back up current files, install new files, rebuild if needed, and finish."
  Say "DONE"
  exit 0
}

# Step 4 of 7: download and unpack
Say ("Step 4 of 7: Downloading version " + $latestStr + "...")
$tempDir = Join-Path $env:TEMP ("bq_update_" + (Get-Date -Format 'yyyyMMdd_HHmmss'))
$zipFile = Join-Path $tempDir 'release.zip'
$extractDir = Join-Path $tempDir 'unpacked'
New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
New-Item -ItemType Directory -Path $extractDir -Force | Out-Null

try {
  Invoke-WebRequest -Uri $zipUrl -OutFile $zipFile -Headers @{ 'User-Agent' = 'BalanceQuest-Updater' } -TimeoutSec 60 -UseBasicParsing
} catch {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop "No internet connection, or GitHub is not reachable. Connect to the internet and try again."
}

if (-not (Test-Path $zipFile) -or (Get-Item $zipFile).Length -le 102400) {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop "The downloaded update file was incomplete. Please try again."
}

try {
  Expand-Archive -Path $zipFile -DestinationPath $extractDir -Force
} catch {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop "Could not open the downloaded update file. Please try again."
}

$topDirs = @(Get-ChildItem -Path $extractDir -Directory)
if ($topDirs.Count -ne 1) {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop "The downloaded update did not have the expected folders. Please tell the technical person."
}
$srcRoot = $topDirs[0].FullName
if (-not (Test-Path (Join-Path $srcRoot 'package.json')) -or -not (Test-Path (Join-Path $srcRoot 'src'))) {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop "The downloaded update is missing required files. Please tell the technical person."
}

# Files that are replaced (never touch update_source.txt, UPDATE.bat, node_modules, dist, tools\venv, tools\reports, logs, _backup, logs/exports)
$singleFiles = @(
  'index.html',
  'vite.config.js',
  'package.json',
  'package-lock.json',
  'requirements.txt',
  '.env.clinic',
  'CHANGELOG.md',
  '1_FIRST_TIME_SETUP.bat',
  '2_START_SESSION.bat',
  '3_CHECK_EVERYTHING.bat',
  'START_HERE.txt',
  'MANUAL_TESTS.md',
  'LIVE_CHECKS.md',
  'README.md',
  'CLINIC_SESSION_GUIDE.md'
)
$backupOnlyFiles = @('VERSION.txt', 'update_source.txt')

$backupRoot = Join-Path $root '_backup'
$backupDir = Join-Path $backupRoot $installedStr
$updateStart = Get-Date
$oldPkgLockHash = Get-HashOrEmpty (Join-Path $root 'package-lock.json')
$oldReqHash = Get-HashOrEmpty (Join-Path $root 'requirements.txt')

# Step 5 of 7: back up current files
Say "Step 5 of 7: Saving a backup of your current version..."
try {
  if (Test-Path $backupDir) {
    Remove-Item -Path $backupDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

  if (Test-Path (Join-Path $root 'src')) {
    & robocopy (Join-Path $root 'src') (Join-Path $backupDir 'src') /MIR /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Backup of src failed" }
  }
  if (Test-Path (Join-Path $root 'tools')) {
    & robocopy (Join-Path $root 'tools') (Join-Path $backupDir 'tools') /MIR /XD venv reports /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Backup of tools failed" }
  }
  foreach ($f in ($singleFiles + $backupOnlyFiles)) {
    $srcF = Join-Path $root $f
    if (Test-Path $srcF) {
      Copy-Item -Path $srcF -Destination (Join-Path $backupDir $f) -Force
    }
  }

  # Keep only the 2 newest backups
  $allBackups = @(Get-ChildItem -Path $backupRoot -Directory | Sort-Object LastWriteTime -Descending)
  if ($allBackups.Count -gt 2) {
    $allBackups | Select-Object -Skip 2 | Remove-Item -Recurse -Force
  }
} catch {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop "Could not save a backup before updating. Nothing was changed. Please send update_log.txt to the technical person."
}

# Step 6 of 7: install new files and rebuild
Say "Step 6 of 7: Installing new files and preparing the app..."
$step6Failed = $false
try {
  & robocopy (Join-Path $srcRoot 'src') (Join-Path $root 'src') /MIR /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copy of src failed" }

  if (Test-Path (Join-Path $srcRoot 'tools')) {
    & robocopy (Join-Path $srcRoot 'tools') (Join-Path $root 'tools') /MIR /XD venv reports /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Copy of tools failed" }
  }

  foreach ($f in $singleFiles) {
    $newF = Join-Path $srcRoot $f
    if (Test-Path $newF) {
      Copy-Item -Path $newF -Destination (Join-Path $root $f) -Force
    }
  }

  Convert-TreeToCrlf -BaseDir $root

  $newPkgLockHash = Get-HashOrEmpty (Join-Path $root 'package-lock.json')
  if ($newPkgLockHash -ne $oldPkgLockHash) {
    Say "Updating app libraries..."
    & npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
  }

  $newReqHash = Get-HashOrEmpty (Join-Path $root 'requirements.txt')
  $venvPy = Join-Path $root 'tools\venv\Scripts\python.exe'
  if ($newReqHash -ne $oldReqHash -and (Test-Path $venvPy)) {
    Say "Updating camera tools..."
    & $venvPy -m pip install -r (Join-Path $root 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw "pip install failed" }
  }

  & npm run build:clinic
  if ($LASTEXITCODE -ne 0) { throw "build:clinic failed" }

  $distIndex = Join-Path $root 'dist\index.html'
  if (-not (Test-Path $distIndex)) { throw "dist\index.html missing" }
  if ((Get-Item $distIndex).LastWriteTime -lt $updateStart.AddSeconds(-2)) {
    throw "dist\index.html was not refreshed"
  }
} catch {
  $step6Failed = $true
  Say ("Update problem: " + $_.Exception.Message)
}

# Step 7 of 7: finish or restore
Say "Step 7 of 7: Finishing up..."
if ($step6Failed) {
  try {
    if (Test-Path (Join-Path $backupDir 'src')) {
      & robocopy (Join-Path $backupDir 'src') (Join-Path $root 'src') /MIR /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
    }
    if (Test-Path (Join-Path $backupDir 'tools')) {
      & robocopy (Join-Path $backupDir 'tools') (Join-Path $root 'tools') /MIR /XD venv reports /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
    }
    foreach ($f in ($singleFiles + $backupOnlyFiles)) {
      $bakF = Join-Path $backupDir $f
      if (Test-Path $bakF) {
        Copy-Item -Path $bakF -Destination (Join-Path $root $f) -Force
      }
    }
    Convert-TreeToCrlf -BaseDir $root
    & npm run build:clinic | Out-Null
  } catch {
    Say ("Restore warning: " + $_.Exception.Message)
  }
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Fail-Stop ("STOP: the update did not work. Your old version (" + $installedStr + ") has been put back. Please send the file update_log.txt to the technical person.")
}

[System.IO.File]::WriteAllText($versionFile, $latestStr, [System.Text.Encoding]::ASCII)
Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue

Say ("UPDATED to version " + $latestStr + ".")
$changelogPath = Join-Path $root 'CHANGELOG.md'
if (Test-Path $changelogPath) {
  Say "What is new"
  $lines = [System.IO.File]::ReadAllLines($changelogPath)
  $inSection = $false
  $shown = 0
  foreach ($line in $lines) {
    if ($line -match ("^##\s+" + [regex]::Escape($latestStr))) {
      $inSection = $true
      continue
    }
    if ($inSection -and $line -match '^##\s+') {
      break
    }
    if ($inSection) {
      Say $line
      $shown++
      if ($shown -ge 15) { break }
    }
  }
}

Say "DONE"
exit 0
