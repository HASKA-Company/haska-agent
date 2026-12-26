import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentEngine,
  PermissionEngine,
  createFilesystemTools,
  createTerminalTools,
  BackgroundTaskManager,
  validatePathAccess,
} from '../../packages/core/dist/index.js';

describe('Adversarial Security Regression Suite', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('never allows sticky session approval to bypass per-action destructive confirmation', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-rt-'));
    dirs.push(tmp);
    const perm = new PermissionEngine();
    const deleteTool = createFilesystemTools().find((t) => t.definition.name === 'delete_file')!.definition;

    let promptCount = 0;
    const handler = async () => {
      promptCount++;
      // Even if caller returns allow_session, destructive tools MUST still ask again next time!
      return 'allow_session' as const;
    };

    const r1 = await perm.authorize(deleteTool, { path: 'a.txt' }, 'auto_approve', tmp, handler);
    const r2 = await perm.authorize(deleteTool, { path: 'b.txt' }, 'auto_approve', tmp, handler);

    expect(r1.authorized).toBe(true);
    expect(r2.authorized).toBe(true);
    expect(promptCount).toBe(2);
  });

  it('blocks privilege escalation in every permission mode including full_access', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-rt-priv-'));
    dirs.push(tmp);
    const perm = new PermissionEngine();
    const bg = new BackgroundTaskManager();
    const shellTool = createTerminalTools(bg).find((t) => t.definition.name === 'run_command')!.definition;

    const payloads = [
      'sudo rm -rf /tmp/test',
      'echo hi && sudo id',
      'su - root -c id',
      'doas cat /etc/shadow',
      'pkexec /bin/sh',
      'runas /user:Administrator cmd',
    ];

    for (const cmd of payloads) {
      for (const mode of ['read_only', 'plan', 'workspace', 'auto_approve', 'full_access'] as const) {
        const res = perm.evaluate(shellTool, { command: cmd }, mode, tmp);
        expect(res.allowed, `Command "${cmd}" must be blocked in mode "${mode}"`).toBe(false);
      }
    }
  });

  it('defeats chained symlink + relative traversal attacks to sensitive files', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-rt-sym-'));
    dirs.push(tmp);
    const ws = path.join(tmp, 'ws');
    const outside = path.join(tmp, 'outside');
    fs.mkdirSync(ws, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'nope');

    // Create symlink directory inside workspace pointing outside
    let dirSymlinkCreated = false;
    try {
      fs.symlinkSync(outside, path.join(ws, 'linked-dir'), 'junction');
      dirSymlinkCreated = true;
    } catch (err) {
      if (process.platform !== 'win32' || (err as NodeJS.ErrnoException).code !== 'EPERM') {
        throw err;
      }
    }

    if (dirSymlinkCreated) {
      // Attempt to create a brand-new file through the symlinked directory
      const check = validatePathAccess('linked-dir/new-file.txt', ws, 'auto_approve', 'write');
      expect(check.allowed).toBe(false);
    }

    // Null-byte injection
    expect(validatePathAccess('ok.txt\0.jpg', ws, 'full_access', 'read').allowed).toBe(false);
  });

  it('redacts secrets accidentally printed by shell tools before returning or logging', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-rt-leak-'));
    dirs.push(tmp);
    const haskaHome = path.join(tmp, 'home');
    const ws = path.join(tmp, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    const engine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await engine.init();
    const secret = 'sk-ant-api03-SUPERSECRETLEAKTEST1234567890';
    engine.vault.setKey('anthropic', secret);

    const tool = engine.tools.get('run_command')!;
    const out = await tool.execute(
      { command: `echo "leaked=${secret}"` },
      { workspaceRoot: ws, haskaHome, sessionId: 's_sec', permissionMode: 'auto_approve', signal: new AbortController().signal },
    );

    expect(out).not.toContain(secret);
    expect(out).toContain('[REDACTED_SECRET]');
    await engine.shutdown();
  });
});
