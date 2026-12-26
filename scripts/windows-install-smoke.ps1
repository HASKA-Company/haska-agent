# Automated Windows First-Class Installation, Portable, Update & Uninstallation Smoke Test
# Executes against real compiled `haska-agent-win-x64-setup.exe` and `haska-agent-win-x64-portable.exe`
# on Windows (GitHub Actions windows-latest or local Windows 10/11).
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$ReleaseDir = Join-Path $RepoRoot "apps\desktop\release"
$SetupExe = Join-Path $ReleaseDir "haska-agent-win-x64-setup.exe"
$PortableExe = Join-Path $ReleaseDir "haska-agent-win-x64-portable.exe"

if (-not (Test-Path $SetupExe)) { throw "Missing setup installer: $SetupExe" }
if (-not (Test-Path $PortableExe)) { throw "Missing portable executable: $PortableExe" }

$UserDataDir = Join-Path $env:USERPROFILE ".haska-agent"

Write-Host "=== 1. Clean Silent User-Level Setup Installation (/currentuser /S, No Admin Required) ==="
$p = Start-Process -FilePath $SetupExe -ArgumentList "/currentuser", "/S" -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "Setup installer failed with exit code $($p.ExitCode)" }
Start-Sleep -Seconds 2

Write-Host "=== 2. Verify Windows HKCU Uninstall Registry, Install Directory & Start Menu Shortcut ==="
$RegEntries = @(Get-ChildItem "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall" -ErrorAction SilentlyContinue |
  ForEach-Object { Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue } |
  Where-Object { $_.DisplayName -like "*HASKA Agent*" })
if ($RegEntries.Count -eq 0) {
  throw "Windows HKCU Uninstall registry entry not found for HASKA Agent."
}
$Reg = $RegEntries[0]
Write-Host "PASS: Uninstall registry verified (DisplayName=$($Reg.DisplayName), Publisher=$($Reg.Publisher), Version=$($Reg.DisplayVersion))"

$InstallDir = $Reg.InstallLocation
if (-not $InstallDir -and $Reg.UninstallString) {
  $UnStr = $Reg.UninstallString -replace '^"([^"]+)".*$', '$1'
  $InstallDir = Split-Path -Parent $UnStr
}
if (-not $InstallDir -or -not (Test-Path $InstallDir)) {
  throw "Could not resolve installed directory from HKCU registry. InstallLocation=$($Reg.InstallLocation), UninstallString=$($Reg.UninstallString)"
}
if (-not ($InstallDir.StartsWith($env:LOCALAPPDATA, [System.StringComparison]::OrdinalIgnoreCase))) {
  throw "Expected user-level install under $($env:LOCALAPPDATA), got: $InstallDir"
}

$InstalledExe = Join-Path $InstallDir "HASKA Agent.exe"
if (-not (Test-Path $InstalledExe)) {
  $AltExe = Get-ChildItem -Path $InstallDir -Filter "*.exe" | Where-Object { $_.Name -notlike "Uninstall*" } | Select-Object -First 1
  if (-not $AltExe) { throw "Installed application executable not found in $InstallDir" }
  $InstalledExe = $AltExe.FullName
}
$UninstallerExe = (Get-ChildItem -Path $InstallDir -Filter "Uninstall*.exe" | Select-Object -First 1).FullName
if (-not $UninstallerExe -or -not (Test-Path $UninstallerExe)) {
  throw "Uninstaller not found in $InstallDir"
}
Write-Host "PASS: User-level install verified at $InstallDir (exe=$(Split-Path -Leaf $InstalledExe), uninstaller=$(Split-Path -Leaf $UninstallerExe))"

