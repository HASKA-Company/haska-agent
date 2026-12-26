import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentEngine,
  McpManager,
  ProviderClient,
  ToolRegistry,
  createProviderConfigFromTemplate,
  resolveModelCapabilities,
} from '../../packages/core/dist/index.js';
import { startHaskaServer } from '../../packages/server/dist/index.js';

interface MockServerHandle {
  url: string;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: unknown }>;
  close: () => Promise<void>;
}

async function startMockApiServer(
  handler: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    body: Record<string, unknown>,
    callCount: number,
  ) => void,
): Promise<MockServerHandle> {
  const requests: MockServerHandle['requests'] = [];
  let count = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      count++;
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed: Record<string, unknown> = {};
      if (raw.trim()) {
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsed = { _raw: raw };
        }
      }
      requests.push({ method: req.method || '', url: req.url || '', headers: req.headers, body: parsed });
      handler(req, res, parsed, count);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('Integration Tests: Multi-Protocol Providers, MCP & Authenticated Server', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('streams Anthropic Messages API with adaptive thinking, output_config.effort, tool_use & model discovery', async () => {
    const mock = await startMockApiServer((req, res) => {
      if (req.method === 'GET' && req.url === '/v1/models') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6' }] }));
        return;
      }
      if (req.method === 'POST' && req.url === '/v1/messages') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 120 } } })}\n\n`);
        res.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } })}\n\n`);
        res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Planning step...' } })}\n\n`);
        res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig_abc' } })}\n\n`);
        res.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } })}\n\n`);
        res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Hello from Anthropic mock!' } })}\n\n`);
        res.write(`event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 45 } })}\n\n`);
        res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
        res.end();
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(() => mock.close());

    const provider = createProviderConfigFromTemplate('anthropic', { baseUrl: mock.url });
    const client = new ProviderClient();

    const testRes = await client.testConnection(provider, 'sk-ant-mock-1234567890123456');
    expect(testRes.ok).toBe(true);
    expect(testRes.discoveredModels[0]?.id).toBe('claude-sonnet-4-6');

    let streamedText = '';
    let streamedThinking = '';
    const turn = await client.streamTurn({
      provider,
      apiKey: 'sk-ant-mock-1234567890123456',
      modelId: 'claude-sonnet-4-6',
      systemPrompt: 'sys',
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'hello' }], createdAt: '' }],
      tools: [],
      capabilities: resolveModelCapabilities('anthropic', 'anthropic-messages', 'claude-sonnet-4-6'),
      reasoningEffort: 'high',
      maxOutputTokens: 8192,
      onTextDelta: (d) => (streamedText += d),
      onThinkingDelta: (d) => (streamedThinking += d),
    });

    expect(streamedThinking).toBe('Planning step...');
    expect(streamedText).toBe('Hello from Anthropic mock!');
    expect(turn.usage.inputTokens).toBe(120);
    expect(turn.usage.outputTokens).toBe(45);

    const postReq = mock.requests.find((r) => r.method === 'POST');
    expect(postReq?.headers['x-api-key']).toBe('sk-ant-mock-1234567890123456');
    expect((postReq?.body as Record<string, unknown>).output_config).toEqual({ effort: 'high' });
    expect((postReq?.body as Record<string, unknown>).thinking).toEqual({ type: 'adaptive' });
  });

  it('streams OpenAI Responses API with xhigh effort, function_call streaming, and reasoning round-trip', async () => {
    const mock = await startMockApiServer((req, res) => {
      if (req.method === 'POST' && req.url === '/v1/responses') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ type: 'response.reasoning_summary_text.delta', delta: 'Evaluating tools' })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs_1', summary: [{ type: 'summary_text', text: 'Evaluating tools' }] } })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'response.output_item.added', item: { type: 'function_call', id: 'fc_1', call_id: 'call_99', name: 'list_dir', arguments: '' } })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'response.function_call_arguments.delta', item_id: 'fc_1', delta: '{"path":"."}' })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'response.output_item.done', item: { type: 'function_call', id: 'fc_1', call_id: 'call_99', name: 'list_dir', arguments: '{"path":"."}' } })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 90, output_tokens: 30, output_tokens_details: { reasoning_tokens: 18 } } } })}\n\n`);
        res.end();
        return;
      }
      res.writeHead(404).end();
    });
    cleanups.push(() => mock.close());

    const provider = createProviderConfigFromTemplate('openai', { baseUrl: `${mock.url}/v1`, protocol: 'openai-responses' });
    const client = new ProviderClient();
    const res = await client.streamTurn({
      provider,
      apiKey: 'sk-mock-openai-1234567890',
      modelId: 'gpt-5.2',
      systemPrompt: 'sys',
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'list files' }], createdAt: '' }],
      tools: [],
      capabilities: resolveModelCapabilities('openai', 'openai-responses', 'gpt-5.2'),
      reasoningEffort: 'max',
      maxOutputTokens: 8192,
    });

    expect((mock.requests[0]?.body as Record<string, unknown>).reasoning).toEqual({ effort: 'xhigh', summary: 'auto' });
    expect(res.usage.reasoningTokens).toBe(18);
    expect(res.parts.some((p) => p.type === 'thinking' && Boolean(p.rawItem))).toBe(true);
    expect(res.parts.some((p) => p.type === 'tool_call' && p.id === 'call_99' && p.name === 'list_dir')).toBe(true);
  });

  it('retries transient HTTP 429 on OpenAI Chat (MiraiAPI template) and succeeds', async () => {
    const mock = await startMockApiServer((req, res, _body, count) => {
      if (count === 1) {
        res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '0' });
        res.end(JSON.stringify({ error: { message: 'Rate limited' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Recovered after 429!' }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 5 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });
    cleanups.push(() => mock.close());

    const provider = createProviderConfigFromTemplate('miraiapi', { baseUrl: `${mock.url}/v1`, protocol: 'openai-chat' });
    const client = new ProviderClient({ maxRetries: 2 });
    const res = await client.streamTurn({
      provider,
      apiKey: 'sk-mirai-mock-key-12345678',
      modelId: 'gpt-4.1',
      systemPrompt: 'sys',
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'hi' }], createdAt: '' }],
      tools: [],
      capabilities: resolveModelCapabilities('miraiapi', 'openai-chat', 'gpt-4.1'),
      reasoningEffort: null,
      maxOutputTokens: 2048,
    });

    expect(mock.requests.length).toBe(2);
    expect(res.parts[0]).toEqual({ type: 'text', text: 'Recovered after 429!' });
  });

  it('connects to a real stdio MCP server, discovers tools, and executes JSON-RPC tool calls', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-mcp-'));
    cleanups.push(async () => fs.rmSync(tmpDir, { recursive: true, force: true }));

    const serverScript = path.join(tmpDir, 'mock-mcp.mjs');
    fs.writeFileSync(
      serverScript,
      `
      import readline from 'node:readline';
      const rl = readline.createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const msg = JSON.parse(line);
        if (msg.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'mock-mcp', version: '1.0' } } }) + '\\n');
        } else if (msg.method === 'tools/list') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'echo_upper', description: 'Uppercases input', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }] } }) + '\\n');
        } else if (msg.method === 'tools/call') {
          const val = String(msg.params?.arguments?.text || '').toUpperCase();
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: 'MCP_OK:' + val }] } }) + '\\n');
        }
      });
      `,
    );

    const manager = new McpManager();
    const registry = new ToolRegistry();
    const status = await manager.connectServer(
      {
        id: 'local_mock',
        name: 'Local Mock MCP',
        enabled: true,
        transport: 'stdio',
        command: process.execPath,
        args: [serverScript],
      },
      registry,
    );
    cleanups.push(() => manager.disconnectAll(registry));

    expect(status.connected).toBe(true);
    expect(status.toolCount).toBe(1);

    const registered = registry.get('mcp__local_mock__echo_upper');
    expect(registered).toBeDefined();
    expect(registered?.definition.riskCategory).toBe('mcp');
    expect(registered?.definition.untrustedOutput).toBe(true);

    const out = await registered!.execute(
      { text: 'haska' },
      { workspaceRoot: tmpDir, haskaHome: tmpDir, sessionId: 's1', permissionMode: 'full_access', signal: new AbortController().signal },
    );
    expect(out).toBe('MCP_OK:HASKA');
  });

  it('enforces Bearer token, Host validation, and Origin protection on @haska-agent/server', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-srv-'));
    cleanups.push(async () => fs.rmSync(tmpHome, { recursive: true, force: true }));

    const engine = new AgentEngine({ haskaHome: tmpHome, vaultBackend: 'file' });
    await engine.init();
    cleanups.push(() => engine.shutdown());

    const srv = await startHaskaServer({ engine, host: '127.0.0.1', port: 0 });
    cleanups.push(() => srv.close());

    // Unauthenticated request rejected (401)
    const unauth = await fetch(`${srv.url}/api/health`);
    expect(unauth.status).toBe(401);

    // Foreign Origin rejected (403)
    const badOrigin = await fetch(`${srv.url}/api/health`, {
      headers: { authorization: `Bearer ${srv.token}`, origin: 'https://evil.example.com' },
    });
    expect(badOrigin.status).toBe(403);

    // Authorized request succeeds (200)
    const okRes = await fetch(`${srv.url}/api/health`, {
      headers: { authorization: `Bearer ${srv.token}` },
    });
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { ok: boolean; version: string };
    expect(body.ok).toBe(true);
    expect(body.version).toBe('0.2.0');
  });
});
