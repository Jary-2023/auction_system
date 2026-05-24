$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$inputFile = Join-Path $root 'start-auction.ps1'
$distDir = Join-Path $root 'dist'
$outputFile = Join-Path $distDir 'AuctionSystemLauncher.exe'

if (-not (Test-Path $distDir)) {
  New-Item -ItemType Directory -Path $distDir | Out-Null
}

Write-Host '==> Building AuctionSystemLauncher.exe with ps2exe'

Set-PSRepository -Name PSGallery -InstallationPolicy Trusted
Install-PackageProvider -Name NuGet -MinimumVersion 2.8.5.201 -Force -Scope CurrentUser | Out-Null

if (-not (Get-Module -ListAvailable -Name ps2exe)) {
  Write-Host '==> Installing ps2exe (CurrentUser scope)'
  Install-Module -Name ps2exe -Scope CurrentUser -Force -AllowClobber -Confirm:$false
}

Import-Module ps2exe -Force

Invoke-ps2exe -inputFile $inputFile -outputFile $outputFile -title 'Auction System Launcher' -description 'Double-click launcher for Auction System' -company 'Local' -product 'Auction System'

Write-Host "==> Done. Output: $outputFile"
