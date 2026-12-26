# HASKA Agent CLI Installer (Windows PowerShell)
# Isolated installation inside $env:HASKA_HOME (default $HOME\.haska-agent).
$ErrorActionPreference = "Stop"

$Repo = "HASKA-Company/haska-agent"
$Version = if ($env:HASKA_VERSION) { $env:HASKA_VERSION } else { "latest" }
$HaskaHome = if ($env:HASKA_HOME) { $env:HASKA_HOME } else { Join-Path $HOME ".haska-agent" }
$InstallDir = Join-Path $HaskaHome "cli"
$BinDir = Join-Path $HaskaHome "bin"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js >= 22 is required. Install from https://nodejs.org/ and re-run."
  exit 1
}

$NodeMajor = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($NodeMajor -lt 22) {
  Write-Error "Node.js >= 22 is required."
  exit 1
}

New-Item -ItemType Directory -Force -Path $InstallDir, $BinDir | Out-Null
$TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("haska-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null

try {
  $BaseUrl = if ($Version -eq "latest") { "https://github.com/$Repo/releases/latest/download" } else { "https://github.com/$Repo/releases/download/$Version" }
  $TarPath = Join-Path $TmpDir "haska-agent-cli.tar.gz"
  $SumsPath = Join-Path $TmpDir "SHA256SUMS.txt"

  Invoke-WebRequest -Uri "$BaseUrl/haska-agent-cli.tar.gz" -OutFile $TarPath
  Invoke-WebRequest -Uri "$BaseUrl/SHA256SUMS.txt" -OutFile $SumsPath

  $Expected = (Get-Content $SumsPath | Select-String "haska-agent-cli.tar.gz" | Select-Object -First 1).ToString().Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries)[0].ToLower()
  $Actual = (Get-FileHash -Algorithm SHA256 $TarPath).Hash.ToLower()
  if ($Expected -ne $Actual) {
    throw "SHA256 mismatch! Expected $Expected, got $Actual"
  }

  Remove-Item -Recurse -Force $InstallDir -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  tar -xzf $TarPath -C $InstallDir

  $Shim = "@echo off`r`nnode `"$InstallDir\packages\cli\dist\index.js`" %*`r`n"
  Set-Content -Path (Join-Path $BinDir "haska.cmd") -Value $Shim -Encoding ASCII

  Write-Host "HASKA Agent CLI installed to $InstallDir"
  Write-Host "Add $BinDir to your user PATH if needed, then run: haska doctor"
} finally {
  Remove-Item -Recurse -Force $TmpDir -ErrorAction SilentlyContinue
}
