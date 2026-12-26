import type { McpServerConfig, NetworkPolicyConfig, ToolJsonSchema } from '../types/index.js';
import type { ToolRegistry } from '../tools/registry.js';
import { McpClient } from './client.js';

export interface McpServerStatus {
  id: string;
  name: string;
  transport: 'stdio' | 'http';
  connected: boolean;
  toolCount: number;
  error?: string;
}

export class McpManager {
  private readonly clients = new Map<string, McpClient>();
  private readonly statuses = new Map<string, McpServerStatus>();
  private readonly networkPolicy?: NetworkPolicyConfig;

  constructor(networkPolicy?: NetworkPolicyConfig) {
    this.networkPolicy = networkPolicy;
  }

  public async connectServer(config: McpServerConfig, registry: ToolRegistry): Promise<McpServerStatus> {
    await this.disconnectServer(config.id, registry);

    if (!config.enabled) {
      const status: McpServerStatus = {
        id: config.id,
        name: config.name,
        transport: config.transport,
        connected: false,
        toolCount: 0,
      };
      this.statuses.set(config.id, status);
      return status;
    }

    const client = new McpClient(config, this.networkPolicy);
    try {
      await client.connect();
      const tools = await client.listTools();
      const safeServerId = config.id.replace(/[^a-zA-Z0-9_-]/g, '_');

      for (const tool of tools) {
        const safeToolName = tool.name.replace(/[^a-zA-Z0-9_-]/g, '_');
        const namespaced = `mcp__${safeServerId}__${safeToolName}`;
        const schema: ToolJsonSchema =
          tool.inputSchema && tool.inputSchema.type === 'object'
            ? tool.inputSchema
            : { type: 'object', properties: {} };

        registry.register({
          definition: {
            name: namespaced,
            description: `[MCP:${config.name}] ${tool.description || tool.name}`,
            inputSchema: schema,
            riskCategory: 'mcp',
            untrustedOutput: true,
          },
          execute: async (args) => {
            return await client.callTool(tool.name, args);
          },
        });
      }

      this.clients.set(config.id, client);
      const status: McpServerStatus = {
        id: config.id,
        name: config.name,
        transport: config.transport,
        connected: true,
        toolCount: tools.length,
      };
      this.statuses.set(config.id, status);
      return status;
    } catch (err) {
      await client.disconnect().catch(() => {});
      const status: McpServerStatus = {
        id: config.id,
        name: config.name,
        transport: config.transport,
        connected: false,
        toolCount: 0,
        error: err instanceof Error ? err.message : String(err),
      };
      this.statuses.set(config.id, status);
      return status;
    }
  }

  public async disconnectServer(serverId: string, registry: ToolRegistry): Promise<void> {
    const existing = this.clients.get(serverId);
    if (existing) {
      await existing.disconnect();
      this.clients.delete(serverId);
    }
    const safeServerId = serverId.replace(/[^a-zA-Z0-9_-]/g, '_');
    registry.unregisterByPrefix(`mcp__${safeServerId}__`);
    this.statuses.delete(serverId);
  }

  public async syncServers(configs: McpServerConfig[], registry: ToolRegistry): Promise<McpServerStatus[]> {
    const results: McpServerStatus[] = [];
    const activeIds = new Set(configs.map((c) => c.id));
    for (const id of [...this.clients.keys()]) {
      if (!activeIds.has(id)) {
        await this.disconnectServer(id, registry);
      }
    }
    for (const cfg of configs) {
      results.push(await this.connectServer(cfg, registry));
    }
    return results;
  }

  public listStatuses(): McpServerStatus[] {
    return [...this.statuses.values()];
  }

  public async disconnectAll(registry: ToolRegistry): Promise<void> {
    for (const id of [...this.clients.keys()]) {
      await this.disconnectServer(id, registry);
    }
  }
}
