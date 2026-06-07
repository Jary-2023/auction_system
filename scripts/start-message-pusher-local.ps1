$ErrorActionPreference = 'Stop'

$repoRoot = 'D:\edge downlode\Auction-System-main'
$messagePusherRoot = Join-Path $repoRoot 'message-pusher-master'
$goExe = 'C:\Program Files\Go\bin\go.exe'
$webDir = Join-Path $messagePusherRoot 'web'
$buildDir = Join-Path $webDir 'build'
$exePath = Join-Path $messagePusherRoot 'message-pusher-win.exe'
$port = 3010

if (-not (Test-Path $goExe)) {
    throw "Go runtime not found: $goExe"
}

if (-not (Test-Path $buildDir)) {
    Write-Host 'message-pusher web/build missing, running npm install + npm run build...'
    if (-not (Test-Path (Join-Path $webDir 'node_modules'))) {
        Push-Location $webDir
        try {
            npm install
        } finally {
            Pop-Location
        }
    }
    Push-Location $webDir
    try {
        npm run build
    } finally {
        Pop-Location
    }
}

Push-Location $messagePusherRoot
try {
    $env:GOPROXY = 'https://goproxy.cn,direct'
    & $goExe build -o $exePath
} finally {
    Pop-Location
}

$existing = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "message-pusher already listening on port $port"
    return
}

$proc = Start-Process -FilePath $goExe `
    -ArgumentList 'run', '.' `
    -WorkingDirectory $messagePusherRoot `
    -WindowStyle Hidden `
    -PassThru

Write-Host "message-pusher go run pid: $($proc.Id)"

Start-Sleep -Seconds 10

$status = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/status" -UseBasicParsing -TimeoutSec 5
Write-Host $status.Content
