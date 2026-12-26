import type { ToolDefinition } from '../types/index.js';
import type { RegisteredTool } from './filesystem.js';

export class ToolRegistry {
  private readonly tools = new Map<string, RegisteredTool>();

  public register(tool: RegisteredTool): void {
    this.tools.set(tool.definition.name, tool);
  }

  public registerMany(tools: RegisteredTool[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  public unregister(name: string): void {
    this.tools.delete(name);
  }

  public unregisterByPrefix(prefix: string): void {
    for (const key of [...this.tools.keys()]) {
      if (key.startsWith(prefix)) {
        this.tools.delete(key);
      }
    }
  }

  public get(name: string): RegisteredTool | undefined {
    return this.tools.get(name);
  }

  public listDefinitions(): ToolDefinition[] {
    return [...this.tools.values()].map((t) => t.definition);
  }
}