$StartMenuCandidates = @(
  (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\HASKA\HASKA Agent.lnk"),
  (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\HASKA Agent.lnk")
)
$FoundShortcut = $StartMenuCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $FoundShortcut) {
  throw "Start Menu shortcut not found in $($StartMenuCandidates -join ' or ')"
}
Write-Host "PASS: Start Menu shortcut verified at $FoundShortcut"

Write-Host "=== 3. Launch Installed Application (--smoke-verify) & Verify Persistence ==="
$SmokeJsonFile = Join-Path ([System.IO.Path]::GetTempPath()) "haska-installed-smoke.json"
Remove-Item -Force $SmokeJsonFile -ErrorAction SilentlyContinue
$pSmoke = Start-Process -FilePath $InstalledExe -ArgumentList "--smoke-verify", "--smoke-output=$SmokeJsonFile" -Wait -PassThru
if ($pSmoke.ExitCode -ne 0) { throw "Installed app smoke-verify failed with exit code $($pSmoke.ExitCode)" }
if (-not (Test-Path $SmokeJsonFile)) { throw "Installed app did not write smoke output file: $SmokeJsonFile" }
$SmokeObj = (Get-Content $SmokeJsonFile -Raw) | ConvertFrom-Json
if (-not $SmokeObj.smokeOk) { throw "smokeOk was false: $($SmokeObj.error)" }
if ($SmokeObj.health.portableMode -ne $false) { throw "Installed app unexpectedly reported portableMode=true" }
if (-not (Test-Path $UserDataDir)) { throw "Expected user data directory at $UserDataDir" }
$SentinelPath = Join-Path $UserDataDir "smoke-sentinel.txt"
Set-Content -Path $SentinelPath -Value "preserve-me-across-update-and-uninstall" -Encoding UTF8
Write-Host "PASS: Installed Electron app launched cleanly (version=$($SmokeObj.health.version), vault=$($SmokeObj.health.vaultBackend), storage=$($SmokeObj.health.storageBackend), session=$($SmokeObj.createdSessionId))"

Write-Host "=== 4. Verify Windows Portable Edition Isolation ==="
$PortableTempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("haska-portable-smoke-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $PortableTempDir | Out-Null
try {
  $PortableCopy = Join-Path $PortableTempDir "haska-agent-win-x64-portable.exe"
  $PortableSmokeFile = Join-Path $PortableTempDir "portable-smoke.json"
  Copy-Item -Path $PortableExe -Destination $PortableCopy
  $pPort = Start-Process -FilePath $PortableCopy -ArgumentList "--smoke-verify", "--smoke-output=$PortableSmokeFile" -Wait -PassThru
  if ($pPort.ExitCode -ne 0) { throw "Portable exe smoke-verify failed with exit code $($pPort.ExitCode)" }
  if (-not (Test-Path $PortableSmokeFile)) { throw "Portable exe did not write smoke output file: $PortableSmokeFile" }
  $PortObj = (Get-Content $PortableSmokeFile -Raw) | ConvertFrom-Json
  if (-not $PortObj.smokeOk) { throw "Portable smokeOk was false: $($PortObj.error)" }
  if ($PortObj.health.portableMode -ne $true) { throw "Portable exe did not report portableMode=true" }
  $ExpectedPortableData = Join-Path $PortableTempDir "haska-agent-data"
  if (-not (Test-Path $ExpectedPortableData)) { throw "Portable exe did not create isolated side-by-side folder: $ExpectedPortableData" }
  if ((Get-Content $SentinelPath -Raw).Trim() -ne "preserve-me-across-update-and-uninstall") {
    throw "Portable edition tampered with installed user data!"
  }
  Write-Host "PASS: Portable edition ran cleanly with isolated data at $ExpectedPortableData without touching installed user data."
} finally {
  Remove-Item -Recurse -Force $PortableTempDir -ErrorAction SilentlyContinue
  Remove-Item -Force $SmokeJsonFile -ErrorAction SilentlyContinue
}

Write-Host "=== 5. Verify In-Place Application Update Preserves User Data ==="
$pUpd = Start-Process -FilePath $SetupExe -ArgumentList "/currentuser", "/S" -Wait -PassThru
if ($pUpd.ExitCode -ne 0) { throw "In-place update failed with exit code $($pUpd.ExitCode)" }
if ((Get-Content $SentinelPath -Raw).Trim() -ne "preserve-me-across-update-and-uninstall") {
  throw "In-place update lost user data!"
}
Write-Host "PASS: In-place update preserved existing user data and sessions."

Write-Host "=== 6. Verify Default Safe Uninstallation Preserves User Data ==="
$pUn1 = Start-Process -FilePath $UninstallerExe -ArgumentList "/currentuser", "/S" -Wait -PassThru
if ($pUn1.ExitCode -ne 0) { throw "Uninstaller failed with exit code $($pUn1.ExitCode)" }
Start-Sleep -Seconds 3
if (Test-Path $InstalledExe) { throw "Installed executable still exists after uninstall." }
if (-not (Test-Path $SentinelPath)) { throw "Default uninstall deleted user data! User data must be preserved unless explicitly purged." }
Write-Host "PASS: Default uninstall cleanly removed app while preserving $UserDataDir."

Write-Host "=== 7. Verify Explicit Complete Data Removal (/PURGEDATA) ==="
$pRe = Start-Process -FilePath $SetupExe -ArgumentList "/currentuser", "/S" -Wait -PassThru
if ($pRe.ExitCode -ne 0) { throw "Reinstall failed with exit code $($pRe.ExitCode)" }
Start-Sleep -Seconds 2
$pUn2 = Start-Process -FilePath $UninstallerExe -ArgumentList "/currentuser", "/S", "/PURGEDATA" -Wait -PassThru
if ($pUn2.ExitCode -ne 0) { throw "Purge uninstall failed with exit code $($pUn2.ExitCode)" }
Start-Sleep -Seconds 3
if (Test-Path $UserDataDir) { throw "Expected complete data removal of $UserDataDir with /PURGEDATA." }
Write-Host "PASS: Explicit /PURGEDATA uninstall completely removed $UserDataDir."
Write-Host "ALL WINDOWS INSTALLER, PORTABLE, UPDATE & UNINSTALL SMOKE CHECKS PASSED!"
