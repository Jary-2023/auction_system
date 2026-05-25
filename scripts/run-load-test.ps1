$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root 'backend'

if (-not (Test-Path $backendDir)) {
  throw "backend directory not found: $backendDir"
}

Set-Location $backendDir
npm run load:suite
