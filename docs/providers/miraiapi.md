# MiraiAPI Provider Guide

MiraiAPI (`miraiapi.com`) is a multi-model API gateway supporting OpenAI-compatible and Anthropic-compatible routes depending on the package/voucher activated in your MiraiAPI account.

## Quick Setup (Desktop / Studio UI)

1. Open **Providers & API Keys** and select **MiraiAPI**.
2. Paste your `sk-...` API key generated from `https://miraiapi.com/usage/#config`.
3. Choose the **API Protocol** matching your package:
   - **OpenAI Chat (`openai-chat`)**: uses `https://api.miraiapi.com/v1` with `Authorization: Bearer <key>`.
   - **Anthropic Messages (`anthropic-messages`)**: uses `https://api.miraiapi.com` with `x-api-key: <key>`.
   - **OpenAI Responses (`openai-responses`)**: uses `https://api.miraiapi.com/v1` (only if your active package supports `/v1/responses`).
4. Click **Test Connection** to verify access and auto-discover available models.
5. Select your model (or enter the exact Model ID shown in your MiraiAPI dashboard) and click **Save & Activate**.

## Quick Setup (CLI)

```bash
haska provider set miraiapi \
  --protocol openai-chat \
  --api-key "sk-your-miraiapi-key" \
  --model "gpt-5.2" \
  --activate

haska provider test miraiapi
```

For Anthropic-compatible MiraiAPI packages:

```bash
haska provider set miraiapi \
  --protocol anthropic-messages \
  --api-key "sk-your-miraiapi-key" \
  --model "claude-sonnet-4-6" \
  --activate
```

## Replacing an Expired Key

- **UI**: Click **Providers & API Keys → MiraiAPI → Replace Key**, paste your new key, test, and save.
- **CLI**: Re-run `haska provider set miraiapi --api-key "sk-new-key"`. Your existing sessions stay intact and immediately resume with the new key.

## Compatibility & Privacy Notes

- Available models, rate limits, and protocol support depend strictly on your redeemed MiraiAPI package.
- Requests go directly from your machine to `api.miraiapi.com` under MiraiAPI's privacy policy.
