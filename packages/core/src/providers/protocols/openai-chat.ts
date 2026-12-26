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

function toOpenAiChatMessages(
  systemPrompt: string,
  messages: CanonicalMessage[],
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (systemPrompt.trim()) {
    out.push({ role: 'system', content: systemPrompt });
  }

  for (const msg of messages) {
    if (msg.role === 'system') continue;

    if (msg.role === 'tool') {
      for (const part of msg.parts) {
        if (part.type === 'tool_result') {
          out.push({
            role: 'tool',
            tool_call_id: part.toolCallId,
            content: part.content,
          });
        }
      }
      continue;
    }

    if (msg.role === 'assistant') {
      const text = msg.parts
        .filter((p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text')
        .map((p) => p.text)
        .join('');
      const toolCalls = msg.parts
        .filter((p): p is ToolCallPart => p.type === 'tool_call')
        .map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments),
          },
        }));

      const assistantMsg: Record<string, unknown> = {
        role: 'assistant',
        content: text || (toolCalls.length > 0 ? null : ''),
      };
      if (toolCalls.length > 0) {
        assistantMsg.tool_calls = toolCalls;
      }
      out.push(assistantMsg);
      continue;
    }

    // User message (text or multimodal with images).
    const hasImages = msg.parts.some((p) => p.type === 'image');
    if (!hasImages) {
      const text = msg.parts
        .filter((p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
      out.push({ role: 'user', content: text });
    } else {
      const contentArr: unknown[] = [];
      for (const p of msg.parts) {
        if (p.type === 'text') {
          contentArr.push({ type: 'text', text: p.text });
        } else if (p.type === 'image') {
          contentArr.push({
            type: 'image_url',
            image_url: { url: `data:${p.mediaType};base64,${p.base64Data}` },
          });
        }
      }
      out.push({ role: 'user', content: contentArr });
    }
  }

  return out;
}

export function buildOpenAiChatPayload(req: ProtocolTurnRequest): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: req.modelId,
    messages: toOpenAiChatMessages(req.systemPrompt, req.messages),
    stream: true,
    max_tokens: req.maxOutputTokens,
  };

  // Only include stream_options on known OpenAI-style endpoints that tolerate it;
  // omit for local Ollama if needed? Ollama supports stream_options too.
  payload.stream_options = { include_usage: true };

  if (req.tools.length > 0 && req.capabilities.supportsTools) {
    payload.tools = req.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema,
      },
    }));
  }

  if (req.reasoningEffort && req.capabilities.reasoningMode === 'openai_chat') {
    const mappedEffort = req.reasoningEffort === 'max' ? 'high' : req.reasoningEffort;
    payload.reasoning_effort = mappedEffort;
    // Reasoning models on OpenAI Chat prefer max_completion_tokens over max_tokens.
    delete payload.max_tokens;
    payload.max_completion_tokens = req.maxOutputTokens;
  }

  return payload;
}

