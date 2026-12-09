<#
  Starts (or confirms) the BuildMind frontend on http://localhost:4310.

  - Idempotent: if 4310 already answers, nothing is started.
  - Builds the production bundle only when dist is missing (use -Rebuild to force).
  - Runs the static server detached, so closing the terminal does not stop it.
  - Verifies the page and the runtime config answer before reporting READY.

  Usage:  powershell -ExecutionPolicy Bypass -File tools\start-frontend.ps1 [-Rebuild] [-Port 4310]
  Stop:   powershell -ExecutionPolicy Bypass -File tools\start-frontend.ps1 -Stop
#>
param(
  [int]$Port = 4310,
  [switch]$Rebuild,
  [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$dist = Join-Path $root 'dist\buildmind-frontend\browser\index.html'
$url = "http://127.0.0.1:$Port"

function Get-ServerProcess {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -match 'serve-dist\.mjs' }
}

function Test-Up {
  # Check the IPv4 loopback the static server binds to. 'localhost' may resolve to ::1 first, where a different
  # process (for example 'ng serve') can answer, which would hide a stopped static server.
  try { (Invoke-WebRequest -Uri "$url/config.json" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 }
  catch { $false }
}

function Show-ShadowWarning {
  $other = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalAddress -eq '::1' }
  if ($other) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($other[0].OwningProcess)"
    Write-Warning "Another process (pid $($other[0].OwningProcess), $($proc.Name)) listens on [::1]:$Port. Browsers using 'localhost' may reach it instead of this server. Stop it or use http://127.0.0.1:$Port."
  }
}

# The local map settings file is git-ignored and not part of the build output; copy it next to the served bundle.
function Sync-LocalConfig {
  $local = Join-Path $root 'public\config.local.json'
  $target = Join-Path $root 'dist\buildmind-frontend\browser\config.local.json'
  if ((Test-Path $local) -and (Test-Path (Split-Path $target))) { Copy-Item $local $target -Force }
}

if ($Stop) {
  Get-ServerProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Write-Output 'FRONTEND_STOPPED'
  return
}

if ($Rebuild -or -not (Test-Path $dist)) {
  Write-Output 'Building production bundle...'
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'BUILD_FAILED' }
}

Sync-LocalConfig
if (Test-Up) {
  Show-ShadowWarning
  Write-Output "FRONTEND_READY $url (already running)"
  return
}

# A stale server on another port would not answer here; do not stack duplicates.
Get-ServerProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

$env:PORT = "$Port"
Start-Process -FilePath 'node' -ArgumentList 'tools/serve-dist.mjs' -WorkingDirectory $root -WindowStyle Hidden | Out-Null

for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  if (Test-Up) { Show-ShadowWarning; Write-Output "FRONTEND_READY $url"; return }
}
throw 'FRONTEND_DID_NOT_START'
