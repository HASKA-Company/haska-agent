import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentEngine,
  createProviderConfigFromTemplate,
  type AgentEvent,
} from '../../packages/core/dist/index.js';

async function startMultiProtocolMock() {
  let activeKey = 'sk-valid-initial-key-1234567890';
  let requestCounter = 0;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      requestCounter++;
      const auth = String(req.headers.authorization || req.headers['x-api-key'] || '');
      if (!auth.includes(activeKey)) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: `Invalid API key presented: ${auth}` } }));
        return;
      }

      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};

      if (req.url === '/v1/models') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'claude-sonnet-4-6' }, { id: 'gpt-5.2' }] }));
        return;
      }

      // OpenAI Chat autonomous multi-step tool loop: write -> edit -> run_command -> finish
      if (req.url === '/v1/chat/completions') {
        const msgs = (body.messages as Array<{ role: string; content?: unknown }>) || [];
        const toolResults = msgs.filter((m) => m.role === 'tool');
        const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
        const userText = String(lastUser?.content || '');

        if (userText.includes('SLOW_CANCEL_TEST')) {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Starting slow stream...' }, finish_reason: null }] })}\n\n`);
          const timer = setTimeout(() => {
            if (!res.writableEnded) {
              res.write('data: [DONE]\n\n');
              res.end();
            }
          }, 15_000);
          req.on('close', () => clearTimeout(timer));
          return;
        }

        if (userText.includes('SUBAGENT_TEST') && toolResults.length === 0) {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write(
            `data: ${JSON.stringify({
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 0,
                        id: 'call_sub_1',
                        function: {
                          name: 'spawn_subagent',
                          arguments: JSON.stringify({ role: 'Code Checker', prompt: 'Reply with SUBAGENT_VERIFIED' }),
                        },
                      },
                    ],
                  },
                },
              ],
            })}\n\n`,
          );
          res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 40, completion_tokens: 15 } })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }

        if (userText.includes('SUBAGENT_VERIFIED')) {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'SUBAGENT_VERIFIED' }, finish_reason: 'stop' }], usage: { prompt_tokens: 15, completion_tokens: 5 } })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }

        if (userText.includes('BUILD_FILE_TASK')) {
          if (toolResults.length === 0) {
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            res.write(
              `data: ${JSON.stringify({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'call_plan',
                          function: {
                            name: 'update_plan',
                            arguments: JSON.stringify({
                              steps: [
                                { id: '1', title: 'Create app.txt', status: 'in_progress' },
                                { id: '2', title: 'Verify contents', status: 'pending' },
                              ],
                            }),
                          },
                        },
                        {
                          index: 1,
                          id: 'call_write',
                          function: {
                            name: 'write_file',
                            arguments: JSON.stringify({ path: 'app.txt', content: 'HASKA_V1\n' }),
                          },
                        },
                      ],
                    },
                  },
                ],
              })}\n\n`,
            );
            res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 50, completion_tokens: 30 } })}\n\n`);
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          }

          if (toolResults.length === 2) {
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            res.write(
              `data: ${JSON.stringify({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'call_edit',
                          function: {
                            name: 'edit_file',
                            arguments: JSON.stringify({ path: 'app.txt', old_text: 'HASKA_V1', new_text: 'HASKA_VERIFIED' }),
                          },
                        },
                        {
                          index: 1,
                          id: 'call_cmd',
                          function: {
                            name: 'run_command',
                            arguments: JSON.stringify({ command: 'cat app.txt' }),
                          },
                        },
                      ],
                    },
                  },
                ],
              })}\n\n`,
            );
            res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 70, completion_tokens: 25 } })}\n\n`);
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          }

          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Task complete: app.txt contains HASKA_VERIFIED.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 90, completion_tokens: 12 } })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }

        // Default OpenAI Chat reply
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `OPENAI_CHAT_OK (history=${msgs.length})` }, finish_reason: 'stop' }], usage: { prompt_tokens: 30, completion_tokens: 10 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }

      // Anthropic Messages endpoint
      if (req.url === '/v1/messages') {
        const msgs = (body.messages as unknown[]) || [];
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 55 } } })}\n\n`);
        res.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`);
        res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `ANTHROPIC_OK (msgs=${msgs.length})` } })}\n\n`);
        res.write(`event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 14 } })}\n\n`);
        res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
        res.end();
        return;
      }

      // OpenAI Responses endpoint
      if (req.url === '/v1/responses') {
        const inputItems = (body.input as unknown[]) || [];
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: `RESPONSES_OK (items=${inputItems.length})` })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 60, output_tokens: 16 } } })}\n\n`);
        res.end();
        return;
      }

      res.writeHead(404).end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}`,
    setActiveKey: (k: string) => {
      activeKey = k;
    },
    getRequestCount: () => requestCounter,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('End-to-End Agent Lifecycle Tests', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('executes autonomous multi-step plan -> write -> edit -> shell verification & persists session recovery', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-e2e-'));
    const haskaHome = path.join(tmp, 'home');
    const workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const mock = await startMultiProtocolMock();
    cleanups.push(() => mock.close());

    const engine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await engine.init();
    engine.setProviderConfig(
      createProviderConfigFromTemplate('miraiapi', { baseUrl: `${mock.url}/v1`, protocol: 'openai-chat' }),
      'sk-valid-initial-key-1234567890',
    );

    const session = engine.createSession({
      workspaceRoot: workspace,
      providerId: 'miraiapi',
      modelId: 'gpt-4.1',
      permissionMode: 'auto_approve',
    });

    const events: AgentEvent[] = [];
    const reply = await engine.runTurn({
      sessionId: session.id,
      userMessage: 'BUILD_FILE_TASK',
      onEvent: (ev) => events.push(ev),
    });

    expect(fs.readFileSync(path.join(workspace, 'app.txt'), 'utf8').trim()).toBe('HASKA_VERIFIED');
    expect(events.some((e) => e.type === 'plan_updated')).toBe(true);
    expect(reply.parts.some((p) => p.type === 'text' && p.text.includes('HASKA_VERIFIED'))).toBe(true);

    await engine.shutdown();

    // Crash / restart recovery with a brand-new engine instance!
    const recoveredEngine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await recoveredEngine.init();
    cleanups.push(() => recoveredEngine.shutdown());

    const recovered = recoveredEngine.store.loadSession(session.id);
    expect(recovered).not.toBeNull();
    expect(recovered!.plan).toHaveLength(2);
    expect(recovered!.messages.length).toBeGreaterThanOrEqual(4);
    expect(recovered!.usage.turnCount).toBe(3);
  });

  it('supports seamless mid-session provider & protocol switching (Anthropic -> OpenAI Responses -> OpenAI Chat)', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-switch-'));
    const haskaHome = path.join(tmp, 'home');
    const workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const mock = await startMultiProtocolMock();
    cleanups.push(() => mock.close());

    const engine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await engine.init();
    cleanups.push(() => engine.shutdown());

    const key = 'sk-valid-initial-key-1234567890';
    engine.setProviderConfig(createProviderConfigFromTemplate('anthropic', { baseUrl: mock.url }), key);
    engine.setProviderConfig(
      createProviderConfigFromTemplate('openai', { baseUrl: `${mock.url}/v1`, protocol: 'openai-responses' }),
      key,
    );
    engine.setProviderConfig(
      createProviderConfigFromTemplate('miraiapi', { baseUrl: `${mock.url}/v1`, protocol: 'openai-chat' }),
      key,
    );

    const session = engine.createSession({
      workspaceRoot: workspace,
      providerId: 'anthropic',
      modelId: 'claude-sonnet-4-6',
    });

    const t1 = await engine.runTurn({ sessionId: session.id, userMessage: 'Turn 1 on Anthropic' });
    expect(t1.parts.find((p) => p.type === 'text')).toMatchObject({ text: expect.stringContaining('ANTHROPIC_OK') });

    // Mid-session switch to OpenAI Responses API
    engine.updateSessionSettings(session.id, { providerId: 'openai', modelId: 'gpt-5.2', protocol: 'openai-responses' });
    const t2 = await engine.runTurn({ sessionId: session.id, userMessage: 'Turn 2 on OpenAI Responses' });
    expect(t2.parts.find((p) => p.type === 'text')).toMatchObject({ text: expect.stringContaining('RESPONSES_OK (items=3)') });

    // Mid-session switch to MiraiAPI OpenAI Chat
    engine.updateSessionSettings(session.id, { providerId: 'miraiapi', modelId: 'gpt-4.1', protocol: 'openai-chat' });
    const t3 = await engine.runTurn({ sessionId: session.id, userMessage: 'Turn 3 on MiraiAPI Chat' });
    expect(t3.parts.find((p) => p.type === 'text')).toMatchObject({ text: expect.stringContaining('OPENAI_CHAT_OK') });
  });

  it('handles expired API key replacement cleanly without leaking secrets in errors or audit logs', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-rotate-'));
    const haskaHome = path.join(tmp, 'home');
    const workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const mock = await startMultiProtocolMock();
    cleanups.push(() => mock.close());

    const engine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await engine.init();
    cleanups.push(() => engine.shutdown());

    const expiredKey = 'sk-expired-secret-key-999999999999';
    const freshKey = 'sk-fresh-replacement-key-888888888888';

    engine.setProviderConfig(
      createProviderConfigFromTemplate('mwapi', { baseUrl: mock.url, protocol: 'anthropic-messages' }),
      expiredKey,
    );

    const session = engine.createSession({ workspaceRoot: workspace, providerId: 'mwapi', modelId: 'claude-sonnet-4-6' });

    let caughtMessage = '';
    try {
      await engine.runTurn({ sessionId: session.id, userMessage: 'Test with expired key' });
    } catch (err) {
      caughtMessage = err instanceof Error ? err.message : String(err);
    }
    expect(caughtMessage).toContain('401');
    // Crucial security assertion: expired key must NEVER appear in error message or audit log!
    expect(caughtMessage).not.toContain(expiredKey);
    const auditText = fs.readFileSync(engine.audit.getLogPath(), 'utf8');
    expect(auditText).not.toContain(expiredKey);

    // Replace expired key -> next turn succeeds immediately!
    mock.setActiveKey(freshKey);
    engine.vault.setKey('mwapi', freshKey);
    const ok = await engine.runTurn({ sessionId: session.id, userMessage: 'Retry after key replacement' });
    expect(ok.parts.find((p) => p.type === 'text')).toMatchObject({ text: expect.stringContaining('ANTHROPIC_OK') });
  });

  it('cancels in-flight execution immediately and supports subagent delegation', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-cancel-sub-'));
    const haskaHome = path.join(tmp, 'home');
    const workspace = path.join(tmp, 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const mock = await startMultiProtocolMock();
    cleanups.push(() => mock.close());

    const engine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await engine.init();
    cleanups.push(() => engine.shutdown());

    engine.setProviderConfig(
      createProviderConfigFromTemplate('miraiapi', { baseUrl: `${mock.url}/v1`, protocol: 'openai-chat' }),
      'sk-valid-initial-key-1234567890',
    );

    const session = engine.createSession({
      workspaceRoot: workspace,
      providerId: 'miraiapi',
      modelId: 'gpt-4.1',
      permissionMode: 'auto_approve',
    });

    // 1. Immediate cancellation
    const cancelEvents: AgentEvent[] = [];
    const runPromise = engine.runTurn({
      sessionId: session.id,
      userMessage: 'SLOW_CANCEL_TEST',
      onEvent: (ev) => {
        cancelEvents.push(ev);
        if (ev.type === 'text_delta') {
          engine.cancelSession(session.id);
        }
      },
    });
    await runPromise;
    expect(cancelEvents.some((e) => e.type === 'cancelled')).toBe(true);

    // 2. Subagent execution
    const subEvents: AgentEvent[] = [];
    await engine.runTurn({
      sessionId: session.id,
      userMessage: 'SUBAGENT_TEST',
      onEvent: (ev) => subEvents.push(ev),
    });
    expect(subEvents.some((e) => e.type === 'subagent_event')).toBe(true);
    expect(
      subEvents.some((e) => e.type === 'tool_result' && e.toolName === 'spawn_subagent' && e.output.includes('SUBAGENT_VERIFIED')),
    ).toBe(true);
  });

  it('CLI commands & uninstall maintain 100% isolation from other local environments', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-cli-iso-'));
    const fakeHome = path.join(tmp, 'fake-user-home');
    const isolatedHaskaHome = path.join(tmp, 'isolated-haska');
    const siblingClaude = path.join(fakeHome, '.claude');
    const siblingCodex = path.join(fakeHome, '.codex');
    fs.mkdirSync(siblingClaude, { recursive: true });
    fs.mkdirSync(siblingCodex, { recursive: true });
    fs.writeFileSync(path.join(siblingClaude, 'settings.json'), '{"intact":true}');
    fs.writeFileSync(path.join(siblingCodex, 'config.toml'), 'intact = true\n');
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const cliEntry = path.resolve('packages/cli/dist/index.js');
    const env = { ...process.env, HOME: fakeHome, HASKA_HOME: isolatedHaskaHome, HASKA_VAULT_BACKEND: 'file' };

    const docOut = execFileSync(process.execPath, [cliEntry, 'doctor'], { encoding: 'utf8', env });
    const docJson = JSON.parse(docOut) as { haskaHome: string; version: string };
    expect(docJson.haskaHome).toBe(isolatedHaskaHome);
    expect(docJson.version).toBe('0.1.0');

    execFileSync(
      process.execPath,
      [cliEntry, 'provider', 'set', 'miraiapi', '--api-key', 'sk-cli-iso-test-1234567890', '--activate'],
      { encoding: 'utf8', env },
    );
    expect(fs.existsSync(path.join(isolatedHaskaHome, 'vault.enc.json'))).toBe(true);

    // Uninstall removes only isolatedHaskaHome and leaves sibling tools untouched!
    execFileSync(process.execPath, [cliEntry, 'uninstall', '--confirm'], { encoding: 'utf8', env });
    expect(fs.existsSync(isolatedHaskaHome)).toBe(false);
    expect(fs.readFileSync(path.join(siblingClaude, 'settings.json'), 'utf8')).toBe('{"intact":true}');
    expect(fs.readFileSync(path.join(siblingCodex, 'config.toml'), 'utf8')).toBe('intact = true\n');
  });
});
