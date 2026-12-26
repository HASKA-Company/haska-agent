# Architecture Decision Records (ADRs)

**Project:** HASKA Agent  
**Date:** 2026-12-26

---

## ADR-001: Project License — Apache License 2.0
- **Status:** Accepted
- **Context:** HASKA Agent is an open-source product backed by HASKA Company that must allow free community and customer usage, clear commercial compatibility, and protection against patent ambiguity and brand misuse.
- **Decision:** License the entire repository under **Apache-2.0**.
- **Consequences:**
  - Provides explicit patent grant and trademark reservation (unlike MIT).
  - Fully compatible with MIT, ISC, BSD, and Apache-2.0 dependencies.
  - Zero copyleft (GPL/AGPL) or proprietary code will be included; enforced automatically via `scripts/license-audit.mjs` in CI.

## ADR-002: Language & Runtime — TypeScript (ESM) on Node.js 22+/24+
- **Status:** Accepted
- **Context:** HASKA Agent needs a single shared engine powering CLI (including headless Linux VPS), Local HTTP/SSE Server, Web UI, and Cross-Platform Desktop App (Windows, macOS, Linux), with rapid iteration, zero C++ native-addon build failures, low maintenance overhead, and strong type safety.
- **Options Considered:**
  1. *Rust Core + Tauri Desktop:* Small binaries and great runtime memory, but Linux desktop builds require OS-level `webkit2gtk-4.1` / `gtk3` development headers (not preinstalled on minimal Linux machines), splits frontend (TS) and backend (Rust) type systems, and dramatically increases build disk footprint (`target/` multi-GB).
  2. *Python Core + Electron:* Rich ML ecosystem, but packaging standalone cross-platform desktop + CLI executables for non-technical Windows/macOS users is fragile and slower at cold start.
  3. *TypeScript (Node.js 22+/24+) Monorepo + Lean Electron Shell:* Single language across core, server, CLI, web UI, and desktop shell; built-in `fetch`, `WebSocket`, `node:crypto`, `node:sqlite`, `AbortController`; near-zero external runtime dependencies in `@haska-agent/core`; easy `npm`/shell CLI install on VPS and standard `.exe`/`.dmg`/`.AppImage`/`.deb` desktop releases via `electron-builder` in GitHub Actions.
- **Decision:** Adopt a **pnpm TypeScript monorepo** targeting Node.js >= 22 (with Node 24 verified as primary runtime).
- **Consequences:**
  - Zero logic duplication between CLI and Desktop.
  - Lightweight VPS CLI installation without downloading Electron.
  - Built-in `node:sqlite` for session persistence with an atomic JSON store fallback for maximum portability.

## ADR-003: Decoupled Shared Engine + Local Authenticated Daemon
- **Status:** Accepted
- **Context:** Both CLI and Desktop UI must share execution loops, providers, tools, MCP connections, skills, security policies, and sessions.
- **Decision:**
  - `@haska-agent/core` contains 100% of agent, provider, tool, MCP, skill, session, and security logic with zero UI dependencies.
  - `@haska-agent/server` wraps `@haska-agent/core` in a loopback-only (`127.0.0.1`) HTTP REST + Server-Sent Events (SSE) API protected by a cryptographically random per-session Bearer token (preventing cross-site localhost hijacking / DNS rebinding).
  - `@haska-agent/cli` uses `@haska-agent/core` directly for zero-latency terminal workflows (`haska chat`, `haska run`) and can launch `@haska-agent/server` (`haska serve` / `haska ui`).
  - `@haska-agent/desktop` (Electron) launches `@haska-agent/server` locally on an ephemeral port (`127.0.0.1:0`), injects the per-run token only via a hardened `preload.ts` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), and renders `@haska-agent/web`.
- **Consequences:**
  - Direct user-to-API connectivity: zero prompts, code, or API keys ever traverse HASKA servers.
  - Full parity between CLI and Desktop without re-implementing features.

