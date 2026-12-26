import type {
  CanonicalMessage,
  ContentPart,
  ToolCallPart,
} from '../../types/index.js';
import { parseSseStream } from '../sse.js';
import type { ProtocolTurnRequest, ProtocolTurnResponse } from './anthropic-messages.js';

function joinEndpoint(baseUrl: string, suffix: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (cleanBase.endsWith('/v1') && suffix.startsWith('/v1/')) {
    return `${cleanBase}${suffix.slice(3)}`;
  }
  return `${cleanBase}${suffix}`;
}

function toResponsesInputItems(messages: CanonicalMessage[]): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];

  for (const msg of messages) {
    if (msg.role === 'system') continue;

    if (msg.role === 'tool') {
      for (const part of msg.parts) {
        if (part.type === 'tool_result') {
          items.push({
            type: 'function_call_output',
            call_id: part.toolCallId,
            output: part.content,
          });
        }
      }
      continue;
    }

    if (msg.role === 'assistant') {
      for (const part of msg.parts) {
        if (part.type === 'thinking' && part.rawItem) {
          // Preserve OpenAI Responses reasoning item for multi-turn tool-call continuity.
          items.push(part.rawItem);
        } else if (part.type === 'text' && part.text.length > 0) {
          items.push({
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: part.text }],
          });
        } else if (part.type === 'tool_call') {
          items.push({
            type: 'function_call',
            call_id: part.id,
            name: part.name,
            arguments: JSON.stringify(part.arguments),
          });
        }
      }
      continue;
    }

    // User message
    const content: unknown[] = [];
    for (const part of msg.parts) {
      if (part.type === 'text') {
        content.push({ type: 'input_text', text: part.text });
      } else if (part.type === 'image') {
        content.push({
          type: 'input_image',
          image_url: `data:${part.mediaType};base64,${part.base64Data}`,
        });
      }
    }
    if (content.length > 0) {
      items.push({ type: 'message', role: 'user', content });
    }
  }

  return items;
}

export function buildOpenAiResponsesPayload(req: ProtocolTurnRequest): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: req.modelId,
    instructions: req.systemPrompt,
    input: toResponsesInputItems(req.messages),
    max_output_tokens: req.maxOutputTokens,
    stream: true,
  };

  if (req.tools.length > 0 && req.capabilities.supportsTools) {
    payload.tools = req.tools.map((t) => ({
      type: 'function',
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    }));
  }

  if (req.reasoningEffort && req.capabilities.reasoningMode === 'openai_responses') {
    payload.reasoning = {
      effort: req.reasoningEffort === 'max' ? 'xhigh' : req.reasoningEffort,
      summary: 'auto',
    };
  }

  return payload;
}

