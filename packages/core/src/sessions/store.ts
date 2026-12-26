import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { HaskaConfig, SessionState } from '../types/index.js';
import { buildDefaultProvidersMap } from '../providers/registry.js';
import { DEFAULT_NETWORK_POLICY } from '../security/network-policy.js';

interface SqliteLikeStatement {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

interface SqliteLikeDb {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteLikeStatement;
  close: () => void;
}

export function resolveHaskaHome(override?: string): string {
  return path.resolve(override || process.env.HASKA_HOME || path.join(os.homedir(), '.haska-agent'));
}

export function createDefaultConfig(): HaskaConfig {
  return {
    version: 1,
    activeProviderId: 'miraiapi',
    activeModelId: 'gpt-5.2',
    reasoningEffort: 'medium',
    performanceProfile: 'standard',
    permissionMode: 'workspace',
    language: 'en',
    theme: 'dark',
    motionPreference: 'auto',
    introCompleted: false,
    providers: buildDefaultProvidersMap(),
    mcpServers: [],
    networkPolicy: { ...DEFAULT_NETWORK_POLICY },
  };
}

function writeAtomicJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

export class HaskaStore {
  public readonly haskaHome: string;
  private readonly configPath: string;
  private readonly sessionsDir: string;
  private readonly dbPath: string;
  private db: SqliteLikeDb | null = null;
  private storageBackend: 'sqlite' | 'json' = 'json';

  constructor(haskaHomeOverride?: string) {
    this.haskaHome = resolveHaskaHome(haskaHomeOverride);
    fs.mkdirSync(this.haskaHome, { recursive: true, mode: 0o700 });
    this.configPath = path.join(this.haskaHome, 'config.json');
    this.sessionsDir = path.join(this.haskaHome, 'sessions');
    this.dbPath = path.join(this.haskaHome, 'sessions.sqlite');
    fs.mkdirSync(this.sessionsDir, { recursive: true, mode: 0o700 });
  }

  public async init(): Promise<void> {
    if (this.db) return;
    if (process.env.HASKA_STORE_BACKEND === 'json') {
      this.storageBackend = 'json';
      return;
    }
    try {
      const sqliteMod = (await import('node:sqlite')) as {
        DatabaseSync: new (filePath: string) => SqliteLikeDb;
      };
      const db = new sqliteMod.DatabaseSync(this.dbPath);
      db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          workspace_root TEXT NOT NULL,
          provider_id TEXT NOT NULL,
          model_id TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at DESC);
      `);
      this.db = db;
      this.storageBackend = 'sqlite';
    } catch {
      this.db = null;
      this.storageBackend = 'json';
    }
  }

  public getStorageBackend(): 'sqlite' | 'json' {
    return this.storageBackend;
  }

  public loadConfig(): HaskaConfig {
    const defaults = createDefaultConfig();
    if (!fs.existsSync(this.configPath)) {
      this.saveConfig(defaults);
      return defaults;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as Partial<HaskaConfig>;
      return {
        ...defaults,
        ...parsed,
        providers: {
          ...defaults.providers,
          ...(parsed.providers ?? {}),
        },
        networkPolicy: {
          ...defaults.networkPolicy,
          ...(parsed.networkPolicy ?? {}),
        },
        mcpServers: Array.isArray(parsed.mcpServers) ? parsed.mcpServers : [],
      };
    } catch {
      return defaults;
    }
  }

  public saveConfig(config: HaskaConfig): void {
    writeAtomicJson(this.configPath, config);
  }

  public saveSession(session: SessionState): void {
    session.updatedAt = new Date().toISOString();
    const payload = JSON.stringify(session);

    if (this.db) {
      const stmt = this.db.prepare(`
        INSERT INTO sessions (id, title, workspace_root, provider_id, model_id, updated_at, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          workspace_root = excluded.workspace_root,
          provider_id = excluded.provider_id,
          model_id = excluded.model_id,
          updated_at = excluded.updated_at,
          payload = excluded.payload
      `);
      stmt.run(
        session.id,
        session.title,
        session.workspaceRoot,
        session.providerId,
        session.modelId,
        session.updatedAt,
        payload,
      );
      return;
    }

    writeAtomicJson(path.join(this.sessionsDir, `${session.id}.json`), session);
  }

  public loadSession(sessionId: string): SessionState | null {
    if (this.db) {
      const row = this.db.prepare('SELECT payload FROM sessions WHERE id = ?').get(sessionId);
      if (row && typeof row.payload === 'string') {
        try {
          return JSON.parse(row.payload) as SessionState;
        } catch {
          return null;
        }
      }
    }

    const filePath = path.join(this.sessionsDir, `${sessionId}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as SessionState;
    } catch {
      return null;
    }
  }

  public listSessions(limit = 50): Array<{
    id: string;
    title: string;
    workspaceRoot: string;
    providerId: string;
    modelId: string;
    updatedAt: string;
    messageCount: number;
  }> {
    if (this.db) {
      const rows = this.db
        .prepare('SELECT payload FROM sessions ORDER BY updated_at DESC LIMIT ?')
        .all(limit);
      const out: Array<{
        id: string;
        title: string;
        workspaceRoot: string;
        providerId: string;
        modelId: string;
        updatedAt: string;
        messageCount: number;
      }> = [];
      for (const row of rows) {
        if (typeof row.payload !== 'string') continue;
        try {
          const s = JSON.parse(row.payload) as SessionState;
          out.push({
            id: s.id,
            title: s.title,
            workspaceRoot: s.workspaceRoot,
            providerId: s.providerId,
            modelId: s.modelId,
            updatedAt: s.updatedAt,
            messageCount: s.messages.length,
          });
        } catch {
          // Ignore corrupt row.
        }
      }
      return out;
    }

    if (!fs.existsSync(this.sessionsDir)) return [];
    const files = fs.readdirSync(this.sessionsDir).filter((f) => f.endsWith('.json'));
    const loaded: SessionState[] = [];
    for (const file of files) {
      try {
        loaded.push(JSON.parse(fs.readFileSync(path.join(this.sessionsDir, file), 'utf8')) as SessionState);
      } catch {
        // Ignore corrupt file.
      }
    }
    loaded.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return loaded.slice(0, limit).map((s) => ({
      id: s.id,
      title: s.title,
      workspaceRoot: s.workspaceRoot,
      providerId: s.providerId,
      modelId: s.modelId,
      updatedAt: s.updatedAt,
      messageCount: s.messages.length,
    }));
  }

  public deleteSession(sessionId: string): boolean {
    let deleted = false;
    if (this.db) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
      deleted = true;
    }
    const filePath = path.join(this.sessionsDir, `${sessionId}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      deleted = true;
    }
    return deleted;
  }

  public close(): void {
    try {
      this.db?.close();
    } catch {
      // Ignore.
    }
    this.db = null;
  }
}
