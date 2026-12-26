# HASKA Agent

**Your Models. Your Tools. Your Control.**

Open-source, multi-provider, general-purpose AI agent for Windows, macOS, Linux Desktop, and CLI — built by HASKA Company with native Arabic (RTL) and English (LTR) support and the original **HASKA SIGNAL** motion identity.

[العربية (Arabic README)](./README.ar.md) · [Quick Start (EN)](./docs/quick-start.en.md) · [البدء السريع (AR)](./docs/quick-start.ar.md) · [Windows Guide](./docs/windows-installation.md) · [Windows Compatibility Report](./docs/windows-compatibility-report.md) · [Motion & Accessibility](./docs/motion-and-accessibility.md) · [Providers](./docs/providers.md) · [Architecture](./docs/architecture.md) · [Security Model](./docs/security-model.md)

---

## Why HASKA Agent?

HASKA Agent combines the practical execution power of modern autonomous coding and productivity agents with complete **provider freedom** and **local-first privacy**:

- **Real Autonomous Execution**: Plans multi-step tasks, reads/writes/edits files, runs terminal commands & background jobs, automates browsers via Chrome DevTools Protocol (CDP), controls desktop apps (explicit opt-in), delegates isolated subagents, loads open `SKILL.md` skills, and connects to Model Context Protocol (MCP) servers.
- **Universal API Provider System**: Bring your own API keys from **MiraiAPI**, **MWAPI**, **Anthropic**, **OpenAI**, **Ollama (Local)**, or any **Custom Provider** across **Anthropic Messages API**, **OpenAI Responses API**, and **OpenAI Chat Completions API** — including seamless **mid-session provider & model switching**.
- **Honest Controls**: Real `Low / Medium / High / Max` reasoning effort wired directly to upstream API fields (`output_config.effort`, `thinking`, `reasoning.effort`, `reasoning_effort`) and transparently disabled when a model does not support it.
- **Defense-in-Depth Security**: Five explicit permission modes (`Read Only`, `Plan Mode`, `Workspace`, `Auto Approve`, `Full Access`), symlink-safe path confinement, zero automatic privilege escalation (`sudo`/`RunAs` blocked), OS credential vault + AES-256-GCM encrypted fallback, automatic API key redaction, prompt-injection isolation boundaries, and append-only audit logs.
- **Direct User-to-Provider Privacy**: Prompts, files, and API keys travel directly from your device to your chosen API provider — never routed through HASKA servers.
- **Cross-Platform & Bilingual**: Shared core engine (`@haska-agent/core`, zero third-party runtime dependencies) powering Desktop (Windows, macOS, Linux), CLI/VPS, and local Web Studio with native **Arabic RTL** & **English LTR**, Light & Dark themes.

---

## Quick Start

### 1. Desktop App (Windows / macOS / Linux)
Download the verified installer for your platform from [GitHub Releases](https://github.com/HASKA-Company/haska-agent/releases):
- **Windows (First-Class)**: `haska-agent-win-x64-setup.exe` (user-level installer, no admin required by default) or `haska-agent-win-x64-portable.exe` (zero-install portable edition). See [Windows Installation Guide](./docs/windows-installation.md).
- **macOS (Apple Silicon)**: `.dmg` / `.zip`
- **Linux**: `.AppImage` or `.deb`

Open **HASKA Agent** → **Providers & API Keys** → select your provider (**MiraiAPI**, **MWAPI**, **Anthropic**, **OpenAI**, **Ollama**, or **Custom**) → paste your API key → click **Test Connection** → select a model → start working.

### 2. CLI / Linux VPS
Install from verified GitHub Releases (requires Node.js >= 22):

```bash
curl -fsSL https://raw.githubusercontent.com/HASKA-Company/haska-agent/main/scripts/install.sh | bash
haska doctor
# Interactive hidden API key entry (never saved to shell history):
haska provider set miraiapi --activate
haska
```

Or launch the local HASKA Studio UI directly from CLI:

```bash
haska ui
```

### 3. Build from Source

```bash
git clone https://github.com/HASKA-Company/haska-agent.git
cd haska-agent
pnpm install
pnpm build
pnpm test
node packages/cli/dist/index.js doctor
```

---

## Architecture Overview

| Package | Role | Runtime Dependencies |
| :--- | :--- | :--- |
| `packages/core` (`@haska-agent/core`) | Shared agent loop, universal provider protocols, tools (FS, shell, CDP browser, desktop CUA, planning, subagents), MCP client, `SKILL.md` loader, security layer, SQLite/JSON persistence | **0 external dependencies** |
| `packages/server` (`@haska-agent/server`) | Loopback-only (`127.0.0.1`) authenticated HTTP REST + SSE daemon | `@haska-agent/core` only |
| `packages/cli` (`@haska-agent/cli`) | Interactive terminal REPL, headless automation (`haska run`), provider/session CLI, Studio launcher | `@haska-agent/core`, `@haska-agent/server` |
| `apps/web` (`@haska-agent/web`) | Bilingual RTL/LTR HASKA Studio UI (React + Vite, Light/Dark) | React, Lucide |
| `apps/desktop` (`@haska-agent/desktop`) | Hardened Electron Desktop wrapper (`contextIsolation`, `sandbox`) | `@haska-agent/core`, `@haska-agent/server` |

See [docs/architecture.md](./docs/architecture.md), [docs/research/comparative-analysis.md](./docs/research/comparative-analysis.md), and [docs/research/architecture-decisions.md](./docs/research/architecture-decisions.md) for full engineering documentation.

---

## License

Licensed under the **Apache License 2.0** — see [LICENSE](./LICENSE).
