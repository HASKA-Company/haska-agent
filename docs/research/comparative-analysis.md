# Comparative Engineering & Licensing Research

**Project:** HASKA Agent  
**Date:** 2026-12-26  
**Scope:** Architectural, capability, security, provider-protocol, and software-licensing evaluation of leading AI agent ecosystems to establish an evidence-based engineering foundation for HASKA Agent.

---

## 1. Executive Summary

We evaluated **10 agent & routing platforms**—all 7 required baselines (**Open Interpreter**, **OpenCode**, **Hermes Agent**, **OpenClaw**, **9Router**, **Claude Code**, **OpenAI Codex**) plus 3 additional open-source architectural benchmarks (**Block Goose**, **Cline**, **Pi**)—alongside upstream provider specifications (**Anthropic Messages API**, **OpenAI Responses API**, **OpenAI Chat Completions API**, **MiraiAPI**, and **MWAPI**).

### Core Findings

1. **No single existing repository matches HASKA Agent's combined requirements out of the box** without carrying heavy architectural baggage, narrow UX assumptions, or incompatible licenses:
   - **Claude Code** sets the benchmark for ergonomics, permissions, subagents, skills, and context compaction, **but is strictly proprietary** (`All rights reserved`) and cannot be forked, self-hosted, or redistributed.
   - **OpenCode** (`anomalyco/opencode`, MIT) demonstrates the strongest decoupled client/server architecture (CLI + TUI + Desktop over a shared engine) and MCP/subagent support, though it is primarily developer-IDE/coding focused rather than bilingual desktop general-purpose + computer use.
   - **OpenAI Codex** (`openai/codex`, Apache-2.0) demonstrates the gold standard for Responses API wire semantics (`threads`/`turns`/`items`, reasoning item round-tripping, `reasoning.effort`), OS-level approval boundaries, and strict tool schemas.
   - **Hermes Agent** (`NousResearch/hermes-agent`, MIT) pioneers portable `SKILL.md` just-in-time loading, native MCP client auto-discovery, and non-intrusive background computer-use driver separation.
   - **OpenClaw** (`openclaw/openclaw`, MIT) excels at managed Chromium automation via the Chrome DevTools Protocol (CDP) (`navigate`, `snapshot`, `act`, `screenshot`) and gateway credential isolation, though its UX is messaging-first (Telegram/WhatsApp) rather than an integrated bilingual desktop/CLI studio.
   - **Open Interpreter** (`openinterpreter/openinterpreter`, transitioned historically between AGPL and Apache-2.0 across iterations) proves OS-level computer-use ergonomics and `AGENTS.md` / `.agents/skills` interoperability, but requires careful license verification per release/fork and carries heavier OS-mode coupling.
   - **9Router** (`decolua/9router`, MIT) proves practical multi-protocol translation (OpenAI/Anthropic SSE normalization) and token-output optimization, validating the need for a clean canonical message/event model inside HASKA Agent without forcing an external proxy process.
2. **Selected Engineering Foundation**: Build a **clean-room, Apache-2.0 licensed TypeScript monorepo** powered by a **shared engine (`@haska-agent/core`) + authenticated local daemon (`@haska-agent/server`)**, serving a **lightweight CLI (`@haska-agent/cli`)** for terminals/Linux VPS and a **bilingual RTL/LTR Desktop & Web workspace (`@haska-agent/web` + `@haska-agent/desktop` Electron shell)**.
3. **Zero Proprietary or Copyleft Contamination**: 100% original HASKA code and visual identity; all dependencies strictly audited for permissive licenses (MIT, Apache-2.0, BSD-2/3-Clause, ISC).

---

## 2. Detailed Comparative Matrix

### 2.1 Architecture, Execution Loop & Surfaces

