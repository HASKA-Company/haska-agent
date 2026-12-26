import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentEngine,
  CredentialVault,
  classifyCommand,
  classifyProviderError,
  hasWindowsReservedSegment,
  runCommandExec,
  toFsSafePath,
  validatePathAccess,
} from '../../packages/core/dist/index.js';

describe('Windows Engineering, Provider Error Classification, CLI Vault & Emergency Stop', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('handles spaces, Arabic Unicode paths, long paths, and blocks Windows reserved device names', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-win-paths-'));
    dirs.push(tmp);
    const ws = path.join(tmp, 'مشروع هاسكا Workspace');
    fs.mkdirSync(ws, { recursive: true });

    const unicodeRel = path.join('مجلد فرعي', 'ملف اختبار with spaces.txt');
    const okCheck = validatePathAccess(unicodeRel, ws, 'workspace', 'write');
    expect(okCheck.allowed).toBe(true);
    expect(okCheck.isWithinWorkspace).toBe(true);

    // Reserved Windows device filenames must always be blocked on every platform
    expect(hasWindowsReservedSegment('CON')).toBe(true);
    expect(hasWindowsReservedSegment('nested/NUL.txt')).toBe(true);
    expect(hasWindowsReservedSegment('COM1')).toBe(true);
    expect(hasWindowsReservedSegment('LPT9.log')).toBe(true);
    expect(hasWindowsReservedSegment('console.ts')).toBe(false);
    expect(validatePathAccess('subdir/NUL.txt', ws, 'full_access', 'write').allowed).toBe(false);

    // Long path helper preserves normal paths cleanly
    const deep = path.join(ws, 'a'.repeat(60), 'b'.repeat(60), 'c'.repeat(60), 'd'.repeat(60), 'file.txt');
    const safe = toFsSafePath(deep);
    if (process.platform === 'win32') {
      expect(safe.startsWith('\\\\?\\')).toBe(true);
    } else {
      expect(safe).toBe(deep);
    }
  });

  it('blocks Windows Defender, Firewall, UAC tampering and classifies PowerShell commands accurately', () => {
    const blockedPayloads = [
      'Set-MpPreference -DisableRealtimeMonitoring $true',
      'Add-MpPreference -ExclusionPath C:\\',
      'netsh advfirewall set allprofiles state off',
      'reg add HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System /v EnableLUA /d 0',
      'net localgroup administrators guest /add',
      'Start-Process powershell -Verb RunAs',
      'runas /user:Administrator cmd',
    ];
    for (const cmd of blockedPayloads) {
      const cls = classifyCommand(cmd);
      expect(cls.risk, `Expected blocked risk for: ${cmd}`).toBe('privilege_escalation');
      expect(cls.blockedByDefault).toBe(true);
    }

    expect(classifyCommand('Remove-Item -Recurse -Force ./temp').risk).toBe('destructive');
    expect(classifyCommand('rmdir /s /q C:\\temp').risk).toBe('destructive');
    expect(classifyCommand('diskpart').risk).toBe('destructive');
    expect(classifyCommand('Invoke-WebRequest https://example.com').risk).toBe('network');
    expect(classifyCommand('Get-ChildItem .').risk).toBe('read');
    expect(classifyCommand('Get-Location').risk).toBe('read');
  });

  it('runs native Windows DPAPI vault, UTF-8 PowerShell, and NTFS junction protection on win32', async () => {
    if (process.platform !== 'win32') return;

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-dpapi-win-'));
    dirs.push(tmp);
    const homeWithSpaces = path.join(tmp, 'HASKA User Data هاسكا');
    const ws = path.join(tmp, 'Workspace هاسكا');
    const outside = path.join(tmp, 'Outside Target');
    fs.mkdirSync(homeWithSpaces, { recursive: true });
    fs.mkdirSync(ws, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside', 'utf8');

    // 1. Real Windows DPAPI round-trip via stdin (no secret in argv!)
    const prevEnv = process.env.HASKA_VAULT_BACKEND;
    delete process.env.HASKA_VAULT_BACKEND;
    try {
      const vault = new CredentialVault(homeWithSpaces, 'auto');
      expect(vault.getBackendKind()).toBe('windows-dpapi');

      const secret = 'sk-win-dpapi-test-key-1234567890-ABC';
      vault.setKey('miraiapi', secret);
      const dpapiFile = path.join(homeWithSpaces, 'cred_miraiapi.dpapi');
      expect(fs.existsSync(dpapiFile)).toBe(true);
      expect(fs.readFileSync(dpapiFile).toString('utf8')).not.toContain(secret);
      expect(vault.getKey('miraiapi')).toBe(secret);

      const rotated = 'sk-win-dpapi-rotated-key-0987654321';
      vault.setKey('miraiapi', rotated);
      expect(vault.getKey('miraiapi')).toBe(rotated);

      expect(vault.deleteKey('miraiapi')).toBe(true);
      expect(vault.getKey('miraiapi')).toBeNull();
    } finally {
      if (prevEnv !== undefined) process.env.HASKA_VAULT_BACKEND = prevEnv;
    }

    // 2. Real PowerShell UTF-8 Arabic & Unicode execution
    const psOut = await runCommandExec(
      'Write-Output "HASKA_PS_UTF8: مرحبا هاسكا"',
      ws,
      15_000,
      new AbortController().signal,
    );
    expect(psOut.exitCode).toBe(0);
    expect(psOut.stdout).toContain('HASKA_PS_UTF8: مرحبا هاسكا');

    // 3. Real NTFS junction escape prevention
    const junctionPath = path.join(ws, 'escape-junction');
    fs.symlinkSync(outside, junctionPath, 'junction');
    expect(validatePathAccess('escape-junction\\secret.txt', ws, 'auto_approve', 'read').allowed).toBe(false);
  });

  it('classifies provider error categories accurately without leaking secrets', () => {
    const key = 'sk-secret-provider-error-test-999999';

    const expired = classifyProviderError(
      Object.assign(new Error(`HTTP 401: API key ${key} has expired`), { status: 401 }),
      'MiraiAPI',
      [key],
    );
    expect(expired.code).toBe('expired_api_key');
    expect(expired.requiresKeyReplacement).toBe(true);
    expect(expired.message).not.toContain(key);

    const balance = classifyProviderError(
      Object.assign(new Error('HTTP 402: insufficient_quota credit balance is too low'), { status: 402 }),
      'MWAPI',
    );
    expect(balance.code).toBe('insufficient_balance');
    expect(balance.requiresKeyReplacement).toBe(true);

    const invalid = classifyProviderError(
      Object.assign(new Error('HTTP 401: incorrect api key provided'), { status: 401 }),
      'OpenAI',
    );
    expect(invalid.code).toBe('invalid_api_key');
    expect(invalid.requiresKeyReplacement).toBe(true);

    const model = classifyProviderError(
      Object.assign(new Error('HTTP 404: model_not_found'), { status: 404 }),
      'Anthropic',
    );
    expect(model.code).toBe('model_not_found');
    expect(model.requiresKeyReplacement).toBe(false);

    const ctxErr = classifyProviderError(
      Object.assign(new Error('HTTP 400: maximum context length exceeded'), { status: 400 }),
      'OpenAI',
    );
    expect(ctxErr.code).toBe('context_length_exceeded');
  });

  it('accepts API keys securely via CLI --api-key-stdin without passing keys in process argv', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-cli-stdin-'));
    dirs.push(tmp);
    const haskaHome = path.join(tmp, 'home');
    const cliEntry = path.resolve('packages/cli/dist/index.js');

    const secret = 'sk-stdin-only-secret-1234567890abcdef';
    const out = execFileSync(process.execPath, [cliEntry, 'provider', 'set', 'miraiapi', '--api-key-stdin', '--activate'], {
      input: `${secret}\n`,
      encoding: 'utf8',
      env: { ...process.env, HASKA_HOME: haskaHome, HASKA_VAULT_BACKEND: 'file' },
    });
    expect(out).toContain('Saved provider "miraiapi"');

    const vault = new CredentialVault(haskaHome, 'file');
    expect(vault.getKey('miraiapi')).toBe(secret);
  });

  it('executes emergencyStop() cleanly, kills background tasks, reverts Full Access, and records verify_task', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-estop-'));
    dirs.push(tmp);
    const haskaHome = path.join(tmp, 'home');
    const ws = path.join(tmp, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    const engine = new AgentEngine({ haskaHome, vaultBackend: 'file' });
    await engine.init();

    const session = engine.createSession({ workspaceRoot: ws, permissionMode: 'full_access' });
    const sleepCmd = process.platform === 'win32' ? 'Start-Sleep -Seconds 20' : 'sleep 20';
    const bg = engine.backgroundTasks.start(sleepCmd, ws);
    expect(engine.backgroundTasks.getStatus(bg.id)?.status).toBe('running');

    const verifyTool = engine.tools.get('verify_task')!;
    const vOut = await verifyTool.execute(
      {
        checks: [{ name: 'Unit tests', passed: true, evidence: 'All passed' }],
        summary: 'Ready',
      },
      { workspaceRoot: ws, haskaHome, sessionId: session.id, permissionMode: 'workspace', signal: new AbortController().signal },
    );
    expect(vOut).toContain('1/1 checks passed');

    const res = await engine.emergencyStop({ sessionId: session.id, revertToSafeMode: true });
    expect(res.stoppedBackgroundTasks).toBeGreaterThanOrEqual(1);
    expect(res.revertedToWorkspace).toBe(true);
    expect(engine.store.loadSession(session.id)?.permissionMode).toBe('workspace');
    expect(engine.backgroundTasks.getStatus(bg.id)?.status).toBe('stopped');

    const audits = engine.audit.readRecent(20);
    expect(audits.some((a) => a.action === 'emergency_stop_triggered')).toBe(true);
    await engine.shutdown();
  });
});
