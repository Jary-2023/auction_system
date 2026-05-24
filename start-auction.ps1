$ErrorActionPreference = 'Stop'

# Resolve project root: when compiled as EXE, script sits in dist/ and project root is parent folder.
$exeDir = [System.IO.Path]::GetDirectoryName([System.Reflection.Assembly]::GetExecutingAssembly().Location)
if (-not $exeDir) {
  $exeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
}
$root = Resolve-Path (Join-Path $exeDir '..')

$backendDir = Join-Path $root 'backend'
$frontendDir = Join-Path $root 'frontend'

if (-not (Test-Path $backendDir) -or -not (Test-Path $frontendDir)) {
  Write-Host "Cannot find backend/frontend folders."
  Write-Host "Expected: $backendDir and $frontendDir"
  Read-Host "Press Enter to exit"
  exit 1
}

Write-Host 'Starting backend...'
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c npm start' -WorkingDirectory $backendDir

Start-Sleep -Seconds 3

Write-Host 'Starting frontend...'
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c npm start' -WorkingDirectory $frontendDir

Start-Sleep -Seconds 8
Start-Process 'http://localhost:3000'

Write-Host 'Auction system started.'
Write-Host 'You can close this window. Backend/Frontend are running in their own terminals.'
Read-Host 'Press Enter to exit launcher'
