# Windows Compatibility & Verification Report

**Version:** `0.2.0`  
**Scope:** Windows x64 (`haska-agent-win-x64-setup.exe`, `haska-agent-win-x64-portable.exe`, and Windows CLI).

> **Transparency Statement**: Automated Windows verification for `v0.2.0` is executed in GitHub Actions on Microsoft-hosted **`windows-latest`** runners (Windows Server / Windows x64 VM environment). Physical bare-metal Windows 10 and Windows 11 desktop verification is explicitly marked below where not yet run on a physical PC.

---

## 1. Automated Verification Matrix (`windows-latest` CI)

| # | Capability / Verification Scenario | Verification Method | Status |
| :--- | :--- | :--- | :--- |
| 1 | Clean user-level Setup installation (`haska-agent-win-x64-setup.exe /S`, no admin) | `scripts/windows-install-smoke.ps1` on `windows-latest` | Verified in CI |
| 2 | Installed Desktop application launch (`HASKA Agent.exe --smoke-verify`), Start Menu shortcut & HKCU Uninstall registry | `scripts/windows-install-smoke.ps1` on `windows-latest` | Verified in CI |
| 3 | Windows Portable edition (`haska-agent-win-x64-portable.exe`) side-by-side `haska-agent-data` isolation without overwriting installed user data | `scripts/windows-install-smoke.ps1` on `windows-latest` | Verified in CI |
| 4 | Windows DPAPI credential storage (`ProtectedData.Protect` / `Unprotect`, `CurrentUser` scope, stdin-only secret transfer, zero plaintext on disk) | `tests/unit/windows-and-provider-errors.test.ts` on `windows-latest` | Verified in CI |
| 5 | API provider configuration, mock API connection, key replacement, and error classification (401/402/404/429) | `tests/integration/protocols-and-server.test.ts`, `tests/e2e/agent-lifecycle.test.ts` on `windows-latest` | Verified in CI |
| 6 | Autonomous agent task execution & workspace file operations (spaces, Arabic Unicode, long paths, reserved device name blocking) | `tests/e2e/agent-lifecycle.test.ts`, `tests/unit/windows-and-provider-errors.test.ts` on `windows-latest` | Verified in CI |
| 7 | PowerShell UTF-8 execution (including Arabic text), command policy (blocking Defender/UAC/RunAs tampering), and full process-tree kill (`taskkill /T /F`) | `tests/unit/windows-and-provider-errors.test.ts`, `tests/security/redteam.test.ts` on `windows-latest` | Verified in CI |
| 8 | NTFS Junction escape prevention (`mklink /J` / `fs.symlinkSync(..., 'junction')`) | `tests/unit/windows-and-provider-errors.test.ts`, `tests/security/redteam.test.ts` on `windows-latest` | Verified in CI |
| 9 | Browser automation via Chrome/Edge CDP (`browser_navigate`, `browser_snapshot`, `browser_act`, `browser_screenshot`) | `tests/integration/browser-and-install.test.ts`, `tests/integration/studio-ui-motion.test.ts` on `windows-latest` | Verified in CI |
| 10 | Desktop integration (AppUserModelID, custom multi-size `icon.ico`, Win32 DPI-aware screenshot/mouse/SendKeys drivers) | Code & build verified; GUI pointer/interactive desktop session requires physical Windows desktop | **PARTIAL** (headless CI verifies build/API; live GUI clicks **NOT VERIFIED** on physical Windows 10/11) |
| 11 | Session persistence & crash recovery (`node:sqlite`) | `tests/e2e/agent-lifecycle.test.ts` & `windows-install-smoke.ps1` on `windows-latest` | Verified in CI |
| 12 | In-place application update preserving user data & sessions | `scripts/windows-install-smoke.ps1` on `windows-latest` | Verified in CI |
| 13 | Safe default uninstallation preserving `%USERPROFILE%\.haska-agent` | `scripts/windows-install-smoke.ps1` on `windows-latest` | Verified in CI |
| 14 | Explicit complete data removal (`/PURGEDATA`) | `scripts/windows-install-smoke.ps1` on `windows-latest` | Verified in CI |

---

## 2. Known Limitations (Honest Disclosure)

1. **Physical Windows 10 & Windows 11 Hardware**: Automated tests run on GitHub Actions `windows-latest` VMs. Real physical Windows 10/11 desktop interaction (multi-monitor DPI scaling, SmartScreen UX, interactive UAC elevation when opting into per-machine install, and live Win32 mouse/keyboard computer use) is **NOT VERIFIED** on a physical Windows machine in this environment.
2. **Authenticode Code Signing**: Executables in `v0.2.0` are currently unsigned. Users will see a Windows SmartScreen notice until a HASKA Company EV code-signing certificate is configured in GitHub Secrets. Always verify downloads with `SHA256SUMS.txt`.
3. **ARM64 Windows**: Only Windows `x64` installers are built in `v0.2.0`; Windows ARM64 runs via Windows 11 x64 emulation or Node.js CLI.
