# Windows First-Class Installation & Portable Guide

**Supported Targets:** Windows 10 x64 and Windows 11 x64 (Desktop & CLI).

---

## 1. Choose Your Windows Edition

Download verified Windows artifacts and `SHA256SUMS.txt` from [GitHub Releases](https://github.com/HASKA-Company/haska-agent/releases):

1. **`haska-agent-win-x64-setup.exe` (Standard Installer — Recommended)**
   - Installs cleanly into `%LOCALAPPDATA%\Programs\HASKA Agent` **without requiring administrator privileges** by default.
   - Optionally allows choosing an installation directory or elevating to system-wide installation via standard Windows UAC only when you explicitly choose it.
   - Creates Start Menu (`HASKA → HASKA Agent`) and optional Desktop shortcuts with the HASKA SIGNAL application icon and proper Windows AppUserModelID (`com.haska.agent`) registration.
   - Stores local configuration, SQLite sessions, audit logs, and Windows DPAPI-encrypted API keys in `%USERPROFILE%\.haska-agent`.
2. **`haska-agent-win-x64-portable.exe` (Portable Edition)**
   - Runs directly with **zero installation** and writes no Start Menu or Uninstall registry entries.
   - Stores all configuration, sessions, and DPAPI-protected keys in a side-by-side folder named **`haska-agent-data`** next to the portable `.exe` (never overwriting an installed `%USERPROFILE%\.haska-agent`).
   - If launched from a read-only location (e.g., write-protected USB drive), safely falls back to `%LOCALAPPDATA%\HASKA-Agent-Portable` so installed user data remains untouched.
   - You can override the data location at any time via the `HASKA_HOME` environment variable.

---

## 2. Verifying File Integrity (SHA256)

Before running any downloaded executable, verify its checksum against `SHA256SUMS.txt` from the same release:

```powershell
Get-FileHash ".\haska-agent-win-x64-setup.exe" -Algorithm SHA256
Get-FileHash ".\haska-agent-win-x64-portable.exe" -Algorithm SHA256
```

### Notice Regarding Unsigned Releases & Windows SmartScreen

Open-source community releases of HASKA Agent `v0.2.0` are **currently unsigned** (no commercial EV Authenticode code-signing certificate is configured in CI yet). On first launch, Windows Defender SmartScreen may display *"Windows protected your PC"*:

1. Always verify the SHA256 hash matches `SHA256SUMS.txt` on `https://github.com/HASKA-Company/haska-agent/releases`.
2. Click **More info → Run anyway** only after verifying the checksum.
3. HASKA Agent **never** disables Windows Defender, SmartScreen, UAC, or Windows Firewall.

---

## 3. Windows Security & Credential Storage

- **Windows DPAPI Vault**: API keys are encrypted using `System.Security.Cryptography.ProtectedData` (`DataProtectionScope.CurrentUser`) and passed strictly via standard input (`stdin`) — never via command-line arguments or shell history.
- **PowerShell UTF-8 Execution**: Shell tasks execute in PowerShell with UTF-8 input/output encoding so Arabic and Unicode text render cleanly, with full process-tree termination (`taskkill /T /F`) on cancellation or Emergency Stop.
- **No Silent Privilege Escalation**: Even in **Full Access** mode, commands attempting `runas`, `gsudo`, `Start-Process -Verb RunAs`, Defender tampering (`Set-MpPreference`), Firewall disabling, or UAC registry edits are blocked.
- **Path & NTFS Protections**: Spaces, Arabic/Unicode paths, long paths (`>260` characters via `\\?\`), NTFS junction escapes, Windows reserved device names (`CON`, `NUL`, `COM1`, `LPT1`), and `%APPDATA%\Microsoft\Credentials` are protected at the engine layer.

---

## 4. Updating & Safe Uninstallation

- **Updating**: Run the newer `haska-agent-win-x64-setup.exe` over your existing installation. All sessions, settings, and encrypted credentials in `%USERPROFILE%\.haska-agent` are preserved automatically.
- **Uninstalling (Preserves Data by Default)**:
  - Open **Settings → Apps → Installed apps → HASKA Agent → Uninstall** (or run `Uninstall HASKA Agent.exe`).
  - During interactive uninstall, you are asked whether to remove `%USERPROFILE%\.haska-agent` — defaulting to **No (Preserve Data)**.
  - Silent uninstall (`"Uninstall HASKA Agent.exe" /S`) preserves user data by default.
  - To completely remove both the application and all local data/sessions/vault silently, pass `/PURGEDATA`:
    ```powershell
    & "$env:LOCALAPPDATA\Programs\HASKA Agent\Uninstall HASKA Agent.exe" /S /PURGEDATA
    ```

---

## 5. Windows CLI Installation (Optional)

Requires Node.js >= 22:

```powershell
irm https://raw.githubusercontent.com/HASKA-Company/haska-agent/main/scripts/install.ps1 | iex
haska doctor
# Recommended: interactive hidden key prompt (never stored in PowerShell history)
haska provider set miraiapi --activate
```
