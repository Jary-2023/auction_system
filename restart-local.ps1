param(
  [ValidateSet('test', 'development', 'production')]
  [string]$BackendEnv = 'development',
  [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'

function Write-Step {
  param([string]$Message)
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Stop-PortProcess {
  param([int]$Port)

  $connections = @()

  try {
    $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop
  } catch {
    $connections = @()
  }

  $pids = $connections | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($processId in $pids) {
    if (-not $processId) {
      continue
    }

    try {
      $process = Get-Process -Id $processId -ErrorAction Stop
      Write-Host "Stopping PID $processId ($($process.ProcessName)) on port $Port"
      Stop-Process -Id $processId -Force
    } catch {
      Write-Host "PID $processId on port $Port is already gone"
    }
  }
}

function Wait-ForHttp {
  param(
    [string]$Url,
    [int]$TimeoutSeconds = 30
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    try {
      Invoke-WebRequest -UseBasicParsing $Url | Out-Null
      return $true
    } catch {
      Start-Sleep -Seconds 1
    }
  }

  return $false
}

function Show-LogIfExists {
  param(
    [string]$Label,
    [string]$Path
  )

  if (Test-Path $Path) {
    Write-Host "$Label`:"
    Get-Content -Path $Path
  }
}

function Get-BackendStartScript {
  param([string]$EnvironmentName)

  switch ($EnvironmentName) {
    'test' { return 'start:test' }
    'development' { return 'start:dev' }
    'production' { return 'start:prod' }
    default { throw "Unsupported backend environment: $EnvironmentName" }
  }
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root 'backend'
$frontendDir = Join-Path $root 'frontend'
$backendPort = 3001
$frontendPort = 5173
$backendHealthUrl = "http://127.0.0.1:$backendPort/api/health"
$frontendUrl = "http://127.0.0.1:$frontendPort"
$runStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backendLog = Join-Path $backendDir "startup-$BackendEnv-$runStamp.log"
$backendErrorLog = Join-Path $backendDir "startup-$BackendEnv-$runStamp.err.log"
$frontendLog = Join-Path $frontendDir "startup-$runStamp.log"
$frontendErrorLog = Join-Path $frontendDir "startup-$runStamp.err.log"
$backendStartScript = Get-BackendStartScript -EnvironmentName $BackendEnv

if (-not (Test-Path $backendDir) -or -not (Test-Path $frontendDir)) {
  throw 'Cannot find backend or frontend directory from project root.'
}

Write-Step "Stopping existing frontend/backend on ports $frontendPort and $backendPort"
Stop-PortProcess -Port $frontendPort
Stop-PortProcess -Port $backendPort

Write-Step "Starting backend ($BackendEnv)"
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "npm run $backendStartScript" -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput $backendLog -RedirectStandardError $backendErrorLog

if (-not (Wait-ForHttp -Url $backendHealthUrl -TimeoutSeconds 45)) {
  Show-LogIfExists -Label 'Backend log' -Path $backendLog
  Show-LogIfExists -Label 'Backend error log' -Path $backendErrorLog
  throw "Backend did not become healthy on $backendHealthUrl"
}

Write-Step 'Starting frontend'
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm run dev' -WorkingDirectory $frontendDir -WindowStyle Hidden -RedirectStandardOutput $frontendLog -RedirectStandardError $frontendErrorLog

if (-not (Wait-ForHttp -Url $frontendUrl -TimeoutSeconds 60)) {
  Show-LogIfExists -Label 'Frontend log' -Path $frontendLog
  Show-LogIfExists -Label 'Frontend error log' -Path $frontendErrorLog
  throw "Frontend did not become reachable on $frontendUrl"
}

Write-Step 'Frontend and backend are running'
Write-Host "Frontend: http://localhost:$frontendPort"
Write-Host "Backend health: http://localhost:$backendPort/api/health"
Write-Host "Backend environment: $BackendEnv"
Write-Host "Backend log: $backendLog"
Write-Host "Frontend log: $frontendLog"

if ($OpenBrowser) {
  Start-Process "http://localhost:$frontendPort"
}
