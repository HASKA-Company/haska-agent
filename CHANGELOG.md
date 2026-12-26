# Changelog

All notable changes to **HASKA Agent** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-26

### Added
- **Shared Core Engine (`@haska-agent/core`)**:
  - Universal API Provider System supporting Anthropic Messages API (`/v1/messages`), OpenAI Responses API (`/v1/responses`), OpenAI Chat Completions API (`/v1/chat/completions`), Custom OpenAI-compatible endpoints, and local models (Ollama/LM Studio).
  - Pre-configured provider templates for **MiraiAPI**, **MWAPI**, **Anthropic**, **OpenAI**, **Ollama (Local)**, and **Custom Provider**, with automatic model discovery and manual fallback.
  - Honest per-model capability negotiation wiring real reasoning effort (`low`/`medium`/`high`/`max`) to Anthropic adaptive/extended thinking (`thinking` + `output_config.effort`), OpenAI Responses (`reasoning.effort`), and OpenAI Chat (`reasoning_effort`).
  - Performance profiles (`fast`, `standard`, `deep`), token budgeting, live context usage estimation, structured context compaction, streaming responses, retry with exponential backoff, and mid-session model/provider switching.
  - Full autonomous execution toolset: filesystem (`read_file`, `write_file`, `edit_file`, `delete_file`, `list_dir`, `glob_files`, `grep_files`), terminal (`run_command`, background tasks), browser automation via Chrome DevTools Protocol (`browser_navigate`, `browser_snapshot`, `browser_act`, `browser_screenshot`), cross-platform desktop computer use (`desktop_screenshot`, `desktop_action`, `desktop_windows`), task planning & verification (`update_plan`, `verify_task`), and isolated subagents (`spawn_subagent`).
  - Native Model Context Protocol (MCP) client supporting stdio and Streamable HTTP/SSE servers.
  - Open `SKILL.md` progressive skill discovery and on-demand loading.
  - Defense-in-depth security: 5 permission modes (`read_only`, `plan`, `workspace`, `auto_approve`, `full_access`), OS credential vault + AES-256-GCM fallback, API key redaction, secret leak detection, symlink-safe path guard, command policy blocking automatic privilege escalation, prompt-injection isolation boundaries, network host policy, and append-only JSONL audit logging.
  - SQLite (`node:sqlite`) + atomic JSON fallback session persistence and crash recovery.
- **Local Authenticated Daemon (`@haska-agent/server`)**: Loopback-only (`127.0.0.1`) HTTP REST + SSE event server with per-run cryptographic Bearer token authentication.
- **CLI (`@haska-agent/cli`)**: Interactive terminal REPL, headless automation (`haska run`), provider management (`haska provider`), session management, MCP/skills commands, diagnostics (`haska doctor`), and local Studio launcher (`haska ui`).
- **Desktop & Web Studio (`@haska-agent/web`, `@haska-agent/desktop`)**: Original HASKA typography-first workspace with full English (LTR) & Arabic (RTL) support, Light & Dark themes, live streaming, interactive approval dialogs, provider/API key quick setup & replacement, and Electron cross-platform packaging.
- **Documentation, Installers & Verification**: Research & ADRs, bilingual quick-start guides, provider docs, HASKA Store customer delivery templates (AR & EN), install/uninstall scripts, CI/release workflows, benchmark suite, and comprehensive unit/integration/E2E/security tests.
