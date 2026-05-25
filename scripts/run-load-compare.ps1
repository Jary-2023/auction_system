$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root 'backend'

if (-not (Test-Path $backendDir)) {
  throw "backend directory not found: $backendDir"
}

if (-not $env:LOAD_TEST_TOKEN) {
  throw 'LOAD_TEST_TOKEN is required'
}

if (-not $env:LOAD_TEST_AUCTION_ID) {
  throw 'LOAD_TEST_AUCTION_ID is required'
}

Set-Location $backendDir
npm run load:compare
