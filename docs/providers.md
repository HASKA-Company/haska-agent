# Universal API Provider System & Compatibility Matrix

HASKA Agent separates **provider templates** from **wire protocols** and **honest model capabilities**. You can add any new provider by adding a declarative entry in `packages/core/src/providers/registry.ts`—without modifying the agent loop, CLI, or UI.

## 1. Supported Wire Protocols

| Protocol ID | Endpoint | Streaming | Tool Calling | Reasoning Effort Wire Field |
| :--- | :--- | :--- | :--- | :--- |
| `anthropic-messages` | `POST /v1/messages` | SSE (`content_block_delta`) | Native `tool_use` / `tool_result` | Adaptive (`thinking: {type:"adaptive"}` + `output_config.effort`) or Legacy (`thinking: {type:"enabled", budget_tokens}`) |
| `openai-responses` | `POST /v1/responses` | SSE (`response.output_text.delta`, `function_call_arguments.delta`) | Native `function_call` / `function_call_output` + reasoning item round-trip | `reasoning: { effort: "low" \| "medium" \| "high" \| "xhigh" }` |
| `openai-chat` | `POST /v1/chat/completions` | SSE (`choices[].delta`) | Native `tool_calls` / `tool` | `reasoning_effort: "low" \| "medium" \| "high"` (only on reasoning-capable models; omitted otherwise) |

> **Honest Capabilities Rule**: If a model or protocol does not support reasoning effort (e.g., `gpt-4o`, `claude-3-5-*`, or custom non-reasoning endpoints), HASKA Agent omits the parameter on the wire and disables unsupported effort buttons in the UI rather than displaying fake controls.

---

## 2. Pre-Configured Providers

| Provider | Default Protocol | Supported Protocols | Default Base URL | Auth Header | Model Discovery (`/models`) | Guide |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **MiraiAPI** | `openai-chat` | `openai-chat`, `anthropic-messages`, `openai-responses` | `https://api.miraiapi.com/v1` (or `https://api.miraiapi.com` for Anthropic) | `Bearer` / `x-api-key` | Supported (package-dependent fallback) | [miraiapi.md](./providers/miraiapi.md) |
| **MWAPI** | `anthropic-messages` | `anthropic-messages`, `openai-chat`, `openai-responses` | `https://api.mwapi.dev` (or `/v1` for OpenAI) | `Bearer` | Supported (package-dependent fallback) | [mwapi.md](./providers/mwapi.md) |
| **Anthropic** | `anthropic-messages` | `anthropic-messages` | `https://api.anthropic.com` | `x-api-key` | Supported (`GET /v1/models`) | [anthropic.md](./providers/anthropic.md) |
| **OpenAI** | `openai-responses` | `openai-responses`, `openai-chat` | `https://api.openai.com/v1` | `Bearer` | Supported (`GET /v1/models`) | [openai.md](./providers/openai.md) |
| **Ollama (Local)** | `openai-chat` | `openai-chat` | `http://127.0.0.1:11434/v1` | None | Supported (`GET /v1/models`) | [custom-local.md](./providers/custom-local.md) |
| **Custom Provider** | `openai-chat` | All 3 protocols | User-defined | Configurable | Auto-detect + manual Model ID | [custom-local.md](./providers/custom-local.md) |

---

## 3. Compatibility Reality Check

Not every third-party API voucher/package supports every external coding tool or every protocol simultaneously:

- Some relay packages are scoped exclusively to **Anthropic `/v1/messages`** (compatible with Claude Code and HASKA Agent in `anthropic-messages` mode).
- Some packages are scoped to **OpenAI `/v1/chat/completions`** or **OpenAI `/v1/responses`** (compatible with Codex CLI and HASKA Agent in `openai-responses` or `openai-chat` mode).
- Always run **Test Connection** (`haska provider test <id>` or the UI button) after entering a new or replacement API key to verify authentication, latency, and the exact models available on your key.