| Project | Repo / Owner | Primary Stack | Architecture Pattern | Execution Loop | Surfaces |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Claude Code** | `anthropics/claude-code` | TypeScript / Node (closed binary) | Local CLI + IDE/Desktop harness, `CLAUDE.md` tree rules | Plan/act tool loop, background subagents, automatic compaction | CLI, IDE, Desktop |
| **OpenAI Codex** | `openai/codex` | Rust (`codex-rs`) + TS SDK | App Server JSON-RPC (`threads`/`turns`/`items`) | Multi-step Responses API loop preserving reasoning items | CLI, IDE, SDK, Desktop |
| **OpenCode** | `anomalyco/opencode` | TypeScript / Bun + OpenTUI + Desktop | Decoupled client/server core + LSP | Streaming multi-tool loop with Build/Plan modes | TUI, CLI, Desktop, Mobile |
| **Hermes Agent** | `NousResearch/hermes-agent` | Python | Persistent self-improving local/server runtime + chat gateways | Continuous loop + persistent memory search + trajectory logging | CLI, 20+ Messaging Gateways |
| **OpenClaw** | `openclaw/openclaw` | TypeScript / Node + Native Nodes | Gateway daemon + distributed companion nodes | Autonomous multi-step loop over gateway session state | Messaging apps, CLI, Companion Desktop |
| **Open Interpreter** | `openinterpreter/openinterpreter` | Rust core + TS CLI + Python SDK | Harness-emulation core + ACP editor bridge | Code-execution & OS-action feedback loop | TUI, CLI, Workstation Desktop, ACP |
| **9Router** | `decolua/9router` | Node.js / TypeScript + Next.js | Local HTTP routing proxy (`localhost:20128/v1/*`) | Request/SSE protocol translation + 3-tier fallback (not an agent loop itself) | Local HTTP Proxy + Web Dashboard |
| **Block Goose** | `aaif-goose/goose` | Rust (`oi-kit`) | State-machine agent + ACP backend | Extensible MCP-driven tool loop + subagents | CLI, Desktop, API |
| **Cline** | `cline/cline` | TypeScript (`@cline/sdk`) | Decoupled stateless TS SDK + IDE/CLI/Desktop clients | Plan/Act approval-gated loop + `spawn_agent` | VS Code, JetBrains, CLI, Desktop |
| **Pi** | `earendil-works/pi` | TypeScript / Node | Minimalist 4-tool core (`read`/`write`/`edit`/`bash`) | Ultra-lean loop; MCP & subagents via optional plugins | TUI (CLI) |

### 2.2 Capabilities Comparison

| Project | Computer Use | Browser Automation | Filesystem & Terminal | MCP | Skills & Subagents | Context & Sessions |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Claude Code** | Via Anthropic API / companion | Via MCP / Chrome extension | Read/Write/Edit/Glob/Grep/Bash | Native (stdio & remote) | Native `SKILL.md` + isolated subagents | Persistent sessions + auto-compaction |
| **OpenAI Codex** | Sandbox exec / external tools | Via MCP / external | Workspace-scoped patch/apply + shell | Native MCP client | `AGENTS.md`, skills, subagents | Thread/turn store + compaction |
| **OpenCode** | Not primary | Via MCP | Full file edit + LSP + bash | Native (`local` + `remote` HTTP/SSE) | `@general`/`@explore` subagents + custom agents | SQLite/local session history + compaction |
| **Hermes Agent** | `cua-driver` (SoM + accessibility, non-intrusive) | Driven via CUA / browser tools | Native FS + shell tools | Native stdio + Streamable HTTP auto-discovery | Open `agentskills.io` (`SKILL.md` JIT) | Persistent searchable memory & trajectories |
| **OpenClaw** | Companion node OS control | First-class managed Chromium via CDP (`navigate`/`snapshot`/`act`) | Sandboxed code exec + FS | Plugin/MCP support | Gateway skills & multi-node delegation | Gateway persistent sessions |
| **Open Interpreter** | Native OS Mode (`--os`, CUA/PyAutoGUI) | Built-in `agent-browser` / QA skills | Persistent shell + sandboxed FS | Supported via extensions/ACP | `.agents/skills` + `AGENTS.md` | Local conversation persistence |
| **9Router** | N/A (router) | N/A (router) | N/A (router) | N/A | N/A | SQLite usage/alias/log store + RTK output compression |
| **Block Goose** | Via MCP extensions | Via MCP extensions | Native developer extension | First-class (all tools are MCP extensions) | Built-in autonomous subagents | Local session DB + recipe system |
| **Cline** | Via browser/MCP | Built-in headless browser tool | Full workspace FS + terminal | Native wizard + JSON + marketplace | `spawn_agent` subagents + rules | Checkpoint & task history recovery |
| **Pi** | External extension | External extension | Minimal 4 core tools | Optional adapter (`pi-mcp-adapter`) | Optional (`pi-subagents`) | Lightweight JSONL sessions |

### 2.3 Providers, Reasoning Effort, Security, Performance & Licensing

