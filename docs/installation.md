# Installation, Verification, Updating & Uninstalling

HASKA Agent is engineered for clean, verifiable installation without touching your existing Claude Code, Codex, OpenClaw, or Antigravity configurations. All HASKA Agent state lives strictly inside `$HASKA_HOME` (default: `~/.haska-agent`).

---

## 1. Desktop Application (Recommended for Most Users)

Download the verified installer for your operating system from the official GitHub Releases page:

- **URL**: `https://github.com/HASKA-Company/haska-agent/releases`
- **Windows (First-Class)**: `haska-agent-win-x64-setup.exe` (NSIS user-level installer) or `haska-agent-win-x64-portable.exe` (zero-install portable edition) — see [Windows Installation Guide](./windows-installation.md)
- **macOS (Apple Silicon)**: `haska-agent-<version>-mac-arm64.dmg` or `.zip`
- **Linux**: `haska-agent-<version>-linux-x86_64.AppImage` or `haska-agent-<version>-linux-amd64.deb`

> **Unsigned Build Notice**: Community releases are currently unsigned (no commercial EV Authenticode / Apple Developer notarization certificate configured in CI yet). Always verify the SHA256 checksum against `SHA256SUMS.txt` before running any installer.

### Verifying Downloaded Integrity (SHA256)

Every release includes `SHA256SUMS.txt`. Verify your download before launching:

```bash
# Linux / macOS
sha256sum -c SHA256SUMS.txt --ignore-missing
```

```powershell
# Windows PowerShell
Get-FileHash ".\HASKA Agent Setup 0.1.0.exe" -Algorithm SHA256
```

---

## 2. CLI Installation (Linux / macOS / Linux VPS)

Prerequisite: **Node.js >= 22**.

```bash
curl -fsSL https://raw.githubusercontent.com/HASKA-Company/haska-agent/main/scripts/install.sh | bash
```

What the installer does (transparently):
1. Checks Node.js >= 22.
2. Downloads `haska-agent-cli.tar.gz` and `SHA256SUMS.txt` from GitHub Releases.
3. Verifies the SHA256 checksum (aborts on mismatch).
4. Extracts strictly to `~/.haska-agent/cli` and symlinks `~/.local/bin/haska`.
5. Never modifies shell configs silently or touches other AI tools.

Verify installation:

```bash
haska doctor
```

---

## 3. CLI Installation (Windows PowerShell)

```powershell
irm https://raw.githubusercontent.com/HASKA-Company/haska-agent/main/scripts/install.ps1 | iex
```

---

## 4. Updating

Re-run the installer script (CLI) or download the latest installer from GitHub Releases (Desktop). Your encrypted credential vault and saved SQLite sessions in `~/.haska-agent` are preserved across updates.

---

## 5. Clean Uninstallation

### Linux / macOS CLI
```bash
# Remove CLI binary while keeping sessions/config:
bash <(curl -fsSL https://raw.githubusercontent.com/HASKA-Company/haska-agent/main/scripts/uninstall.sh)

# Or remove everything including local sessions & encrypted vault:
bash <(curl -fsSL https://raw.githubusercontent.com/HASKA-Company/haska-agent/main/scripts/uninstall.sh) --purge-data
```

Or via built-in CLI command (removes `$HASKA_HOME` safely):
```bash
haska uninstall --confirm
```

### Windows PowerShell CLI
```powershell
.\scripts\uninstall.ps1 -PurgeData
```
