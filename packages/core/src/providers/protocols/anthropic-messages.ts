import type {
  CanonicalMessage,
  ContentPart,
  ModelCapabilities,
  ProviderConfig,
  ReasoningEffort,
  TokenUsage,
  ToolCallPart,
  ToolDefinition,
} from '../../types/index.js';
import { parseSseStream } from '../sse.js';

export interface ProtocolTurnRequest {
  provider: ProviderConfig;
  apiKey: string | null;
  modelId: string;
  systemPrompt: string;
  messages: CanonicalMessage[];
  tools: ToolDefinition[];
  capabilities: ModelCapabilities;
  reasoningEffort: ReasoningEffort | null;
  maxOutputTokens: number;
  signal?: AbortSignal;
  onTextDelta?: (delta: string) => void;
  onThinkingDelta?: (delta: string) => void;
}

export interface ProtocolTurnResponse {
  parts: ContentPart[];
  usage: TokenUsage;
  stopReason: string;
}

const ANTHROPIC_BUDGET_MAP: Record<ReasoningEffort, number> = {
  low: 2048,
  medium: 6144,
  high: 16384,
  max: 24576,
};

function joinEndpoint(baseUrl: string, suffix: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (cleanBase.endsWith('/v1') && suffix.startsWith('/v1/')) {
    return `${cleanBase}${suffix.slice(3)}`;
  }
  return `${cleanBase}${suffix}`;
}

function toAnthropicMessages(messages: CanonicalMessage[]): Array<{ role: 'user' | 'assistant'; content: unknown[] }> {
  const out: Array<{ role: 'user' | 'assistant'; content: unknown[] }> = [];

  for (const msg of messages) {
    if (msg.role === 'system') continue;

    if (msg.role === 'tool') {
      const blocks = msg.parts
        .filter((p): p is Extract<ContentPart, { type: 'tool_result' }> => p.type === 'tool_result')
        .map((p) => ({
          type: 'tool_result',
          tool_use_id: p.toolCallId,
          content: p.content,
          is_error: p.isError ?? false,
        }));
      if (blocks.length > 0) {
        const prev = out[out.length - 1];
        if (prev && prev.role === 'user') {
          prev.content.push(...blocks);
        } else {
          out.push({ role: 'user', content: blocks });
        }
      }
      continue;
    }

    const role: 'user' | 'assistant' = msg.role === 'assistant' ? 'assistant' : 'user';
    const blocks: unknown[] = [];

    for (const part of msg.parts) {
      if (part.type === 'text' && part.text.length > 0) {
        blocks.push({ type: 'text', text: part.text });
      } else if (part.type === 'thinking' && role === 'assistant' && part.signature) {
        // Preserve verified Anthropic thinking blocks across tool loops; drop unsigned cross-provider traces.
        blocks.push({
          type: 'thinking',
          thinking: part.thinking,
          signature: part.signature,
        });
      } else if (part.type === 'tool_call' && role === 'assistant') {
        blocks.push({
          type: 'tool_use',
          id: part.id,
          name: part.name,
          input: part.arguments,
        });
      } else if (part.type === 'image' && role === 'user') {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: part.mediaType,
            data: part.base64Data,
          },
        });
      }
    }

    if (blocks.length === 0) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === role) {
      prev.content.push(...blocks);
    } else {
      out.push({ role, content: blocks });
    }
  }

  return out;
}

export function buildAnthropicPayload(req: ProtocolTurnRequest): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: req.modelId,
    max_tokens: req.maxOutputTokens,
    stream: true,
    system: req.systemPrompt,
    messages: toAnthropicMessages(req.messages),
  };

  if (req.tools.length > 0 && req.capabilities.supportsTools) {
    payload.tools = req.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema,
    }));
  }

  if (req.reasoningEffort && req.capabilities.reasoningMode === 'anthropic_adaptive') {
    payload.thinking = { type: 'adaptive' };
    payload.output_config = { effort: req.reasoningEffort };
    payload.max_tokens = Math.max(req.maxOutputTokens, 16000);
  } else if (req.reasoningEffort && req.capabilities.reasoningMode === 'anthropic_budget') {
    const budget = ANTHROPIC_BUDGET_MAP[req.reasoningEffort] ?? 6144;
    const maxTokens = Math.max(req.maxOutputTokens, budget + 4096);
    payload.max_tokens = maxTokens;
    payload.thinking = { type: 'enabled', budget_tokens: budget };
  }

  return payload;
}