| Project | Providers | Reasoning Effort | Security & Permissions | Cross-Platform | License & Redistribution |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Claude Code** | Anthropic (+ Bedrock/Vertex/compatible proxies) | Native Anthropic thinking & `effort` | Interactive approval, deny lists, `--dangerously-skip-permissions` | macOS, Linux, Windows | **Proprietary** — All rights reserved. Cannot fork or redistribute. |
| **OpenAI Codex** | OpenAI Responses API + custom OpenAI-compatible | Native `reasoning.effort` (`low`/`medium`/`high`/`xhigh`) | OS-native sandboxing + explicit approval policies | macOS, Linux, Windows | **Apache-2.0** — Permissive, explicit patent grant. |
| **OpenCode** | 75–200+ providers (`models.dev`), local Ollama/vLLM | Provider-dependent mapping | Build vs. Plan mode + per-tool permission rules | macOS, Linux, Windows | **MIT** — Permissive. |
| **Hermes Agent** | OpenAI, Anthropic, Gemini, local open weights | Model-dependent | Configurable tool boundaries, sandboxed runs | Linux, macOS, Windows (Python) | **MIT** — Permissive. |
| **OpenClaw** | Multi-provider cloud + local Ollama | Model-dependent | Gateway secret isolation, device pairing | Linux, macOS, Windows | **MIT** — Permissive. |
| **Open Interpreter** | LiteLLM + direct APIs + local Ollama/llama.cpp | Model-dependent | OS sandbox modes (read-only / workspace / full) | macOS, Linux, Windows | **Apache-2.0** (current); older releases used **AGPL-3.0** (copyleft risk if mixing legacy code). |
| **9Router** | 40+ upstream providers + OAuth bridges | Pass-through / translation | Local-only proxy (`localhost`), local credential store | Linux, macOS, Windows, Docker | **MIT** — Permissive. |
| **Block Goose** | Multi-provider (Anthropic, OpenAI, Ollama, etc.) | Provider-dependent | Approval modes + extension policies | macOS, Linux, Windows | **Apache-2.0** — Permissive. |
| **Cline** | 20+ providers + OpenAI-compatible + Ollama | Provider-dependent | Plan/Act + granular auto-approve settings | macOS, Linux, Windows | **Apache-2.0** — Permissive. |
| **Pi** | Multi-provider | Provider-dependent | Minimal attack surface | macOS, Linux, Windows | **MIT** — Permissive. |

---

## 3. Upstream API & Provider Protocol Research

### 3.1 Anthropic Messages API (`/v1/messages`)
- **Authentication**: `x-api-key: <key>` (standard Anthropic) and `anthropic-version: 2023-06-01`. Some relay gateways (e.g., MWAPI/MiraiAPI) also accept `Authorization: Bearer <key>` or `x-api-key`. HASKA Agent supports configurable auth header modes per provider template while defaulting to the provider's verified requirement.
- **Streaming**: Server-Sent Events (`message_start`, `content_block_start`, `content_block_delta` for `text_delta`/`thinking_delta`/`input_json_delta`, `content_block_stop`, `message_delta`, `message_stop`).
- **Reasoning / Effort**:
  - Modern Claude 4.x models support **Adaptive Thinking** (`thinking: { "type": "adaptive" }`) combined with top-level **`output_config: { "effort": "low" | "medium" | "high" | "xhigh" | "max" }`** (where `max`/`xhigh` depend on model support).
  - Older extended-thinking models (e.g., Claude 3.7 Sonnet) use `thinking: { "type": "enabled", "budget_tokens": N }`.
  - Crucially, `max_tokens` must exceed any thinking budget, and `thinking` blocks (including signatures when present) must be preserved across multi-turn tool-use loops.
- **Model Discovery**: `GET /v1/models` returns available models on official Anthropic and compatible gateways; fallback to manual model ID when a proxy returns `404`/`405`.

