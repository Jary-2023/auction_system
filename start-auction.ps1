$ErrorActionPreference = 'Stop'

# Resolve project root: when compiled as EXE, script sits in dist/ and project root is parent folder.
$exeDir = [System.IO.Path]::GetDirectoryName([System.Reflection.Assembly]::GetExecutingAssembly().Location)
if (-not $exeDir) {
  $exeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
}
$root = Resolve-Path (Join-Path $exeDir '..')

$backendDir = Join-Path $root 'backend'
$frontendDir = Join-Path $root 'frontend'
$redisExe = 'C:\Program Files\Memurai\memurai-cli.exe'

if (-not (Test-Path $backendDir) -or -not (Test-Path $frontendDir)) {
  Write-Host "Cannot find backend/frontend folders."
  Write-Host "Expected: $backendDir and $frontendDir"
  Read-Host "Press Enter to exit"
  exit 1
}

Write-Host 'Starting backend...'
if (Test-Path $redisExe) {
  Write-Host 'Redis detected via Memurai. Backend will use redis://127.0.0.1:6379'
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c set REDIS_URL=redis://127.0.0.1:6379 && npm start' -WorkingDirectory $backendDir
} else {
  Write-Host 'Redis not detected. Backend will run in memory cache mode.'
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c npm start' -WorkingDirectory $backendDir
}

Start-Sleep -Seconds 3

Write-Host 'Starting frontend...'
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c npm start' -WorkingDirectory $frontendDir

Start-Sleep -Seconds 8
Start-Process 'http://localhost:3000'

Write-Host 'Auction system started.'
Write-Host 'You can close this window. Backend/Frontend are running in their own terminals.'
Read-Host 'Press Enter to exit launcher'
