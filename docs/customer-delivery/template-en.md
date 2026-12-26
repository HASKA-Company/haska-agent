# HASKA Store API Delivery Templates (English)

> **Instructions for Claude when preparing customer delivery messages:**
> - Replace every `[placeholder]` with verified order details.
> - Document only the protocols and tools genuinely supported by the customer's purchased package.
> - Confirm a stable release is published on GitHub Releases before citing the release download URL.

---

## Template 1: MiraiAPI Delivery

Thank you for your order from **HASKA Store**! Your API product is ready.

### 1. Product Details
- **Provider / Plan:** MiraiAPI (`[Plan Name]`)
- **Quota / Balance:** `[e.g., $10 credit / X tokens]`
- **Validity Period:** `[e.g., 30 days from redemption]`
- **Verified Compatible Protocols:** `[e.g., OpenAI-compatible (/v1/chat/completions) and/or Anthropic Messages (/v1/messages) per plan]`
- **Redemption Code / API Key:**
  `[CODE_OR_API_KEY]`

### 2. Activation & Standard Usage
1. Redeem your code at: `https://miraiapi.com/usage/#redeem`
2. Generate and manage your `sk-...` API key at: `https://miraiapi.com/usage/#config`
3. Use your key as usual with any tool compatible with your package:
   - **OpenAI-Compatible Base URL:** `https://api.miraiapi.com/v1`
   - **Anthropic-Compatible Base URL:** `https://api.miraiapi.com`

### 3. Free Optional Companion: HASKA Agent
You can also use your API key with **HASKA Agent** — our free, open-source Desktop & CLI AI Agent (supports Arabic RTL & English LTR, MiraiAPI, MWAPI, Anthropic, OpenAI, local Ollama, and keys from any other provider with zero vendor lock-in):

- **Official GitHub Repository:** https://github.com/HASKA-Company/haska-agent
- **Stable Release Downloads:** https://github.com/HASKA-Company/haska-agent/releases/latest
- **MiraiAPI Setup Guide:** https://github.com/HASKA-Company/haska-agent/blob/main/docs/providers/miraiapi.md

**Privacy Note:** HASKA Agent connects directly from your machine to your chosen API provider—your prompts, files, and keys are never routed through HASKA servers.

---

## Template 2: MWAPI Delivery

Thank you for your order from **HASKA Store**! Your MWAPI access is ready.

### 1. Product Details
- **Provider / Plan:** MWAPI (`[Plan Name]`)
- **Quota / Balance:** `[Actual quota/balance]`
- **Validity Period:** `[Actual validity]`
- **Verified Compatible Protocols:** `[e.g., Anthropic Messages (/v1/messages) and/or OpenAI-compatible (/v1/chat/completions) per plan]`
- **Activation Code / API Key:**
  `[CODE_OR_API_KEY]`

### 2. Activation & Standard Usage
1. Activate your code or retrieve your API key via the MWAPI portal (`https://mwapi.dev`).
2. Connect directly from any compatible tool:
   - **Anthropic Messages Base URL:** `https://api.mwapi.dev`
   - **OpenAI-Compatible Base URL:** `https://api.mwapi.dev/v1`
   - **Auth Header:** `Authorization: Bearer <API_KEY>`

### 3. Free Optional Companion: HASKA Agent
Optionally, launch **HASKA Agent** (free, open-source Desktop & CLI) and select **MWAPI** to start running real coding, file, terminal, and browser tasks immediately—and swap keys or providers whenever you want:

- **Official GitHub Repository:** https://github.com/HASKA-Company/haska-agent
- **Stable Release Downloads:** https://github.com/HASKA-Company/haska-agent/releases/latest
- **MWAPI Setup Guide:** https://github.com/HASKA-Company/haska-agent/blob/main/docs/providers/mwapi.md
