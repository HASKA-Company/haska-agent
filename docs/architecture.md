# HASKA Agent System Architecture

## 1. High-Level Topology

HASKA Agent uses a **shared-core, multi-surface architecture**. All intelligence, provider protocols, tool execution, security enforcement, MCP orchestration, skill loading, and session persistence reside in a single core library (`@haska-agent/core`), consumed directly by the CLI and exposed over an authenticated loopback daemon (`@haska-agent/server`) to the Desktop App and local Web UI.

```mermaid
flowchart TB
    subgraph Surfaces["User Surfaces (Thin Clients)"]
        CLI["@haska-agent/cli<br/>Interactive REPL / Headless VPS"]
        DESKTOP["@haska-agent/desktop<br/>Electron Shell (Win / macOS / Linux)"]
        WEB["@haska-agent/web<br/>Bilingual RTL/LTR Studio UI"]
        DESKTOP --> WEB
    end

    subgraph Daemon["Local Authenticated Daemon"]
        SRV["@haska-agent/server<br/>127.0.0.1 HTTP REST + SSE<br/>Per-run Bearer Token"]
    end

    WEB -->|HTTP + SSE| SRV
    CLI -->|Direct Import / Optional Serve| CORE

    subgraph CORE["@haska-agent/core (Shared Engine)"]
        ENGINE["AgentEngine<br/>Plan / Tool Loop / Subagents / Compaction"]
        SEC["Security Layer<br/>5 Permission Modes / Path Guard /<br/>Command Policy / Prompt Defense / Vault / Audit"]
        PROV["Universal Provider System<br/>Anthropic Messages / OpenAI Responses /<br/>OpenAI Chat / Model Discovery / Capabilities"]
        TOOLS["Execution Tools<br/>FS / Terminal / Background / CDP Browser /<br/>Desktop CUA / Plan / Verify / Subagent"]
        EXT["Extensions<br/>MCP Client (stdio & HTTP) / SKILL.md Loader"]
        STORE["Persistence<br/>SQLite / Atomic JSON Sessions + Redacted Audit Log"]
    end

    SRV --> CORE
    ENGINE --> SEC
    ENGINE --> PROV
    ENGINE --> TOOLS
    ENGINE --> EXT
    ENGINE --> STORE

    PROV -->|"Direct User Connection<br/>(No HASKA Proxy)"| UPSTREAM["Upstream AI APIs<br/>MiraiAPI / MWAPI / Anthropic /<br/>OpenAI / Ollama / Custom"]
```

---

## 2. Canonical Execution Loop

Every user request executes inside a deterministic, cancellable loop (`AgentEngine.runTurn`):

1. **Session & Context Preparation**
   - Loads session state, active workspace root, active permission mode, performance profile (`fast` | `standard` | `deep`), reasoning effort (`low` | `medium` | `high` | `max`), and discovered skill metadata.
   - Evaluates context token budget against the active model's window; automatically compacts old turns into a structured summary when approaching the compaction threshold (or on user `/compact` request).
2. **Protocol Translation & Streaming Request**
   - Resolves actual `ModelCapabilities` for `(provider, protocol, model)`.
   - Translates canonical conversation messages into the exact wire format of the active protocol:
     - `anthropic-messages` (`POST /v1/messages`, `thinking` + `output_config.effort`, `tool_use` / `tool_result`)
     - `openai-responses` (`POST /v1/responses`, `reasoning.effort`, `function_call` / `function_call_output`, preserved reasoning items)
     - `openai-chat` (`POST /v1/chat/completions`, `reasoning_effort` when supported, `tool_calls` / `tool`)
   - Streams text deltas, thinking traces, tool-call chunks, and token usage via typed `AgentEvent` emissions.
   - Retries transient errors (`429`, `500`, `502`, `503`, `504`, network resets) with capped exponential backoff + jitter and honors `AbortSignal` immediately.
3. **Security Gate & Tool Execution**
   - Every tool invocation passes through `PermissionEngine.evaluate(tool, args, mode, workspaceRoot)`:
     - Validates paths against `PathGuard` (symlink-safe realpath resolution + sensitive-file blocking).
     - Validates shell commands against `CommandPolicy` (blocks automatic privilege escalation; flags destructive/network/write operations).
     - Enforces mode rules (`read_only`, `plan`, `workspace`, `auto_approve`, `full_access`) and invokes the interactive approval callback when required.
   - Executes the tool with timeout and `AbortSignal`.
   - Wraps untrusted external output (browser/MCP/network) with `PromptDefense` boundaries and scans/redacts accidental secret leaks before feeding results back to the model and writing to the audit log.
4. **Verification, Usage & Persistence**
   - Tracks prompt/completion/reasoning tokens and estimated cost per turn and per session.
   - Persists every turn and structured audit event locally inside `$HASKA_HOME` so interrupted sessions recover cleanly.

---

## 3. Security & Privacy Boundaries

- **Direct-to-Provider Architecture**: API keys, prompts, files, and tool outputs travel directly from the user's machine to the selected API endpoint (or local model server). HASKA servers are never in the data path.
- **Credential Protection**:
  - Keys are stored via the OS credential store when available (`security` on macOS, DPAPI on Windows, `secret-tool`/`kwallet-query` on Linux) or an AES-256-GCM encrypted local vault (`0600` permissions) inside `$HASKA_HOME/vault.enc.json`.
  - `Redactor` strips API keys (`sk-*`, `sk-ant-*`, bearer tokens, generic high-entropy secrets) from all error messages, structured logs, audit entries, and UI crash reports.
- **Local Daemon Hardening**:
  - `@haska-agent/server` binds exclusively to `127.0.0.1` (never `0.0.0.0` by default).
  - Every API request requires `Authorization: Bearer <ephemeral-token>` (or `X-Haska-Token`), plus strict `Origin`/`Host` validation to mitigate DNS rebinding and CSWSH attacks.
- **Electron Hardening & Portable Mode**:
  - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict Content-Security-Policy, filtered external navigation, Windows AppUserModelID (`com.haska.agent`), graceful `before-quit`/`SIGINT`/`SIGTERM` shutdown, and automatic portable data isolation (`PORTABLE_EXECUTABLE_DIR/haska-agent-data` with read-only fallback).
- **HASKA SIGNAL Motion Architecture**:
  - Lightweight GPU-composited SVG + CSS startup choreography driven by real initialization stages (`health` → `providers` → `sessions` → `ready`), honoring OS `prefers-reduced-motion`, user motion settings, and instant Skip. See [motion-and-accessibility.md](./motion-and-accessibility.md).

---

## 4. Extensibility

- **Adding a New API Provider**: Add a single declarative `ProviderTemplate` object in `packages/core/src/providers/registry.ts` (ID, display name, default base URL, supported protocols, auth header strategy, discovery path, default models, documentation URL) — zero changes to `AgentEngine`, CLI, or UI required.
- **Adding a Skill**: Drop a folder containing `SKILL.md` into `<workspace>/.haska/skills/`, `<workspace>/.agents/skills/`, or `$HASKA_HOME/skills/`. Metadata loads at startup; full instructions load only when invoked.
- **Adding an MCP Server**: Configure stdio (`command` + `args` + `env`) or remote Streamable HTTP (`url` + `headers`) in `$HASKA_HOME/mcp.json` or via CLI/Desktop UI; discovered tools are automatically namespaced as `mcp__<server>__<tool>` and governed by HASKA's permission engine.