export async function executeOpenAiChatTurn(
  req: ProtocolTurnRequest,
): Promise<ProtocolTurnResponse> {
  const url = joinEndpoint(req.provider.baseUrl, '/v1/chat/completions');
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

  const payload = buildOpenAiChatPayload(req);
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: req.signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`OpenAI Chat Completions HTTP ${response.status}: ${errText.slice(0, 600)}`);
    (err as Error & { status?: number; retryAfter?: string | null }).status = response.status;
    (err as Error & { status?: number; retryAfter?: string | null }).retryAfter =
      response.headers.get('retry-after');
    throw err;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    const json = (await response.json()) as {
      choices?: Array<{
        finish_reason?: string;
        message?: {
          content?: string | null;
          reasoning_content?: string | null;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        completion_tokens_details?: { reasoning_tokens?: number };
      };
    };
    const choice = json.choices?.[0];
    const parts: ContentPart[] = [];
    if (choice?.message?.reasoning_content) {
      req.onThinkingDelta?.(choice.message.reasoning_content);
      parts.push({ type: 'thinking', thinking: choice.message.reasoning_content });
    }
    if (choice?.message?.content) {
      req.onTextDelta?.(choice.message.content);
      parts.push({ type: 'text', text: choice.message.content });
    }
    for (const tc of choice?.message?.tool_calls ?? []) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        args = { _raw: tc.function.arguments };
      }
      parts.push({
        type: 'tool_call',
        id: tc.id,
        name: tc.function.name,
        arguments: args,
        rawArguments: tc.function.arguments,
      });
    }
    const inputTokens = json.usage?.prompt_tokens ?? 0;
    const outputTokens = json.usage?.completion_tokens ?? 0;
    return {
      parts,
      stopReason: choice?.finish_reason ?? 'stop',
      usage: {
        inputTokens,
        outputTokens,
        reasoningTokens: json.usage?.completion_tokens_details?.reasoning_tokens,
        totalTokens: json.usage?.total_tokens ?? inputTokens + outputTokens,
      },
    };
  }

  let textAcc = '';
  let thinkingAcc = '';
  let stopReason = 'stop';
  let inputTokens = 0;
  let outputTokens = 0;
  let reasoningTokens: number | undefined;

  const toolMap = new Map<number, { id: string; name: string; argsJson: string }>();

  for await (const ev of parseSseStream(response.body, req.signal)) {
    if (!ev.data || ev.data === '[DONE]') continue;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(ev.data) as Record<string, unknown>;
    } catch {
      continue;
    }

    const usage = parsed.usage as
      | {
          prompt_tokens?: number;
          completion_tokens?: number;
          completion_tokens_details?: { reasoning_tokens?: number };
        }
      | undefined;
    if (usage) {
      inputTokens = usage.prompt_tokens ?? inputTokens;
      outputTokens = usage.completion_tokens ?? outputTokens;
      if (usage.completion_tokens_details?.reasoning_tokens !== undefined) {
        reasoningTokens = usage.completion_tokens_details.reasoning_tokens;
      }
    }

    const choices = parsed.choices as
      | Array<{
          finish_reason?: string | null;
          delta?: {
            content?: string | null;
            reasoning_content?: string | null;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>
      | undefined;
    const choice = choices?.[0];
    if (!choice) continue;
    if (choice.finish_reason) stopReason = choice.finish_reason;

    const delta = choice.delta;
    if (!delta) continue;

    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
      thinkingAcc += delta.reasoning_content;
      req.onThinkingDelta?.(delta.reasoning_content);
    }

    if (typeof delta.content === 'string' && delta.content.length > 0) {
      textAcc += delta.content;
      req.onTextDelta?.(delta.content);
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        const existing = toolMap.get(idx) ?? {
          id: tc.id ?? `call_${idx}`,
          name: '',
          argsJson: '',
        };
        if (tc.id) existing.id = tc.id;
        if (tc.function?.name) existing.name += tc.function.name;
        if (tc.function?.arguments) existing.argsJson += tc.function.arguments;
        toolMap.set(idx, existing);
      }
    }
  }

  const parts: ContentPart[] = [];
  if (thinkingAcc) parts.push({ type: 'thinking', thinking: thinkingAcc });
  if (textAcc) parts.push({ type: 'text', text: textAcc });

  for (const [, tc] of [...toolMap.entries()].sort((a, b) => a[0] - b[0])) {
    let parsedArgs: Record<string, unknown> = {};
    if (tc.argsJson.trim()) {
      try {
        parsedArgs = JSON.parse(tc.argsJson) as Record<string, unknown>;
      } catch {
        parsedArgs = { _raw: tc.argsJson };
      }
    }
    parts.push({
      type: 'tool_call',
      id: tc.id,
      name: tc.name,
      arguments: parsedArgs,
      rawArguments: tc.argsJson,
    });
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
