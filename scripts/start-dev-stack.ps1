param(
  [switch]$OpenBrowser
)

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $scriptDir 'dev-common.ps1')

$root = Get-ProjectRoot -ScriptPath $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root 'backend'
$frontendDir = Join-Path $root 'frontend'
$backendOut = Join-Path $backendDir 'dev-startup.log'
$backendErr = Join-Path $backendDir 'dev-startup-error.log'
$frontendOut = Join-Path $frontendDir 'dev-startup.log'
$frontendErr = Join-Path $frontendDir 'dev-startup-error.log'

Write-Step 'Stopping old services on ports 3001 and 5173'
Stop-PortProcess -Port 3001
Stop-PortProcess -Port 5173

Write-Step 'Running backend migrations'
Push-Location $backendDir
try {
  & npm run migrate
} finally {
  Pop-Location
}

foreach ($path in @($backendOut, $backendErr, $frontendOut, $frontendErr)) {
  if (Test-Path $path) {
    Remove-Item -LiteralPath $path -Force
  }
}

Write-Step 'Starting backend on 3001'
Start-Process -FilePath 'cmd.exe' `
  -ArgumentList '/c', 'npm run start:dev' `
  -WorkingDirectory $backendDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput $backendOut `
  -RedirectStandardError $backendErr

if (-not (Wait-ForHttp -Url 'http://127.0.0.1:3001/api/ready' -TimeoutSeconds 45)) {
  if (Test-Path $backendOut) { Get-Content $backendOut }
  if (Test-Path $backendErr) { Get-Content $backendErr }
  throw 'Backend did not become ready on http://127.0.0.1:3001/api/ready'
}

Write-Step 'Starting frontend on 5173'
Start-Process -FilePath 'cmd.exe' `
  -ArgumentList '/c', 'npm run dev -- --port 5173' `
  -WorkingDirectory $frontendDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput $frontendOut `
  -RedirectStandardError $frontendErr

if (-not (Wait-ForHttp -Url 'http://127.0.0.1:5173' -TimeoutSeconds 45)) {
  if (Test-Path $frontendOut) { Get-Content $frontendOut }
  if (Test-Path $frontendErr) { Get-Content $frontendErr }
  throw 'Frontend did not become ready on http://127.0.0.1:5173'
}

Write-Step 'Stack is ready'
Write-Host 'Frontend: http://localhost:5173'
Write-Host 'Backend:  http://localhost:3001'

if ($OpenBrowser) {
  Start-Process 'http://localhost:5173'
}
