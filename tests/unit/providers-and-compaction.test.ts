import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAnthropicPayload,
  buildOpenAiChatPayload,
  buildOpenAiResponsesPayload,
  compactSessionMessages,
  createProviderConfigFromTemplate,
  discoverSkills,
  estimateTurnCost,
  listProviderTemplates,
  loadSkillByName,
  parseSseStream,
  resolveEffectiveReasoningEffort,
  resolveModelCapabilities,
  type SessionState,
} from '../../packages/core/dist/index.js';

describe('Providers, Capabilities, SSE, Compaction & Skills Unit Tests', () => {
  it('registers all required initial provider templates with honest defaults', () => {
    const ids = listProviderTemplates().map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(['miraiapi', 'mwapi', 'anthropic', 'openai', 'ollama', 'custom']));

    const miraiOpenAi = createProviderConfigFromTemplate('miraiapi', { protocol: 'openai-chat' });
    expect(miraiOpenAi.baseUrl).toBe('https://api.miraiapi.com/v1');
    const miraiAnthropic = createProviderConfigFromTemplate('miraiapi', { protocol: 'anthropic-messages' });
    expect(miraiAnthropic.baseUrl).toBe('https://api.miraiapi.com');

    const mwapiAnthropic = createProviderConfigFromTemplate('mwapi', { protocol: 'anthropic-messages' });
    expect(mwapiAnthropic.baseUrl).toBe('https://api.mwapi.dev');
  });

  it('wires real reasoning effort only when supported and omits it honestly when unsupported', () => {
    // 1. Anthropic Claude 4.6 adaptive thinking + output_config.effort
    const anthropicCaps = resolveModelCapabilities('anthropic', 'anthropic-messages', 'claude-sonnet-4-6');
    expect(anthropicCaps.reasoningMode).toBe('anthropic_adaptive');
    expect(anthropicCaps.supportedEfforts).toContain('max');

    const anthropicPayload = buildAnthropicPayload({
      provider: createProviderConfigFromTemplate('anthropic'),
      apiKey: 'sk-test',
      modelId: 'claude-sonnet-4-6',
      systemPrompt: 'sys',
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'hi' }], createdAt: '' }],
      tools: [],
      capabilities: anthropicCaps,
      reasoningEffort: 'max',
      maxOutputTokens: 4096,
    });
    expect(anthropicPayload.thinking).toEqual({ type: 'adaptive' });
    expect(anthropicPayload.output_config).toEqual({ effort: 'max' });

    // 2. OpenAI Responses API maps max -> xhigh cleanly
    const respCaps = resolveModelCapabilities('openai', 'openai-responses', 'gpt-5.2');
    expect(respCaps.reasoningMode).toBe('openai_responses');
    const respPayload = buildOpenAiResponsesPayload({
      provider: createProviderConfigFromTemplate('openai'),
      apiKey: 'sk-test',
      modelId: 'gpt-5.2',
      systemPrompt: 'sys',
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'hi' }], createdAt: '' }],
      tools: [],
      capabilities: respCaps,
      reasoningEffort: 'max',
      maxOutputTokens: 4096,
    });
    expect(respPayload.reasoning).toEqual({ effort: 'xhigh', summary: 'auto' });

    // 3. Non-reasoning model (gpt-4o) omits reasoning parameters completely — no fake toggles!
    const nonReasonCaps = resolveModelCapabilities('openai', 'openai-chat', 'gpt-4o');
    expect(nonReasonCaps.reasoningMode).toBe('none');
    expect(nonReasonCaps.supportedEfforts).toEqual([]);
    const effRes = resolveEffectiveReasoningEffort('high', nonReasonCaps);
    expect(effRes.applied).toBeNull();

    const chatPayload = buildOpenAiChatPayload({
      provider: createProviderConfigFromTemplate('openai', { protocol: 'openai-chat' }),
      apiKey: 'sk-test',
      modelId: 'gpt-4o',
      systemPrompt: 'sys',
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'hi' }], createdAt: '' }],
      tools: [],
      capabilities: nonReasonCaps,
      reasoningEffort: effRes.applied,
      maxOutputTokens: 4096,
    });
    expect(chatPayload.reasoning_effort).toBeUndefined();
    expect(chatPayload.thinking).toBeUndefined();

    // 4. Unknown custom model returns null cost instead of fabricated numbers
    const unknownCaps = resolveModelCapabilities('custom', 'openai-chat', 'my-private-model-v1');
    const cost = estimateTurnCost({ inputTokens: 1000, outputTokens: 500, totalTokens: 1500 }, unknownCaps);
    expect(cost.estimatedUsd).toBeNull();
    expect(cost.isEstimated).toBe(true);
  });

  it('parses chunked SSE streams across arbitrary byte splits and CRLF line endings', async () => {
    const raw =
      'event: message_start\r\ndata: {"type":"message_start"}\r\n\r\n' +
      ': heartbeat\r\n' +
      'event: content_block_delta\ndata: {"delta":"hello"}\n\n' +
      'data: [DONE]\n\n';
    const bytes = new TextEncoder().encode(raw);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Split every 7 bytes to stress boundary reassembly.
        for (let i = 0; i < bytes.length; i += 7) {
          controller.enqueue(bytes.subarray(i, i + 7));
        }
        controller.close();
      },
    });

    const events = [];
    for await (const ev of parseSseStream(stream)) {
      events.push(ev);
    }
    expect(events).toHaveLength(3);
    expect(events[0]?.event).toBe('message_start');
    expect(events[1]?.data).toBe('{"delta":"hello"}');
    expect(events[2]?.data).toBe('[DONE]');
  });

  it('compacts long session histories without splitting tool_call / tool_result pairs', () => {
    const session: SessionState = {
      id: 'sess_test',
      title: 'Test',
      workspaceRoot: '/tmp',
      providerId: 'openai',
      modelId: 'gpt-5.2',
      protocol: 'openai-responses',
      reasoningEffort: 'medium',
      performanceProfile: 'standard',
      permissionMode: 'workspace',
      language: 'en',
      plan: [{ id: '1', title: 'Verify build', status: 'done' }],
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        hasUnknownCostTurns: false,
        turnCount: 0,
      },
      createdAt: '',
      updatedAt: '',
      messages: [
        { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'First task' }], createdAt: '' },
        { id: 'm2', role: 'assistant', parts: [{ type: 'text', text: 'Done first' }], createdAt: '' },
        { id: 'm3', role: 'user', parts: [{ type: 'text', text: 'Second task' }], createdAt: '' },
        { id: 'm4', role: 'assistant', parts: [{ type: 'tool_call', id: 'c1', name: 'read_file', arguments: { path: 'a.ts' } }], createdAt: '' },
        { id: 'm5', role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c1', toolName: 'read_file', content: 'ok' }], createdAt: '' },
        { id: 'm6', role: 'assistant', parts: [{ type: 'text', text: 'Read complete' }], createdAt: '' },
        { id: 'm7', role: 'user', parts: [{ type: 'text', text: 'Third task' }], createdAt: '' },
        { id: 'm8', role: 'assistant', parts: [{ type: 'text', text: 'Working' }], createdAt: '' },
      ],
    };

    const res = compactSessionMessages(session, 4);
    expect(res.compacted).toBe(true);
    expect(session.messages.length).toBeLessThan(8);
    expect(session.compactedSummary).toContain('First task');
    expect(session.compactedSummary).toContain('Verify build');
    // The message immediately after compaction summary must never be an orphaned tool result.
    expect(session.messages[1]?.role).not.toBe('tool');
  });

  it('discovers and loads SKILL.md files progressively from workspace and user directories', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-skill-'));
    try {
      const wsSkillDir = path.join(tmp, 'ws', '.haska', 'skills', 'deploy-check');
      fs.mkdirSync(wsSkillDir, { recursive: true });
      fs.writeFileSync(
        path.join(wsSkillDir, 'SKILL.md'),
        '---\nname: deploy-check\ndescription: Verify release artifacts before shipping\n---\n\n# Procedure\n1. Run tests\n2. Check SHA256SUMS\n',
      );

      const list = discoverSkills(path.join(tmp, 'ws'), path.join(tmp, 'home'));
      expect(list).toHaveLength(1);
      expect(list[0]?.name).toBe('deploy-check');
      expect(list[0]?.description).toContain('Verify release artifacts');

      const doc = loadSkillByName('deploy-check', path.join(tmp, 'ws'), path.join(tmp, 'home'));
      expect(doc?.content).toContain('Check SHA256SUMS');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
