import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import type { NetworkPolicyConfig } from '../types/index.js';
import { DEFAULT_NETWORK_POLICY, validateOutboundUrl } from '../security/network-policy.js';
import { validatePathAccess } from '../security/path-guard.js';
import type { RegisteredTool } from './filesystem.js';

interface CdpPending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
}

export function detectChromiumBinary(): string | null {
  const envBin = process.env.HASKA_BROWSER_BIN;
  if (envBin && fs.existsSync(envBin)) return envBin;

  const candidates =
    process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : process.platform === 'win32'
        ? [
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
            path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
            path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
            path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
            path.join(process.env.LOCALAPPDATA || '', 'Chromium', 'Application', 'chrome.exe'),
            path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
          ].filter(Boolean)
        : ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'microsoft-edge'];

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate)) {
      if (fs.existsSync(candidate)) return candidate;
    } else {
      try {
        const found = execFileSync('which', [candidate], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (found) return found;
      } catch {
        // Try next candidate.
      }
    }
  }
  return null;
}

export class CdpBrowserSession {
  private proc: ChildProcess | null = null;
  private ws: WebSocket | null = null;
  private userDataDir: string | null = null;
  private msgId = 0;
  private readonly pending = new Map<number, CdpPending>();
  private readonly networkPolicy: NetworkPolicyConfig;

  constructor(networkPolicy: NetworkPolicyConfig = DEFAULT_NETWORK_POLICY) {
    this.networkPolicy = networkPolicy;
  }

  public isRunning(): boolean {
    return this.proc !== null && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public async ensureStarted(): Promise<void> {
    if (this.isRunning()) return;
    await this.close();

    const binary = detectChromiumBinary();
    if (!binary) {
      throw new Error(
        'No Chromium, Chrome, or Edge binary was detected. Install Chromium/Chrome or set HASKA_BROWSER_BIN.',
      );
    }

    this.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-browser-'));
    const args = [
      '--headless=new',
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      `--user-data-dir=${this.userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-extensions',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--window-size=1280,800',
    ];
    if (process.platform === 'linux' && process.env.HASKA_BROWSER_NO_SANDBOX === '1') {
      args.push('--no-sandbox');
    }
    args.push('about:blank');

    this.proc = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const activePortFile = path.join(this.userDataDir, 'DevToolsActivePort');

    const devToolsWsUrl = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        clearInterval(portPoller);
        fn();
      };

      const timeout = setTimeout(
        () => done(() => reject(new Error(`Timed out waiting for Chromium DevTools endpoint. stderr: ${stderrAcc.slice(-300)}`))),
        25_000,
      );
      let stderrAcc = '';

      const portPoller = setInterval(() => {
        if (!fs.existsSync(activePortFile)) return;
        try {
          const lines = fs.readFileSync(activePortFile, 'utf8').trim().split(/\r?\n/);
          const p = lines[0]?.trim();
          const wsPath = lines[1]?.trim();
          if (p && /^\d+$/.test(p) && wsPath) {
            done(() => resolve(`ws://127.0.0.1:${p}${wsPath}`));
          }
        } catch {
          // Wait for file write to complete.
        }
      }, 150);

      this.proc?.stderr?.on('data', (chunk: Buffer) => {
        stderrAcc += chunk.toString('utf8');
        const match = stderrAcc.match(/DevTools listening on (ws:\/\/(?:127\.0\.0\.1|\[::1\]):\d+\/devtools\/browser\/[^\s]+)/);
        if (match?.[1]) {
          done(() => resolve(match[1]!));
        }
      });
      this.proc?.on('exit', (code) => {
        done(() => reject(new Error(`Chromium exited early with code ${code}: ${stderrAcc.slice(-400)}`)));
      });
      this.proc?.on('error', (err) => {
        done(() => reject(err));
      });
    });

    // Discover the first page target WS endpoint.
    const portMatch = devToolsWsUrl.match(/127\.0\.0\.1:(\d+)/);
    const port = portMatch?.[1];
    if (!port) throw new Error('Unable to parse Chromium debugging port.');

    const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = (await targetsRes.json()) as Array<{ type?: string; webSocketDebuggerUrl?: string }>;
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    const pageWsUrl = pageTarget?.webSocketDebuggerUrl;
    if (!pageWsUrl) {
      throw new Error('Chromium launched but no inspectable page target was found.');
    }

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(pageWsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error('Failed to open CDP WebSocket.')), { once: true });
      ws.addEventListener('message', (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            id?: number;
            result?: Record<string, unknown>;
            error?: { message?: string };
          };
          if (parsed.id !== undefined) {
            const entry = this.pending.get(parsed.id);
            if (entry) {
              this.pending.delete(parsed.id);
              if (parsed.error) entry.reject(new Error(parsed.error.message ?? 'CDP error'));
              else entry.resolve(parsed.result ?? {});
            }
          }
        } catch {
          // Ignore malformed events.
        }
      });
      ws.addEventListener('close', () => {
        for (const p of this.pending.values()) {
          p.reject(new Error('CDP WebSocket closed.'));
        }
        this.pending.clear();
      });
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }

  public async send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Browser CDP session is not open.');
    }
    const id = ++this.msgId;
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, 20_000);

      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws!.send(JSON.stringify({ id, method, params }));
    });
  }

  public async navigate(url: string): Promise<{ url: string; title: string }> {
    const check = validateOutboundUrl(url, this.networkPolicy);
    if (!check.allowed) {
      throw new Error(`Browser navigation blocked by network policy: ${check.reason}`);
    }
    await this.ensureStarted();
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, 1000));
    const evalRes = await this.send('Runtime.evaluate', {
      expression: 'JSON.stringify({ url: location.href, title: document.title })',
      returnByValue: true,
    });
    const val = (evalRes.result as { value?: string } | undefined)?.value;
    if (val) return JSON.parse(val) as { url: string; title: string };
    return { url, title: '' };
  }

  public async snapshot(): Promise<string> {
    await this.ensureStarted();
    const expression = `(() => {
      const interactive = [...document.querySelectorAll('a,button,input,textarea,select,[role="button"]')]
        .slice(0, 60)
        .map((el, idx) => {
          el.setAttribute('data-haska-ref', String(idx + 1));
          const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || '').trim().slice(0, 80);
          return '[' + (idx + 1) + '] <' + el.tagName.toLowerCase() + '> ' + text;
        });
      const bodyText = (document.body ? document.body.innerText : '').trim().slice(0, 8000);
      return JSON.stringify({
        url: location.href,
        title: document.title,
        interactive,
        text: bodyText
      }, null, 2);
    })()`;

    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    return String((res.result as { value?: string } | undefined)?.value ?? '{}');
  }

  public async act(action: 'click' | 'type' | 'press', ref: number | undefined, text?: string): Promise<string> {
    await this.ensureStarted();
    if (action === 'click') {
      const expr = `(() => {
        const el = document.querySelector('[data-haska-ref="${Number(ref ?? 0)}"]');
        if (!el) return 'Element ref not found';
        el.scrollIntoView({ block: 'center' });
        el.click();
        return 'Clicked ref ' + ${Number(ref ?? 0)};
      })()`;
      const res = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true });
      return String((res.result as { value?: string } | undefined)?.value ?? 'done');
    }
    if (action === 'type') {
      const safeText = JSON.stringify(text ?? '');
      const expr = `(() => {
        const el = document.querySelector('[data-haska-ref="${Number(ref ?? 0)}"]');
        if (!el) return 'Element ref not found';
        el.focus();
        if ('value' in el) {
          el.value = ${safeText};
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return 'Typed into ref ' + ${Number(ref ?? 0)};
        }
        return 'Target element is not an input';
      })()`;
      const res = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true });
      return String((res.result as { value?: string } | undefined)?.value ?? 'done');
    }
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: text || 'Enter' });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: text || 'Enter' });
    return `Pressed key ${text || 'Enter'}`;
  }

  public async screenshot(outputPath: string): Promise<string> {
    await this.ensureStarted();
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const b64 = String(res.data ?? '');
    if (!b64) throw new Error('Browser did not return screenshot data.');
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(b64, 'base64'));
    return `Saved browser screenshot (${Math.round((b64.length * 3) / 4 / 1024)} KB) to ${outputPath}`;
  }

  public async close(): Promise<void> {
    try {
      this.ws?.close();
    } catch {
      // Ignore.
    }
    this.ws = null;
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
      } catch {
        // Ignore.
      }
      this.proc = null;
    }
    if (this.userDataDir) {
      try {
        fs.rmSync(this.userDataDir, { recursive: true, force: true });
      } catch {
        // Ignore.
      }
      this.userDataDir = null;
    }
  }
}

