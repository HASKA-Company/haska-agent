# Quick Start Guide (English)

Get productive with **HASKA Agent** in under 2 minutes.

## Step 1: Launch HASKA Agent
- **Desktop**: Open **HASKA Agent** from your Applications / Start Menu.
- **CLI**: Run `haska` inside any project directory (or `haska ui` to open the Studio UI).

## Step 2: Add Your API Key
1. Click **Providers & API Keys** (or run `haska provider set <id> --api-key "<key>" --activate`).
2. Choose your provider:
   - **MiraiAPI** (`miraiapi`)
   - **MWAPI** (`mwapi`)
   - **Anthropic** (`anthropic`)
   - **OpenAI** (`openai`)
   - **Ollama (Local)** (`ollama` — no API key needed)
   - **Custom Provider** (`custom`)
3. Paste your API key and click **Test Connection**.
4. Pick a discovered model (or enter your exact Model ID) and click **Save & Activate**.

## Step 3: Pick Your Permission Mode & Reasoning Level
- **Permission Mode** (defaults to safe `Workspace`):
  - `Read Only` / `Plan Mode`: Zero modifications, ideal for audits and architecture.
  - `Workspace`: Asks your approval before file edits, shell commands, browser, or MCP actions.
  - `Auto Approve`: Auto-runs safe workspace edits & commands while still confirming destructive operations.
  - `Full Access`: Opt-in mode enabling cross-workspace access, browser automation, and desktop computer use (never elevates to `sudo`/Administrator).
- **Reasoning Effort**: Select `Low`, `Medium`, `High`, or `Max` when supported by your chosen model/protocol.
- **Performance Profile**: Choose `Fast`, `Standard`, or `Deep`.

## Step 4: Replace an Expired Key Anytime
When a key expires or runs out of quota:
- **Desktop / UI**: Open **Providers & API Keys** → select provider → paste new key → **Test Connection** → **Save & Activate**.
- **CLI**: Run `/key <providerId>` inside an active chat or `haska provider set <providerId> --api-key "<new-key>"`.

Your existing sessions and workspace context continue seamlessly without losing progress.
