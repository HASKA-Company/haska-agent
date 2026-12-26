import crypto from 'node:crypto';
import type { CanonicalMessage, ContextUsageInfo, SessionState } from '../types/index.js';

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  // Conservative bilingual heuristic: Arabic & code average ~3.2 chars/token.
  return Math.ceil(text.length / 3.4);
}

export function estimateMessageTokens(msg: CanonicalMessage): number {
  let tokens = 8;
  for (const part of msg.parts) {
    if (part.type === 'text') tokens += estimateTextTokens(part.text);
    else if (part.type === 'thinking') tokens += estimateTextTokens(part.thinking);
    else if (part.type === 'tool_call') {
      tokens += estimateTextTokens(part.name) + estimateTextTokens(JSON.stringify(part.arguments));
    } else if (part.type === 'tool_result') {
      tokens += estimateTextTokens(part.toolName) + estimateTextTokens(part.content);
    } else if (part.type === 'image') {
      tokens += 1200;
    }
  }
  return tokens;
}

export function computeContextUsage(
  session: SessionState,
  systemPrompt: string,
  maxContextTokens: number,
  compactionThresholdRatio = 0.78,
): ContextUsageInfo {
  const systemTokens = estimateTextTokens(systemPrompt);
  const summaryTokens = session.compactedSummary ? estimateTextTokens(session.compactedSummary) : 0;
  const msgTokens = session.messages.reduce((sum, m) => sum + estimateMessageTokens(m), 0);
  const estimatedUsedTokens = systemTokens + summaryTokens + msgTokens;
  const utilizationRatio = maxContextTokens > 0 ? Math.min(1, estimatedUsedTokens / maxContextTokens) : 0;

  return {
    estimatedUsedTokens,
    maxContextTokens,
    utilizationRatio,
    compactionRecommended: utilizationRatio >= compactionThresholdRatio && session.messages.length > 6,
  };
}

/**
 * Deterministic, provider-independent structured context compaction.
 * Summarizes older turns (user intents, tool operations, outcomes, active plan)
 * while preserving the most recent turns verbatim so active tool loops stay coherent.
 */
export function compactSessionMessages(
  session: SessionState,
  keepRecentMessages = 6,
): { compacted: boolean; beforeMessages: number; afterMessages: number; summary: string } {
  const beforeMessages = session.messages.length;
  if (beforeMessages <= keepRecentMessages) {
    return {
      compacted: false,
      beforeMessages,
      afterMessages: beforeMessages,
      summary: session.compactedSummary ?? '',
    };
  }

  let splitIndex = beforeMessages - keepRecentMessages;
  // Never split right between an assistant tool_call and its matching tool result.
  while (splitIndex > 0 && session.messages[splitIndex]?.role === 'tool') {
    splitIndex--;
  }
  if (splitIndex <= 0) {
    return {
      compacted: false,
      beforeMessages,
      afterMessages: beforeMessages,
      summary: session.compactedSummary ?? '',
    };
  }

  const older = session.messages.slice(0, splitIndex);
  const kept = session.messages.slice(splitIndex);

  const lines: string[] = [];
  if (session.compactedSummary) {
    lines.push('### Previous Summary', session.compactedSummary.slice(0, 4000));
  }
  lines.push('### Compacted Conversation History');

  for (const msg of older) {
    if (msg.role === 'user') {
      const txt = msg.parts
        .filter((p) => p.type === 'text')
        .map((p) => (p.type === 'text' ? p.text : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .slice(0, 320);
      if (txt) lines.push(`- [User]: ${txt}`);
    } else if (msg.role === 'assistant') {
      const txt = msg.parts
        .filter((p) => p.type === 'text')
        .map((p) => (p.type === 'text' ? p.text : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .slice(0, 300);
      const calls = msg.parts
        .filter((p) => p.type === 'tool_call')
        .map((p) => (p.type === 'tool_call' ? p.name : ''));
      if (calls.length > 0) {
        lines.push(`- [Assistant tools]: ${calls.join(', ')}`);
      }
      if (txt) lines.push(`- [Assistant]: ${txt}`);
    } else if (msg.role === 'tool') {
      for (const part of msg.parts) {
        if (part.type === 'tool_result') {
          const status = part.isError ? 'ERROR' : 'OK';
          const snippet = part.content.replace(/\s+/g, ' ').slice(0, 180);
          lines.push(`- [Tool ${part.toolName} ${status}]: ${snippet}`);
        }
      }
    }
  }

  if (session.plan.length > 0) {
    lines.push('### Active Plan Snapshot');
    for (const item of session.plan) {
      lines.push(`- [${item.status}] ${item.title}`);
    }
  }

  const summary = lines.join('\n').slice(0, 10_000);
  session.compactedSummary = summary;
  session.messages = [
    {
      id: `compact_${crypto.randomBytes(4).toString('hex')}`,
      role: 'user',
      parts: [
        {
          type: 'text',
          text: `[Context Compaction Summary — earlier turns condensed to preserve context budget]\n${summary}`,
        },
      ],
      createdAt: new Date().toISOString(),
    },
    ...kept,
  ];

  return {
    compacted: true,
    beforeMessages,
    afterMessages: session.messages.length,
    summary,
  };
}