## ADR-004: Canonical Conversation Schema & Honest Capability Negotiation
- **Status:** Accepted
- **Context:** Users must seamlessly switch providers (Anthropic, OpenAI, MiraiAPI, MWAPI, Ollama, Custom) and models—even mid-session—and control reasoning effort (`low`/`medium`/`high`/`max`) without fake UI toggles or HTTP 400 parameter crashes.
- **Decision:**
  - Store all turns in a provider-neutral canonical model (`CanonicalMessage`, `ContentPart`: `text`, `thinking`, `tool_call`, `tool_result`, `image`).
  - Implement dedicated wire adapters for **Anthropic Messages**, **OpenAI Responses**, and **OpenAI Chat Completions** that translate canonical history to/from each protocol cleanly.
  - Maintain a declarative `ModelCapabilities` resolver (`supportsStreaming`, `supportsTools`, `supportsVision`, `reasoningMode`: `none | anthropic_adaptive | anthropic_budget | openai_responses | openai_chat`, `supportedEfforts`, `maxContextTokens`, `maxOutputTokens`, `estimatedPricing`).
  - If a provider/model does not support a feature (e.g., `max` reasoning effort), the adapter omits unsupported wire fields and the UI explicitly disables or labels that option as unsupported.

## ADR-005: Least-Privilege 5-Tier Permission Model & Defense-in-Depth
- **Status:** Accepted
- **Context:** An agent that runs shell commands, edits files, controls browsers, and operates the desktop poses real risk if unconstrained or exposed to prompt injection.
- **Decision:**
  - Implement 5 explicit permission modes: `read_only`, `plan`, `workspace` (default), `auto_approve`, `full_access`.
  - Enforce path confinement (`path-guard.ts` resolving realpaths/symlinks) for all modes except explicit `full_access`.
  - Classify terminal commands (`command-policy.ts`) into `read`, `write`, `network`, `destructive`, `privilege_escalation`; block automatic privilege escalation (`sudo`, `su`, `doas`, `runas`, `pkexec`) by default and require explicit confirmation for destructive/irreversible operations even in elevated modes unless user confirms.
  - Wrap external tool/browser/MCP outputs in untrusted-data boundaries and scan for prompt-injection markers (`prompt-defense.ts`).
  - Store credentials via OS credential vault (macOS `security`, Windows PowerShell DPAPI, Linux `secret-tool`/`kwallet-query`) with an AES-256-GCM encrypted vault fallback (`0600` file permissions) when OS keyring tools are absent.

## ADR-006: Browser Automation via Direct Chrome DevTools Protocol (CDP)
- **Status:** Accepted
- **Context:** Bundling a ~400 MB Playwright browser binary bloats CLI/VPS installations and slows installs, while simple `fetch` fails on modern JS applications.
- **Decision:** Implement a lightweight, native WebSocket Chrome DevTools Protocol (CDP) controller in `@haska-agent/core` that detects installed Chromium/Chrome/Edge binaries, launches an isolated temporary user profile with `--remote-debugging-port=0`, and exposes structured `browser_navigate`, `browser_snapshot` (DOM + interactive element refs), `browser_act` (click/type/press), and `browser_screenshot` tools.
- **Consequences:** Works immediately on any system with Chromium/Chrome/Edge without forcing multi-hundred-MB downloads, while respecting HASKA's network policy and workspace isolation.

## ADR-007: Native Bilingual (Arabic RTL / English LTR) Design System
- **Status:** Accepted
- **Context:** HASKA serves both Arabic-speaking and English-speaking users across the MENA region and globally. Bolted-on translations with physical CSS margins (`margin-left`, `text-align: left`) break Arabic typography and layouts.
- **Decision:** Build `@haska-agent/web` from day one using CSS Logical Properties (`margin-inline-start`, `padding-inline`, `border-inline-end`, `inset-inline`), explicit `dir="rtl" | "ltr"` synchronization on `<html>`, Arabic-optimized typography (`IBM Plex Sans Arabic` + `Inter` + `JetBrains Mono`), and a calm, original HASKA palette (Light & Dark themes) with zero decorative clutter.

## ADR-008: Strict Environment & Data Isolation
- **Status:** Accepted
- **Context:** Users often run Claude Code, Codex, OpenClaw, or Antigravity on the same workstation.
- **Decision:** Store all HASKA Agent state strictly under `$HASKA_HOME` (default `~/.haska-agent`), never read or modify `~/.claude`, `~/.codex`, `~/.openclaw`, `~/.gemini`, or global shell profiles unless the user explicitly runs the installer and opts into PATH updates. Every automated test overrides `HASKA_HOME` to a temporary sandbox directory.
