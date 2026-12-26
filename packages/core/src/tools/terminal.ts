import crypto from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { validatePathAccess } from '../security/path-guard.js';
import { redactText } from '../security/redaction.js';
import type { RegisteredTool, ToolExecutionContext } from './filesystem.js';

const MAX_OUTPUT_CHARS = 64_000;

interface BackgroundTaskRecord {
  id: string;
  command: string;
  cwd: string;
  startedAt: string;
  status: 'running' | 'completed' | 'failed' | 'stopped';
  exitCode: number | null;
  output: string;
  child: ChildProcess;
}

function resolveShellInvocation(command: string): { shell: string; args: string[]; detached: boolean } {
  if (process.platform === 'win32') {
    const utf8Preamble =
      '[Console]::InputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
      '$OutputEncoding = [System.Text.Encoding]::UTF8; ';
    return {
      shell: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', `${utf8Preamble}${command}`],
      detached: false,
    };
  }
  return {
    shell: '/bin/bash',
    args: ['-lc', command],
    detached: true,
  };
}

/**
 * Cleanly terminates a spawned command AND all of its child processes on both Windows and POSIX.
 */
export function terminateProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (!pid) {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore.
    }
    return;
  }

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        timeout: 4000,
      });
      return;
    } catch {
      try {
        child.kill();
      } catch {
        // Ignore.
      }
      return;
    }
  }

  // POSIX: kill entire process group when detached, fallback to single PID.
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore.
    }
  }
  setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        if (!child.killed) child.kill('SIGKILL');
      } catch {
        // Ignore.
      }
    }
  }, 1500).unref();
}

export class BackgroundTaskManager {
  private readonly tasks = new Map<string, BackgroundTaskRecord>();

  public start(command: string, cwd: string): { id: string; pid?: number } {
    const id = `bg_${crypto.randomBytes(4).toString('hex')}`;
    const inv = resolveShellInvocation(command);

    const child = spawn(inv.shell, inv.args, {
      cwd,
      detached: inv.detached,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: sanitizeChildEnv(),
    });

    const record: BackgroundTaskRecord = {
      id,
      command,
      cwd,
      startedAt: new Date().toISOString(),
      status: 'running',
      exitCode: null,
      output: '',
      child,
    };

    const append = (chunk: Buffer) => {
      const str = redactText(chunk.toString('utf8'));
      record.output = (record.output + str).slice(-MAX_OUTPUT_CHARS);
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.on('close', (code) => {
      record.exitCode = code;
      if (record.status === 'running') {
        record.status = code === 0 ? 'completed' : 'failed';
      }
    });
    child.on('error', (err) => {
      record.status = 'failed';
      record.output += `\n[process error: ${err.message}]`;
    });

    this.tasks.set(id, record);
    return { id, pid: child.pid };
  }

  public getStatus(id: string): Omit<BackgroundTaskRecord, 'child'> | null {
    const rec = this.tasks.get(id);
    if (!rec) return null;
    const { child: _child, ...rest } = rec;
    return rest;
  }

  public list(): Array<Omit<BackgroundTaskRecord, 'child' | 'output'>> {
    return [...this.tasks.values()].map(({ child: _c, output: _o, ...rest }) => rest);
  }

  public stop(id: string): boolean {
    const rec = this.tasks.get(id);
    if (!rec) return false;
    rec.status = 'stopped';
    terminateProcessTree(rec.child);
    return true;
  }

  public stopAll(): void {
    for (const id of this.tasks.keys()) {
      this.stop(id);
    }
  }
}

function sanitizeChildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  // Never pass internal HASKA daemon tokens into user shell commands.
  delete env.HASKA_SERVER_TOKEN;
  delete env.HASKA_DESKTOP_TOKEN;
  return env;
}

function resolveCwd(rawCwd: unknown, ctx: ToolExecutionContext): string {
  if (typeof rawCwd !== 'string' || !rawCwd.trim()) {
    return ctx.workspaceRoot;
  }
  const check = validatePathAccess(rawCwd, ctx.workspaceRoot, ctx.permissionMode, 'read');
  if (!check.allowed) {
    throw new Error(check.reason ?? 'Invalid working directory.');
  }
  return check.resolvedPath;
}

