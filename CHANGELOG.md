# Changelog

All notable changes to **HASKA Agent** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-26

### Added
- **Windows First-Class Support**:
  - Original multi-resolution **HASKA SIGNAL** application icons (`icon.ico` with 6 sizes, `icon.icns`, 512px `icon.png`, `favicon.svg`) generated deterministically without heavy image dependencies.
  - Improved Windows NSIS setup installer (`haska-agent-win-x64-setup.exe`) with user-level non-admin default installation, optional elevation, Start Menu (`HASKA`) & Desktop shortcuts, proper Windows AppUserModelID (`com.haska.agent`), Uninstall registry metadata, in-place updates, safe default user-data preservation, and opt-in `/PURGEDATA` complete removal (`apps/desktop/build/installer.nsh`).
  - Improved Windows Portable edition (`haska-agent-win-x64-portable.exe`) with automatic side-by-side `haska-agent-data` isolation (and read-only fallback to `%LOCALAPPDATA%\HASKA-Agent-Portable`) without ever overwriting installed user data.
  - Full Windows Win32 Desktop Computer Use (`SetProcessDPIAware` screenshot, Win32 `SetCursorPos`/`mouse_event` click & move, stdin-safe `SendKeys` typing), expanded Chrome/Edge/Brave binary detection, UTF-8 PowerShell execution, and full process-tree termination (`taskkill /T /F` on Windows, process-group kill on POSIX).
  - Automated Windows installer, portable, update, and uninstall CI smoke pipeline (`scripts/windows-install-smoke.ps1`) + honest [Windows Compatibility Report](./docs/windows-compatibility-report.md) and [Windows Installation Guide](./docs/windows-installation.md).
- **HASKA SIGNAL Motion Identity & Studio UI Refinement**:
  - Original lightweight SVG + GPU-composited CSS startup motion experience (`SignalIntro.tsx`, `motion.css`) featuring the HASKA SIGNAL symbol choreography, wordmark, and tagline `"Your Models. Your Tools. Your Control."`.
  - Real initialization-stage indicator (zero fake percentages), first-run vs. shorter returning-launch modes, instant Skip (`Esc`/`Enter`/`Space`), full OS `prefers-reduced-motion` support, user motion preference (`Auto`/`Full`/`Reduced`/`Off`), and **Replay Intro** from Settings & About.
  - New **Settings & About** modal with motion preferences, Emergency Stop, and live runtime/vault/portable diagnostics.
  - Refined Studio workspace with session search filtering, live Agent Activity pill, Full Access safety banner with 1-click **Return to Workspace**, and actionable error banners with inline **Replace API Key** / **Compact Context** buttons.
- **Security, Provider Experience & Agent Completeness**:
  - Hardened Windows DPAPI vault: explicitly loads `System.Security` for Windows PowerShell 5.1 compatibility and passes secrets strictly via `stdin` (zero secrets in process command-line arguments); hardened macOS Keychain via `security -i` stdin mode.
  - CLI interactive hidden API key entry and `--api-key-stdin` / `HASKA_API_KEY` support (preventing API keys in shell history and process lists).
  - Structured provider error classification (`invalid_api_key`, `expired_api_key`, `insufficient_balance`, `model_not_found`, `rate_limited`, `context_length_exceeded`, `stream_interrupted`, `timeout`).
  - Added `emergencyStop()` (`POST /api/emergency-stop` & CLI `/stop`) and `verify_task` tool.
  - Windows filesystem & security hardening: extended-length long path (`\\?\`) support, reserved Windows device name blocking (`CON`, `NUL`, `COM1`, `LPT1`), NTFS junction protection, Windows Credential Store protection, and blocking Windows Defender / UAC / Firewall tampering commands across all modes.

## [0.1.0] - 2026-12-26

### Added
- Initial open-source release: shared zero-dependency core engine (`@haska-agent/core`), universal multi-protocol API provider system (Anthropic Messages, OpenAI Responses, OpenAI Chat; MiraiAPI, MWAPI, Anthropic, OpenAI, Ollama, Custom), loopback authenticated daemon (`@haska-agent/server`), CLI (`@haska-agent/cli`), bilingual RTL/LTR Web Studio (`@haska-agent/web`), Electron desktop shell (`@haska-agent/desktop`), MCP client, `SKILL.md` skills, subagents, CDP browser automation, 5-tier permission model, bilingual docs, and HASKA Store customer delivery templates.
