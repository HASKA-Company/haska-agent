# Anthropic Provider Guide

Connect directly to the official Anthropic Messages API (`https://api.anthropic.com`).

## Verified Protocol Features
- Endpoint: `POST /v1/messages` with `x-api-key` and `anthropic-version: 2023-06-01`
- Streaming SSE (`text_delta`, `thinking_delta`, `signature_delta`, `input_json_delta`)
- Adaptive Thinking (`thinking: { type: "adaptive" }` + `output_config.effort`: `low` / `medium` / `high` / `max` on supported Claude 4.x models) and legacy budget thinking on Claude 3.7 Sonnet
- Live model discovery via `GET /v1/models`

## CLI Setup

```bash
haska provider set anthropic \
  --api-key "sk-ant-your-key" \
  --model "claude-sonnet-4-6" \
  --activate

haska provider test anthropic
```
