param(
  [switch]$OpenBrowser
)

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $scriptDir 'dev-common.ps1')

$root = Get-ProjectRoot -ScriptPath $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root 'backend'

Write-Step 'Stopping old services'
& (Join-Path $scriptDir 'stop-dev-stack.ps1')

Write-Step 'Running backend migrations'
Push-Location $backendDir
try {
  & npm run migrate
  Write-Step 'Rebuilding demo seed data'
  & npm run seed:demo
} finally {
  Pop-Location
}

Write-Step 'Restarting full stack'
& (Join-Path $scriptDir 'start-dev-stack.ps1') -OpenBrowser:$OpenBrowser
