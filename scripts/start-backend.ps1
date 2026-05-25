$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root 'backend'

if (-not (Test-Path $backendDir)) {
  throw "backend directory not found: $backendDir"
}

$envName = if ($env:NODE_ENV) { $env:NODE_ENV } else { 'development' }
Write-Host "Starting backend with NODE_ENV=$envName"

Set-Location $backendDir
npm run ("start:" + $envName)