export async function executeOpenAiResponsesTurn(
  req: ProtocolTurnRequest,
): Promise<ProtocolTurnResponse> {
  const url = joinEndpoint(req.provider.baseUrl, '/v1/responses');
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(req.provider.extraHeaders ?? {}),
  };

  if (req.apiKey) {
    if (req.provider.authHeader === 'bearer') {
      headers['authorization'] = `Bearer ${req.apiKey}`;
    } else if (req.provider.authHeader === 'x-api-key') {
      headers['x-api-key'] = req.apiKey;
    }
  }

  const payload = buildOpenAiResponsesPayload(req);
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: req.signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`OpenAI Responses HTTP ${response.status}: ${errText.slice(0, 600)}`);
    (err as Error & { status?: number; retryAfter?: string | null }).status = response.status;
    (err as Error & { status?: number; retryAfter?: string | null }).retryAfter =
      response.headers.get('retry-after');
    throw err;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    const json = (await response.json()) as {
      status?: string;
      output?: Array<Record<string, unknown>>;
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        total_tokens?: number;
        output_tokens_details?: { reasoning_tokens?: number };
      };
    };
    const parts: ContentPart[] = [];
    for (const item of json.output ?? []) {
      if (item.type === 'reasoning') {
        const summaries = Array.isArray(item.summary)
          ? (item.summary as Array<{ text?: string }>).map((s) => s.text ?? '').join('\n')
          : '';
        if (summaries) req.onThinkingDelta?.(summaries);
        parts.push({ type: 'thinking', thinking: summaries, rawItem: item });
      } else if (item.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content as Array<{ type?: string; text?: string }>) {
          if (c.type === 'output_text' && typeof c.text === 'string') {
            req.onTextDelta?.(c.text);
            parts.push({ type: 'text', text: c.text });
          }
        }
      } else if (item.type === 'function_call') {
        const rawArgs = String(item.arguments ?? '{}');
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(rawArgs) as Record<string, unknown>;
        } catch {
          args = { _raw: rawArgs };
        }
        parts.push({
          type: 'tool_call',
          id: String(item.call_id ?? item.id ?? 'call_0'),
          name: String(item.name ?? ''),
          arguments: args,
          rawArguments: rawArgs,
        });
      }
    }
    const inputTokens = json.usage?.input_tokens ?? 0;
    const outputTokens = json.usage?.output_tokens ?? 0;
    return {
      parts,
      stopReason: json.status ?? 'completed',
      usage: {
        inputTokens,
        outputTokens,
        reasoningTokens: json.usage?.output_tokens_details?.reasoning_tokens,
        totalTokens: json.usage?.total_tokens ?? inputTokens + outputTokens,
      },
    };
  }

  let textAcc = '';
  let thinkingAcc = '';
  const preservedReasoningItems: Array<Record<string, unknown>> = [];
  const toolCalls = new Map<string, { callId: string; name: string; argsJson: string }>();
  let inputTokens = 0;
  let outputTokens = 0;
  let reasoningTokens: number | undefined;
  let stopReason = 'completed';

  for await (const ev of parseSseStream(response.body, req.signal)) {
    if (!ev.data || ev.data === '[DONE]') continue;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(ev.data) as Record<string, unknown>;
    } catch {
      continue;
    }

    const type = (parsed.type as string | undefined) ?? ev.event;
    if (type === 'response.output_text.delta' && typeof parsed.delta === 'string') {
      textAcc += parsed.delta;
      req.onTextDelta?.(parsed.delta);
    } else if (
      (type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta') &&
      typeof parsed.delta === 'string'
    ) {
      thinkingAcc += parsed.delta;
      req.onThinkingDelta?.(parsed.delta);
    } else if (type === 'response.output_item.added') {
      const item = parsed.item as Record<string, unknown> | undefined;
      if (item?.type === 'function_call') {
        const key = String(item.id ?? item.call_id ?? `fc_${toolCalls.size}`);
        toolCalls.set(key, {
          callId: String(item.call_id ?? item.id ?? key),
          name: String(item.name ?? ''),
          argsJson: typeof item.arguments === 'string' ? item.arguments : '',
        });
      }
    } else if (type === 'response.function_call_arguments.delta') {
      const itemId = String(parsed.item_id ?? '');
      const delta = typeof parsed.delta === 'string' ? parsed.delta : '';
      const entry = toolCalls.get(itemId);
      if (entry) {
        entry.argsJson += delta;
      }
    } else if (type === 'response.output_item.done') {
      const item = parsed.item as Record<string, unknown> | undefined;
      if (item?.type === 'reasoning') {
        preservedReasoningItems.push(item);
      } else if (item?.type === 'function_call') {
        const key = String(item.id ?? item.call_id ?? '');
        const existing = toolCalls.get(key);
        const finalCallId = String(item.call_id ?? existing?.callId ?? key);
        const finalName = String(item.name ?? existing?.name ?? '');
        const finalArgs =
          typeof item.arguments === 'string' && item.arguments.length > 0
            ? item.arguments
            : existing?.argsJson ?? '{}';
        toolCalls.set(key, { callId: finalCallId, name: finalName, argsJson: finalArgs });
      }
    } else if (type === 'response.completed' || type === 'response.incomplete') {
      const resp = parsed.response as {
        status?: string;
        usage?: {
          input_tokens?: number;
          output_tokens?: number;
          output_tokens_details?: { reasoning_tokens?: number };
        };
      } | undefined;
      stopReason = resp?.status ?? (type === 'response.completed' ? 'completed' : 'incomplete');
      if (resp?.usage) {
        inputTokens = resp.usage.input_tokens ?? inputTokens;
        outputTokens = resp.usage.output_tokens ?? outputTokens;
        reasoningTokens = resp.usage.output_tokens_details?.reasoning_tokens ?? reasoningTokens;
      }
    } else if (type === 'response.failed' || type === 'error') {
      const errObj = (parsed.response as { error?: { message?: string } } | undefined)?.error ??
        (parsed.error as { message?: string } | undefined);
      throw new Error(`OpenAI Responses error: ${errObj?.message ?? JSON.stringify(parsed)}`);
    }
  }

  const parts: ContentPart[] = [];
  if (preservedReasoningItems.length > 0) {
    for (const rawItem of preservedReasoningItems) {
      parts.push({
        type: 'thinking',
        thinking: thinkingAcc,
        rawItem,
      });
    }
  } else if (thinkingAcc) {
    parts.push({ type: 'thinking', thinking: thinkingAcc });
  }

  if (textAcc) {
    parts.push({ type: 'text', text: textAcc });
  }

  for (const tc of toolCalls.values()) {
    let parsedArgs: Record<string, unknown> = {};
    if (tc.argsJson.trim()) {
      try {
        parsedArgs = JSON.parse(tc.argsJson) as Record<string, unknown>;
      } catch {
        parsedArgs = { _raw: tc.argsJson };
      }
    }
    const callPart: ToolCallPart = {
      type: 'tool_call',
      id: tc.callId,
      name: tc.name,
      arguments: parsedArgs,
      rawArguments: tc.argsJson,
    };
    parts.push(callPart);
  }

  return {
    parts,
    stopReason,
    usage: {
      inputTokens,
      outputTokens,
      reasoningTokens,
      totalTokens: inputTokens + outputTokens,
    },
  };
}