export async function runCommandExec(
  command: string,
  cwd: string,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean; cancelled: boolean }> {
  return await new Promise((resolve, reject) => {
    if (signal.aborted) {
      resolve({ exitCode: null, stdout: '', stderr: 'Cancelled before execution.', timedOut: false, cancelled: true });
      return;
    }

    const inv = resolveShellInvocation(command);
    const child = spawn(inv.shell, inv.args, {
      cwd,
      detached: inv.detached,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: sanitizeChildEnv(),
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let cancelled = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      terminateProcessTree(child);
    }, timeoutMs);

    const onAbort = () => {
      cancelled = true;
      terminateProcessTree(child);
    };
    signal.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_CHARS) {
        stdout += chunk.toString('utf8').slice(0, MAX_OUTPUT_CHARS - stdout.length);
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_CHARS) {
        stderr += chunk.toString('utf8').slice(0, MAX_OUTPUT_CHARS - stderr.length);
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve({
        exitCode: code,
        stdout: redactText(stdout),
        stderr: redactText(stderr),
        timedOut,
        cancelled,
      });
    });
  });
}

export function createTerminalTools(bgManager: BackgroundTaskManager): RegisteredTool[] {
  return [
    {
      definition: {
        name: 'run_command',
        description:
          'Execute a shell command (PowerShell UTF-8 on Windows, bash on Linux/macOS) strictly within user OS privileges. Supports timeout and full process-tree cancellation.',
        riskCategory: 'shell',
        inputSchema: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'Shell command to execute.' },
            cwd: { type: 'string', description: 'Optional working directory.' },
            timeout_ms: { type: 'integer', description: 'Timeout in milliseconds (default 60000, max 300000).' },
          },
          required: ['command'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const command = String(args.command ?? '').trim();
        if (!command) throw new Error('command is required.');
        const cwd = resolveCwd(args.cwd, ctx);
        const timeoutMs = Math.min(Math.max(1000, Number(args.timeout_ms ?? 60_000)), 300_000);
        const result = await runCommandExec(command, cwd, timeoutMs, ctx.signal);
        const parts = [
          `exit_code: ${result.exitCode ?? 'null'}`,
          result.timedOut ? 'status: TIMED_OUT' : result.cancelled ? 'status: CANCELLED' : 'status: COMPLETED',
        ];
        if (result.stdout.trim()) parts.push(`--- stdout ---\n${result.stdout.trimEnd()}`);
        if (result.stderr.trim()) parts.push(`--- stderr ---\n${result.stderr.trimEnd()}`);
        return parts.join('\n');
      },
    },

    {
      definition: {
        name: 'start_background_task',
        description: 'Start a long-running shell command in the background (e.g., dev server or build watcher).',
        riskCategory: 'shell',
        inputSchema: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'Command to launch in background.' },
            cwd: { type: 'string', description: 'Optional working directory.' },
          },
          required: ['command'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const command = String(args.command ?? '').trim();
        if (!command) throw new Error('command is required.');
        const cwd = resolveCwd(args.cwd, ctx);
        const started = bgManager.start(command, cwd);
        return JSON.stringify(started, null, 2);
      },
    },

    {
      definition: {
        name: 'check_background_task',
        description: 'Inspect status and recent output of a running or completed background task (or list all if task_id omitted).',
        riskCategory: 'read',
        inputSchema: {
          type: 'object',
          properties: {
            task_id: { type: 'string', description: 'Background task ID (optional).' },
          },
          additionalProperties: false,
        },
      },
      async execute(args) {
        if (typeof args.task_id === 'string' && args.task_id.trim()) {
          const status = bgManager.getStatus(args.task_id.trim());
          if (!status) throw new Error(`Background task not found: ${args.task_id}`);
          return JSON.stringify(status, null, 2);
        }
        return JSON.stringify(bgManager.list(), null, 2);
      },
    },

    {
      definition: {
        name: 'stop_background_task',
        description: 'Terminate a running background task and its entire process tree.',
        riskCategory: 'write',
        inputSchema: {
          type: 'object',
          properties: {
            task_id: { type: 'string', description: 'Background task ID to terminate.' },
          },
          required: ['task_id'],
          additionalProperties: false,
        },
      },
      async execute(args) {
        const ok = bgManager.stop(String(args.task_id ?? '').trim());
        return ok ? `Stopped background task ${args.task_id}` : `Task not found: ${args.task_id}`;
      },
    },
  ];
}
