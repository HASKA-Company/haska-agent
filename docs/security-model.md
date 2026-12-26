# HASKA Agent — Security Model & Privacy Architecture

## 1. Security Design Principles

HASKA Agent is built on **least privilege by default**, **direct user-to-provider privacy**, and **verifiable local boundaries**:

1. **Direct API Connectivity (Zero HASKA Proxy)**: Your API keys, prompts, source code, and tool outputs go directly from your machine to the API provider you choose (or `127.0.0.1` for local models). HASKA servers never sit in the inference path.
2. **Five Explicit Permission Modes**:
   - `read_only`: Inspect files and analyze workspaces only. All file writes, deletes, mutating shell commands, browser actions, and desktop inputs are blocked.
   - `plan`: Research, exploration, and structured planning (`update_plan`) only.
   - `workspace` *(default)*: Least-privilege workspace execution. Read-only workspace inspection runs smoothly; every file write, edit, delete, shell command, browser call, MCP call, or subagent requires explicit user approval.
   - `auto_approve`: Auto-approves safe workspace edits and non-destructive workspace commands; **still requires explicit per-action confirmation** for file deletion, destructive commands, network commands, browser actions, and MCP tools.
   - `full_access`: Explicit opt-in enabling cross-workspace access, browser automation, and Desktop Computer Use (`desktop_*`) strictly within your current OS user account.
3. **No Automatic Privilege Escalation**: Commands containing `sudo`, `su`, `doas`, `pkexec`, `gsudo`, `runas`, or PowerShell `-Verb RunAs` are **blocked across every permission mode**, including `full_access`.
4. **Symlink-Safe Path Guard**: All file paths are resolved via `realpath` before validation. Relative traversals (`../../`), chained symlinks escaping the workspace, null bytes, and protected directories (`~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.claude`, `~/.codex`, `~/.openclaw`, `~/.gemini`, `$HASKA_HOME/vault.enc.json`, `/etc/shadow`) are blocked.
5. **Credential Storage & Redaction**:
   - Uses OS-native vaults when available: macOS Keychain (`security`), Windows DPAPI (`ProtectedData`), Linux Secret Service (`secret-tool`).
   - Falls back cleanly to AES-256-GCM encrypted storage (`$HASKA_HOME/vault.enc.json`, `0600` permissions) with `scrypt` key derivation and machine-scoped keying.
   - `redactText()` and `redactObject()` strip configured API keys, `sk-*`, `sk-ant-*`, Bearer tokens, GitHub/AWS tokens, and private keys from error messages, tool outputs, and audit logs.
6. **Prompt Injection Defense**: Untrusted outputs from browser snapshots, web pages, and MCP servers are stripped of zero-width control characters, scanned for prompt-injection indicators, and wrapped in `<<<UNTRUSTED_EXTERNAL_CONTENT>>>` boundaries.
7. **Network & SSRF Controls**: Outbound provider, browser, and MCP URLs reject non-HTTP(S) schemes (`file://`, `javascript:`, `gopher://`) and cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`, `100.100.100.200`), and support user `allowedDomains` / `blockedDomains`.
8. **Hardened Local Daemon & Electron Shell**:
   - `@haska-agent/server` binds strictly to `127.0.0.1`, validates `Host` against DNS rebinding, rejects foreign `Origin` headers, and enforces a cryptographically random per-run Bearer token using constant-time comparison (`crypto.timingSafeEqual`).
   - `@haska-agent/desktop` enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, and filtered external navigation.
9. **Append-Only Redacted Audit Trail**: Security events, permission denials, tool executions, key rotations, and prompt-injection warnings are recorded to `$HASKA_HOME/logs/audit.jsonl` (`0600`).

---

## 2. Privacy Limits with External Cloud Providers

Using any third-party cloud provider (Anthropic, OpenAI, MiraiAPI, MWAPI, or a custom remote gateway) transmits the prompt and tool context needed for your active request directly to that provider's servers under their privacy policy and data retention terms.

If you are working with regulated, confidential, or air-gapped data, select **Ollama (Local)** or a self-hosted OpenAI-compatible server on `127.0.0.1`.
