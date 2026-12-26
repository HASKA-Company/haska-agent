param(
  [switch]$PurgeData
)
$ErrorActionPreference = "Stop"

$HaskaHome = if ($env:HASKA_HOME) { $env:HASKA_HOME } else { Join-Path $HOME ".haska-agent" }
$InstallDir = Join-Path $HaskaHome "cli"
$BinDir = Join-Path $HaskaHome "bin"

if (Test-Path $BinDir) { Remove-Item -Recurse -Force $BinDir }
if (Test-Path $InstallDir) { Remove-Item -Recurse -Force $InstallDir }

if ($PurgeData) {
  if (Test-Path $HaskaHome) {
    Remove-Item -Recurse -Force $HaskaHome
    Write-Host "Removed all HASKA Agent data: $HaskaHome"
  }
} else {
  Write-Host "Removed HASKA Agent CLI. Re-run with -PurgeData to delete config/sessions in $HaskaHome."
}
