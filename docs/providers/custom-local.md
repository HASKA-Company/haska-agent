# Custom & Local Models Provider Guide (Ollama, LM Studio, vLLM)

HASKA Agent connects to any OpenAI-compatible, Responses-compatible, or Anthropic-compatible API endpoint—including 100% offline local runtimes.

## Ollama (Local — Zero Cloud Data Transfer)

1. Start Ollama locally (`ollama serve`) and pull a tool-capable model (e.g., `ollama pull qwen2.5-coder:14b`).
2. Configure HASKA Agent:

```bash
haska provider set ollama \
  --model "qwen2.5-coder:14b" \
  --activate

haska provider test ollama
```

No API key is required; all traffic stays strictly on `http://127.0.0.1:11434/v1`.

## Custom Provider (OpenRouter, DeepSeek, Groq, LM Studio, Self-Hosted vLLM, etc.)

```bash
haska provider set custom \
  --base-url "https://openrouter.ai/api/v1" \
  --protocol openai-chat \
  --api-key "sk-or-your-key" \
  --model "anthropic/claude-sonnet-4.6" \
  --activate
```

In the Desktop/Web UI, open **Providers & API Keys → Custom Provider → Advanced Settings** to customize Base URL, API Protocol, Auth Header, and Model ID.
