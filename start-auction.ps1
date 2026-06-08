$ErrorActionPreference = 'Stop'

function Resolve-ProjectRoot {
  param([string]$BaseDir)

  $candidates = @(
    $BaseDir,
    (Join-Path $BaseDir '..')
  )

  foreach ($candidate in $candidates) {
    try {
      $resolved = (Resolve-Path $candidate).Path
    } catch {
      continue
    }

    if ((Test-Path (Join-Path $resolved 'backend')) -and (Test-Path (Join-Path $resolved 'frontend'))) {
      return $resolved
    }
  }

  throw 'Cannot locate project root containing backend and frontend.'
}

$baseDir = $null
try {
  $assemblyLocation = [System.Reflection.Assembly]::GetExecutingAssembly().Location
  if ($assemblyLocation) {
    $baseDir = [System.IO.Path]::GetDirectoryName($assemblyLocation)
  }
} catch {
  $baseDir = $null
}

if (-not $baseDir) {
  $baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
}

$root = Resolve-ProjectRoot -BaseDir $baseDir
$restartScript = Join-Path $root 'restart-local.ps1'

if (-not (Test-Path $restartScript)) {
  throw "Cannot find restart script: $restartScript"
}

& powershell.exe -ExecutionPolicy Bypass -File $restartScript -BackendEnv development -OpenBrowser

if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
