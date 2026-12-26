# MWAPI Provider Guide

MWAPI (`mwapi.dev`) is a unified multi-model API routing gateway supporting Anthropic Messages (`/v1/messages`) and OpenAI-compatible routes.

## Quick Setup (Desktop / Studio UI)

1. Open **Providers & API Keys** and select **MWAPI**.
2. Paste your MWAPI API key.
3. Choose the protocol matching your active model family:
   - **Anthropic Messages (`anthropic-messages`, default)**: uses `https://api.mwapi.dev` (`POST /v1/messages`, `Authorization: Bearer <key>`).
   - **OpenAI Chat (`openai-chat`)**: uses `https://api.mwapi.dev/v1` (`POST /v1/chat/completions`, `Authorization: Bearer <key>`).
4. Click **Test Connection**, select your model (or enter the exact Model ID from your MWAPI dashboard), and click **Save & Activate**.

## Quick Setup (CLI)

```bash
haska provider set mwapi \
  --protocol anthropic-messages \
  --api-key "sk-your-mwapi-key" \
  --model "claude-sonnet-4-6" \
  --activate

haska provider test mwapi
```

## Replacing an Expired Key

Re-enter the new key in **Providers & API Keys → MWAPI** or run `haska provider set mwapi --api-key "sk-new-key"`.

## Compatibility & Privacy Notes

- Model availability and `/v1/responses` support depend on your active MWAPI route/package.
- Requests travel directly from your device to `api.mwapi.dev` under MWAPI's terms and privacy policy.