export async function executeAnthropicMessagesTurn(
  req: ProtocolTurnRequest,
): Promise<ProtocolTurnResponse> {
  const url = joinEndpoint(req.provider.baseUrl, '/v1/messages');
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'anthropic-version': '2023-06-01',
    ...(req.provider.extraHeaders ?? {}),
  };

  if (req.apiKey) {
    if (req.provider.authHeader === 'bearer') {
      headers['authorization'] = `Bearer ${req.apiKey}`;
    } else if (req.provider.authHeader === 'x-api-key') {
      headers['x-api-key'] = req.apiKey;
    }
  }

  const payload = buildAnthropicPayload(req);
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: req.signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`Anthropic Messages HTTP ${response.status}: ${errText.slice(0, 600)}`);
    (err as Error & { status?: number; retryAfter?: string | null }).status = response.status;
    (err as Error & { status?: number; retryAfter?: string | null }).retryAfter =
      response.headers.get('retry-after');
    throw err;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    // Non-streaming JSON fallback if an intermediary returns JSON.
    const json = (await response.json()) as {
      content?: Array<Record<string, unknown>>;
      stop_reason?: string;
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number };
    };
    const parts: ContentPart[] = [];
    for (const block of json.content ?? []) {
      if (block.type === 'text' && typeof block.text === 'string') {
        req.onTextDelta?.(block.text);
        parts.push({ type: 'text', text: block.text });
      } else if (block.type === 'thinking' && typeof block.thinking === 'string') {
        req.onThinkingDelta?.(block.thinking);
        parts.push({
          type: 'thinking',
          thinking: block.thinking,
          signature: typeof block.signature === 'string' ? block.signature : undefined,
        });
      } else if (block.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string') {
        parts.push({
          type: 'tool_call',
          id: block.id,
          name: block.name,
          arguments: (block.input as Record<string, unknown>) ?? {},
        });
      }
    }
    const inputTokens = json.usage?.input_tokens ?? 0;
    const outputTokens = json.usage?.output_tokens ?? 0;
    return {
      parts,
      stopReason: json.stop_reason ?? 'end_turn',
      usage: {
        inputTokens,
        outputTokens,
        cacheReadTokens: json.usage?.cache_read_input_tokens,
        totalTokens: inputTokens + outputTokens,
      },
    };
  }

  interface BlockAccumulator {
    kind: 'text' | 'thinking' | 'tool_use';
    text: string;
    signature: string;
    id: string;
    name: string;
    inputJson: string;
  }

  const blocks = new Map<number, BlockAccumulator>();
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let stopReason = 'end_turn';

  for await (const ev of parseSseStream(response.body, req.signal)) {
    if (!ev.data || ev.data === '[DONE]') continue;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(ev.data) as Record<string, unknown>;
    } catch {
      continue;
    }

    const eventType = (parsed.type as string | undefined) ?? ev.event;
    if (eventType === 'message_start') {
      const msg = parsed.message as { usage?: Record<string, number> } | undefined;
      if (msg?.usage) {
        inputTokens = msg.usage.input_tokens ?? inputTokens;
        cacheReadTokens = msg.usage.cache_read_input_tokens ?? cacheReadTokens;
        cacheWriteTokens = msg.usage.cache_creation_input_tokens ?? cacheWriteTokens;
      }
    } else if (eventType === 'content_block_start') {
      const index = Number(parsed.index ?? 0);
      const cb = parsed.content_block as Record<string, unknown> | undefined;
      if (!cb) continue;
      if (cb.type === 'text') {
        blocks.set(index, { kind: 'text', text: String(cb.text ?? ''), signature: '', id: '', name: '', inputJson: '' });
      } else if (cb.type === 'thinking') {
        blocks.set(index, {
          kind: 'thinking',
          text: String(cb.thinking ?? ''),
          signature: String(cb.signature ?? ''),
          id: '',
          name: '',
          inputJson: '',
        });
      } else if (cb.type === 'tool_use') {
        blocks.set(index, {
          kind: 'tool_use',
          text: '',
          signature: '',
          id: String(cb.id ?? `tool_${index}`),
          name: String(cb.name ?? ''),
          inputJson: '',
        });
      }
    } else if (eventType === 'content_block_delta') {
      const index = Number(parsed.index ?? 0);
      const delta = parsed.delta as Record<string, unknown> | undefined;
      const acc = blocks.get(index);
      if (!delta || !acc) continue;
      if (delta.type === 'text_delta' && typeof delta.text === 'string') {
        acc.text += delta.text;
        req.onTextDelta?.(delta.text);
      } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
        acc.text += delta.thinking;
        req.onThinkingDelta?.(delta.thinking);
      } else if (delta.type === 'signature_delta' && typeof delta.signature === 'string') {
        acc.signature += delta.signature;
      } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
        acc.inputJson += delta.partial_json;
      }
    } else if (eventType === 'message_delta') {
      const delta = parsed.delta as { stop_reason?: string } | undefined;
      if (delta?.stop_reason) stopReason = delta.stop_reason;
      const usage = parsed.usage as Record<string, number> | undefined;
      if (usage?.output_tokens !== undefined) {
        outputTokens = usage.output_tokens;
      }
    } else if (eventType === 'error') {
      const errObj = parsed.error as { message?: string } | undefined;
      throw new Error(`Anthropic stream error: ${errObj?.message ?? JSON.stringify(parsed)}`);
    }
  }

  const ordered = [...blocks.entries()].sort((a, b) => a[0] - b[0]);
  const parts: ContentPart[] = [];

  for (const [, acc] of ordered) {
    if (acc.kind === 'text' && acc.text.length > 0) {
      parts.push({ type: 'text', text: acc.text });
    } else if (acc.kind === 'thinking' && acc.text.length > 0) {
      parts.push({
        type: 'thinking',
        thinking: acc.text,
        signature: acc.signature || undefined,
      });
    } else if (acc.kind === 'tool_use') {
      let parsedArgs: Record<string, unknown> = {};
      if (acc.inputJson.trim()) {
        try {
          parsedArgs = JSON.parse(acc.inputJson) as Record<string, unknown>;
        } catch {
          parsedArgs = { _raw: acc.inputJson };
        }
      }
      const callPart: ToolCallPart = {
        type: 'tool_call',
        id: acc.id,
        name: acc.name,
        arguments: parsedArgs,
        rawArguments: acc.inputJson,
      };
      parts.push(callPart);
    }
  }

  return {
    parts,
    stopReason,
    usage: {
      inputTokens,
      outputTokens,
      cacheReadTokens: cacheReadTokens || undefined,
      cacheWriteTokens: cacheWriteTokens || undefined,
      totalTokens: inputTokens + outputTokens,
    },
  };
}
