$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $scriptDir 'dev-common.ps1')

Write-Step 'Stopping frontend and backend'
Stop-PortProcess -Port 5173
Stop-PortProcess -Port 3001

Write-Host 'Stopped services on 5173 and 3001'
