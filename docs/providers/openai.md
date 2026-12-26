# OpenAI Provider Guide

Connect directly to the official OpenAI API (`https://api.openai.com/v1`).

## Verified Protocol Features
- **OpenAI Responses API (`openai-responses`, default)**: `POST /v1/responses` with streaming output items, `reasoning: { effort: "low" | "medium" | "high" | "xhigh" }` on reasoning-capable models, and full reasoning item round-tripping across tool calls.
- **OpenAI Chat Completions (`openai-chat`)**: `POST /v1/chat/completions` with streaming tool calls and `reasoning_effort` (`low` / `medium` / `high`) where supported.
- Live model discovery via `GET /v1/models`.

## CLI Setup

```bash
haska provider set openai \
  --protocol openai-responses \
  --api-key "sk-your-openai-key" \
  --model "gpt-5.2" \
  --activate

haska provider test openai
```
