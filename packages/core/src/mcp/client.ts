import { spawn, type ChildProcess } from 'node:child_process';
import type { McpServerConfig, NetworkPolicyConfig, ToolJsonSchema } from '../types/index.js';
import { DEFAULT_NETWORK_POLICY, validateOutboundUrl } from '../security/network-policy.js';

export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema?: ToolJsonSchema;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: number | string;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

export class McpClient {
  private readonly config: McpServerConfig;
  private readonly networkPolicy: NetworkPolicyConfig;
  private proc: ChildProcess | null = null;
  private stdoutBuffer = '';
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (res: Record<string, unknown>) => void; reject: (err: Error) => void }
  >();
  private httpSessionId: string | null = null;
  private connected = false;

  constructor(config: McpServerConfig, networkPolicy: NetworkPolicyConfig = DEFAULT_NETWORK_POLICY) {
    this.config = config;
    this.networkPolicy = networkPolicy;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public async connect(): Promise<void> {
    if (this.connected) return;

    if (this.config.transport === 'stdio') {
      if (!this.config.command) {
        throw new Error(`MCP stdio server "${this.config.id}" requires a command.`);
      }
      this.proc = spawn(this.config.command, this.config.args ?? [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, ...(this.config.env ?? {}) },
      });

      this.proc.stdout?.on('data', (chunk: Buffer) => {
        this.stdoutBuffer += chunk.toString('utf8');
        let idx: number;
        while ((idx = this.stdoutBuffer.indexOf('\n')) !== -1) {
          const line = this.stdoutBuffer.slice(0, idx).trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as JsonRpcResponse;
            if (typeof msg.id === 'number') {
              const entry = this.pending.get(msg.id);
              if (entry) {
                this.pending.delete(msg.id);
                if (msg.error) entry.reject(new Error(`MCP error ${msg.error.code}: ${msg.error.message}`));
                else entry.resolve(msg.result ?? {});
              }
            }
          } catch {
            // Ignore non-JSON stdout banners.
          }
        }
      });

      this.proc.on('exit', () => {
        this.connected = false;
        for (const p of this.pending.values()) {
          p.reject(new Error(`MCP server "${this.config.id}" exited.`));
        }
        this.pending.clear();
      });

      await this.request('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'haska-agent', version: '0.1.0' },
      });
      this.notify('notifications/initialized', {});
      this.connected = true;
      return;
    }

    // Streamable HTTP transport
    if (!this.config.url) {
      throw new Error(`MCP HTTP server "${this.config.id}" requires a url.`);
    }
    const urlCheck = validateOutboundUrl(this.config.url, this.networkPolicy);
    if (!urlCheck.allowed) {
      throw new Error(`MCP HTTP URL blocked by network policy: ${urlCheck.reason}`);
    }

    await this.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'haska-agent', version: '0.1.0' },
    });
    this.connected = true;
  }

  public async listTools(): Promise<McpToolDescriptor[]> {
    const res = await this.request('tools/list', {});
    const rawTools = Array.isArray(res.tools) ? (res.tools as McpToolDescriptor[]) : [];
    return rawTools;
  }

  public async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    const res = await this.request('tools/call', { name, arguments: args });
    const content = Array.isArray(res.content)
      ? (res.content as Array<{ type?: string; text?: string }>)
      : [];
    const text = content
      .map((item) => (typeof item.text === 'string' ? item.text : JSON.stringify(item)))
      .join('\n');
    if (res.isError) {
      throw new Error(text || `MCP tool "${name}" returned an error.`);
    }
    return text || JSON.stringify(res);
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
      } catch {
        // Ignore.
      }
      this.proc = null;
    }
    for (const p of this.pending.values()) {
      p.reject(new Error('MCP client disconnected.'));
    }
    this.pending.clear();
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (this.config.transport === 'stdio' && this.proc?.stdin?.writable) {
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    }
  }

  private async request(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };

    if (this.config.transport === 'stdio') {
      if (!this.proc?.stdin?.writable) {
        throw new Error(`MCP stdio process "${this.config.id}" is not writable.`);
      }
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`MCP request timed out: ${method}`));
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
        this.proc!.stdin!.write(`${JSON.stringify(payload)}\n`);
      });
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(this.config.headers ?? {}),
    };
    if (this.httpSessionId) {
      headers['mcp-session-id'] = this.httpSessionId;
    }

    const response = await fetch(this.config.url!, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });

    const sid = response.headers.get('mcp-session-id');
    if (sid) this.httpSessionId = sid;

    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(`MCP HTTP ${response.status}: ${txt.slice(0, 300)}`);
    }

    const ct = response.headers.get('content-type') ?? '';
    if (ct.includes('text/event-stream')) {
      const text = await response.text();
      const dataLine = text
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.startsWith('data:'));
      if (!dataLine) throw new Error('MCP SSE response did not contain a JSON-RPC data line.');
      const parsed = JSON.parse(dataLine.slice(5).trim()) as JsonRpcResponse;
      if (parsed.error) throw new Error(`MCP error ${parsed.error.code}: ${parsed.error.message}`);
      return parsed.result ?? {};
    }

    const parsed = (await response.json()) as JsonRpcResponse;
    if (parsed.error) throw new Error(`MCP error ${parsed.error.code}: ${parsed.error.message}`);
    return parsed.result ?? {};
  }
}