export function createBrowserTools(browser: CdpBrowserSession): RegisteredTool[] {
  return [
    {
      definition: {
        name: 'browser_navigate',
        description: 'Open a URL in a managed headless Chromium browser via Chrome DevTools Protocol (CDP).',
        riskCategory: 'browser',
        untrustedOutput: true,
        inputSchema: {
          type: 'object',
          properties: {
            url: { type: 'string', description: 'Target http:// or https:// URL.' },
          },
          required: ['url'],
          additionalProperties: false,
        },
      },
      async execute(args) {
        const res = await browser.navigate(String(args.url ?? ''));
        return JSON.stringify(res, null, 2);
      },
    },

    {
      definition: {
        name: 'browser_snapshot',
        description: 'Capture current page title, URL, visible text, and indexed interactive element refs ([1], [2], ...).',
        riskCategory: 'browser',
        untrustedOutput: true,
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
      async execute() {
        return await browser.snapshot();
      },
    },

    {
      definition: {
        name: 'browser_act',
        description: 'Interact with a page element by ref index from browser_snapshot (click, type, or press key).',
        riskCategory: 'browser',
        untrustedOutput: true,
        inputSchema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['click', 'type', 'press'] },
            ref: { type: 'integer', description: 'Element ref number from browser_snapshot.' },
            text: { type: 'string', description: 'Text to type or key name to press.' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
      async execute(args) {
        const action = String(args.action) as 'click' | 'type' | 'press';
        const ref = args.ref !== undefined ? Number(args.ref) : undefined;
        const text = args.text !== undefined ? String(args.text) : undefined;
        return await browser.act(action, ref, text);
      },
    },

    {
      definition: {
        name: 'browser_screenshot',
        description: 'Capture a PNG screenshot of the active browser viewport to a file inside the workspace.',
        riskCategory: 'browser',
        inputSchema: {
          type: 'object',
          properties: {
            output_path: { type: 'string', description: 'Output PNG file path.' },
          },
          required: ['output_path'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const check = validatePathAccess(
          String(args.output_path ?? 'browser-screenshot.png'),
          ctx.workspaceRoot,
          ctx.permissionMode,
          'write',
        );
        if (!check.allowed) throw new Error(check.reason ?? 'Screenshot path denied.');
        return await browser.screenshot(check.resolvedPath);
      },
    },
  ];
}