### 3.2 OpenAI Responses API (`/v1/responses`)
- **Authentication**: `Authorization: Bearer <key>`.
- **Streaming**: Typed SSE events (`response.created`, `response.output_item.added`, `response.output_text.delta`, `response.reasoning_summary_text.delta`, `response.function_call_arguments.delta`, `response.output_item.done`, `response.completed`, `response.failed`).
- **Reasoning Effort**: Top-level `reasoning: { "effort": "low" | "medium" | "high" | "xhigh" }` (mapped honestly from HASKA Agent's `low` / `medium` / `high` / `max` control; models without reasoning support do NOT send this field and disable the control in UI).
- **Multi-turn Tool Calling**: Function calls are returned as `function_call` output items (`call_id`, `name`, `arguments`), and results are sent back as `function_call_output` items alongside preserved prior `reasoning` items so the model does not discard its reasoning trace.

### 3.3 OpenAI Chat Completions API (`/v1/chat/completions`)
- **Authentication**: `Authorization: Bearer <key>`.
- **Streaming**: SSE chunks (`choices[].delta.content`, `choices[].delta.reasoning_content` for compatible reasoning relays, `choices[].delta.tool_calls`, final `usage` when `stream_options: { include_usage: true }` is supported).
- **Reasoning Effort**: `reasoning_effort: "low" | "medium" | "high"` only on models explicitly flagged as supporting it (e.g., OpenAI o-series / compatible reasoning models); omitted on standard chat models so gateways never fail with `400 Unknown parameter`.
- **Broad Compatibility**: Supported by OpenAI, MiraiAPI, MWAPI, Ollama (`/v1/chat/completions`), LM Studio, vLLM, OpenRouter, and custom OpenAI-compatible servers.

### 3.4 MiraiAPI & MWAPI Verification
- **MiraiAPI** (`miraiapi.com` / `api.miraiapi.com`):
  - Third-party API gateway/relay supporting both **OpenAI-compatible** (`https://api.miraiapi.com/v1` with `Authorization: Bearer <key>`, `/v1/chat/completions`, `/v1/models`) and **Anthropic-compatible** (`https://api.miraiapi.com`, `/v1/messages`) modes depending on the redeemed package/model route.
  - Because available models and supported protocols depend on the user's redeemed voucher/package, HASKA Agent MUST:
    1. Attempt live model discovery via `GET /v1/models` on connection test.
    2. Allow explicit protocol selection (OpenAI-compatible default, Anthropic Messages switchable, OpenAI Responses opt-in when package supports Codex/Responses) plus manual Model ID entry.
    3. Never fabricate support for features (like `/v1/responses` or adaptive thinking) unless confirmed for the active protocol and model.
- **MWAPI** (`mwapi.dev` / `api.mwapi.dev`):
  - Multi-model API conversion & routing gateway (`https://api.mwapi.dev`).
  - Supports **Anthropic Messages** (`POST https://api.mwapi.dev/v1/messages`) and **OpenAI-compatible** (`https://api.mwapi.dev/v1/chat/completions`) routes depending on the selected model family (Claude vs GPT/Gemini).
  - HASKA Agent's MWAPI template exposes clear protocol selection (`anthropic-messages` for Claude packages, `openai-chat` for OpenAI-compatible routes), automatic `GET /v1/models` discovery with graceful manual fallback, and honest capability flags.

---

## 4. What We Adopt vs. What We Build Clean-Room

| Engineering Pattern | Inspiration Source | HASKA Agent Clean-Room Implementation |
| :--- | :--- | :--- |
| Decoupled local daemon + thin CLI/Desktop clients | OpenCode, Codex App Server | `@haska-agent/core` + `@haska-agent/server` (127.0.0.1 ephemeral token) shared by CLI & Desktop |
| Canonical `Session -> Turn -> Item` event model | OpenAI Codex | Canonical typed message/tool/thinking/usage items enabling seamless **mid-session provider/model switching** |
| Multi-protocol SSE adapters | 9Router, Cline | Native adapters for Anthropic Messages, OpenAI Responses, and OpenAI Chat Completions with zero external proxy |
| Open `SKILL.md` progressive loading | Claude Code, Hermes Agent | `.haska/skills/` & `.agents/skills/` metadata-first scanner + on-demand `load_skill` tool |
| Isolated subagent execution | Claude Code, OpenCode, Cline | `spawn_subagent` with isolated context, depth cap, permission inheritance, and parent AbortSignal propagation |
| Managed Chromium CDP browser control | OpenClaw | Built-in zero-bloat Chrome DevTools Protocol client attaching to system Chromium/Chrome |
| Non-intrusive desktop computer use | Hermes Agent, Open Interpreter | Cross-platform desktop driver (`screenshot`, `click`, `type`, `hotkey`, `list_windows`), strictly gated by `full_access` / explicit approval |
| Granular permissions & audit trail | Claude Code, Codex | 5 explicit modes (`read_only`, `plan`, `workspace`, `auto_approve`, `full_access`) + OS vault + append-only redacted JSONL audit logs |
| Native bilingual RTL/LTR studio UI | HASKA Original | Purpose-built English + Arabic (full RTL logical CSS) typography-first HASKA interface |
