import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  AgentEngine,
  ProviderApiError,
  ProviderClient,
  buildModelInfo,
  detectChromiumBinary,
  detectDesktopCapabilities,
  discoverSkills,
  getProviderTemplate,
  listProviderTemplates,
  redactText,
  resolveModelCapabilities,
  type ApprovalDecision,
  type HaskaConfig,
  type McpServerConfig,
  type ProviderConfig,
  type SessionState,
} from '@haska-agent/core';

export interface HaskaServerOptions {
  engine: AgentEngine;
  host?: string;
  port?: number;
  authToken?: string;
  webDistDir?: string;
}

export interface RunningHaskaServer {
  url: string;
  host: string;
  port: number;
  token: string;
  close: () => Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

async function readJsonBody(req: http.IncomingMessage, maxBytes = 4 * 1024 * 1024): Promise<Record<string, unknown>> {
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body exceeds size limit.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  });
  res.end(payload);
}

export async function startHaskaServer(options: HaskaServerOptions): Promise<RunningHaskaServer> {
  const engine = options.engine;
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 0;
  const token = options.authToken ?? crypto.randomBytes(32).toString('hex');
  const webDistDir = options.webDistDir ? path.resolve(options.webDistDir) : undefined;

  const pendingApprovals = new Map<string, (decision: ApprovalDecision) => void>();

  const isAuthorized = (req: http.IncomingMessage): boolean => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const candidate = authHeader.slice(7).trim();
      const a = Buffer.from(candidate);
      const b = Buffer.from(token);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
    }
    const headerToken = req.headers['x-haska-token'];
    if (typeof headerToken === 'string') {
      const a = Buffer.from(headerToken.trim());
      const b = Buffer.from(token);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
    }
    return false;
  };

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${host}`);
      const pathname = urlObj.pathname;
      const method = (req.method || 'GET').toUpperCase();

      // Mitigate DNS rebinding: require local Host header.
      const hostHeader = (req.headers.host || '').toLowerCase();
      if (
        hostHeader &&
        !hostHeader.startsWith('127.0.0.1') &&
        !hostHeader.startsWith('localhost') &&
        !hostHeader.startsWith('[::1]')
      ) {
        sendJson(res, 403, { error: 'Forbidden host header.' });
        return;
      }

      // Reject cross-origin requests from external websites.
      const origin = req.headers.origin;
      if (origin) {
        let originAllowed = false;
        try {
          const parsedOrigin = new URL(origin);
          originAllowed =
            parsedOrigin.hostname === '127.0.0.1' ||
            parsedOrigin.hostname === 'localhost' ||
            parsedOrigin.protocol === 'file:';
        } catch {
          originAllowed = false;
        }
        if (!originAllowed) {
          sendJson(res, 403, { error: 'Cross-origin access denied.' });
          return;
        }
        res.setHeader('access-control-allow-origin', origin);
        res.setHeader('access-control-allow-headers', 'authorization, content-type, x-haska-token');
        res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }

      if (method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      // Serve static Web UI for non-/api routes when webDistDir is configured.
      if (!pathname.startsWith('/api')) {
        if (!webDistDir || !fs.existsSync(webDistDir)) {
          sendJson(res, 404, { error: 'Web UI bundle not found. Run pnpm --filter @haska-agent/web build.' });
          return;
        }
        const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        let target = path.resolve(webDistDir, safeRel);
        if (!target.startsWith(webDistDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          target = path.join(webDistDir, 'index.html');
        }
        const ext = path.extname(target).toLowerCase();
        const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
        let content = fs.readFileSync(target);
        if (target.endsWith('index.html')) {
          const html = content.toString('utf8');
          const bootstrap = `<script>window.__HASKA_BOOTSTRAP__=${JSON.stringify({ token, apiBase: '' })};</script>`;
          content = Buffer.from(html.replace('</head>', `${bootstrap}</head>`), 'utf8');
        }
        res.writeHead(200, {
          'content-type': mime,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'DENY',
          'referrer-policy': 'no-referrer',
        });
        res.end(content);
        return;
      }

      // All /api/* endpoints require valid bearer token.
      if (!isAuthorized(req)) {
        sendJson(res, 401, { error: 'Unauthorized: missing or invalid HASKA daemon token.' });
        return;
      }

      // Health & Environment diagnostics
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          version: '0.2.0',
          platform: process.platform,
          arch: process.arch,
          portableMode: process.env.HASKA_PORTABLE_MODE === '1',
          haskaHome: engine.store.haskaHome,
          storageBackend: engine.store.getStorageBackend(),
          vaultBackend: engine.vault.getBackendKind(),
          browserDetected: Boolean(detectChromiumBinary()),
          desktopCapabilities: detectDesktopCapabilities(),
        });
        return;
      }

      // Emergency Stop — immediately aborts active runs, stops background tasks, denies pending approvals & optionally reverts to Workspace mode
      if (method === 'POST' && pathname === '/api/emergency-stop') {
        const body = await readJsonBody(req);
        for (const resolver of pendingApprovals.values()) {
          resolver('deny');
        }
        pendingApprovals.clear();
        const result = await engine.emergencyStop({
          sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
          revertToSafeMode: body.revertToSafeMode !== false,
        });
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // Config
      if (method === 'GET' && pathname === '/api/config') {
        const cfg = engine.getConfig();
        const providerKeyStatus: Record<string, boolean> = {};
        for (const id of Object.keys(cfg.providers)) {
          providerKeyStatus[id] = engine.vault.hasKey(id);
        }
        const activeProv = cfg.providers[cfg.activeProviderId];
        const activeCapabilities = activeProv
          ? resolveModelCapabilities(activeProv.id, activeProv.protocol, cfg.activeModelId)
          : null;
        sendJson(res, 200, {
          config: cfg,
          templates: listProviderTemplates(),
          providerKeyStatus,
          vaultBackend: engine.vault.getBackendKind(),
          activeCapabilities,
        });
        return;
      }

      if (method === 'PATCH' && pathname === '/api/config') {
        const body = (await readJsonBody(req)) as Partial<HaskaConfig>;
        const updated = engine.updateConfig(body);
        sendJson(res, 200, { config: updated });
        return;
      }

      // Providers
      if (method === 'GET' && pathname === '/api/providers') {
        const cfg = engine.getConfig();
        const items = Object.values(cfg.providers).map((p) => ({
          ...p,
          hasApiKey: engine.vault.hasKey(p.id),
          template: getProviderTemplate(p.templateId) ?? null,
        }));
        sendJson(res, 200, { providers: items, templates: listProviderTemplates() });
        return;
      }

      const providerMatch = pathname.match(/^\/api\/providers\/([a-zA-Z0-9_-]+)$/);
      if (method === 'PUT' && providerMatch) {
        const id = providerMatch[1]!;
        const body = await readJsonBody(req);
        const cfg = engine.getConfig();
        const existing = cfg.providers[id];
        const nextProvider: ProviderConfig = {
          id,
          templateId: String(body.templateId ?? existing?.templateId ?? 'custom'),
          name: String(body.name ?? existing?.name ?? id),
          baseUrl: String(body.baseUrl ?? existing?.baseUrl ?? ''),
          protocol: (body.protocol ?? existing?.protocol ?? 'openai-chat') as ProviderConfig['protocol'],
          authHeader: (body.authHeader ?? existing?.authHeader ?? 'bearer') as ProviderConfig['authHeader'],
          requiresApiKey:
            body.requiresApiKey !== undefined
              ? Boolean(body.requiresApiKey)
              : (existing?.requiresApiKey ?? true),
          defaultModel: String(body.defaultModel ?? existing?.defaultModel ?? ''),
          extraHeaders: (body.extraHeaders as Record<string, string> | undefined) ?? existing?.extraHeaders,
          timeoutMs: body.timeoutMs !== undefined ? Number(body.timeoutMs) : existing?.timeoutMs,
          isLocal: body.isLocal !== undefined ? Boolean(body.isLocal) : existing?.isLocal,
        };
        const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : undefined;
        const updatedCfg = engine.setProviderConfig(nextProvider, apiKey);
        if (body.setAsActive) {
          engine.updateConfig({
            activeProviderId: nextProvider.id,
            activeModelId: nextProvider.defaultModel || updatedCfg.activeModelId,
          });
        }
        sendJson(res, 200, {
          provider: nextProvider,
          hasApiKey: engine.vault.hasKey(id),
        });
        return;
      }

      const providerKeyMatch = pathname.match(/^\/api\/providers\/([a-zA-Z0-9_-]+)\/key$/);
      if (method === 'DELETE' && providerKeyMatch) {
        const id = providerKeyMatch[1]!;
        const deleted = engine.vault.deleteKey(id);
        sendJson(res, 200, { deleted, hasApiKey: engine.vault.hasKey(id) });
        return;
      }

      const providerTestMatch = pathname.match(/^\/api\/providers\/([a-zA-Z0-9_-]+)\/test$/);
      if (method === 'POST' && providerTestMatch) {
        const id = providerTestMatch[1]!;
        const body = await readJsonBody(req);
        const cfg = engine.getConfig();
        const existing = cfg.providers[id];
        const candidate: ProviderConfig = {
          id,
          templateId: String(body.templateId ?? existing?.templateId ?? 'custom'),
          name: String(body.name ?? existing?.name ?? id),
          baseUrl: String(body.baseUrl ?? existing?.baseUrl ?? ''),
          protocol: (body.protocol ?? existing?.protocol ?? 'openai-chat') as ProviderConfig['protocol'],
          authHeader: (body.authHeader ?? existing?.authHeader ?? 'bearer') as ProviderConfig['authHeader'],
          requiresApiKey:
            body.requiresApiKey !== undefined
              ? Boolean(body.requiresApiKey)
              : (existing?.requiresApiKey ?? true),
          defaultModel: String(body.defaultModel ?? existing?.defaultModel ?? ''),
          extraHeaders: (body.extraHeaders as Record<string, string> | undefined) ?? existing?.extraHeaders,
          isLocal: body.isLocal !== undefined ? Boolean(body.isLocal) : existing?.isLocal,
        };
        const apiKey =
          typeof body.apiKey === 'string' && body.apiKey.trim()
            ? body.apiKey.trim()
            : engine.vault.getKey(id);
        const client = new ProviderClient({ networkPolicy: cfg.networkPolicy });
        const result = await client.testConnection(candidate, apiKey);
        sendJson(res, 200, result);
        return;
      }

      const providerModelsMatch = pathname.match(/^\/api\/providers\/([a-zA-Z0-9_-]+)\/models$/);
      if (method === 'GET' && providerModelsMatch) {
        const id = providerModelsMatch[1]!;
        const cfg = engine.getConfig();
        const provider = cfg.providers[id];
        if (!provider) {
          sendJson(res, 404, { error: `Unknown provider: ${id}` });
          return;
        }
        const apiKey = engine.vault.getKey(id);
        const client = new ProviderClient({ networkPolicy: cfg.networkPolicy });
        const discovered = await client.discoverModels(provider, apiKey);
        const template = getProviderTemplate(provider.templateId);
        const defaults = (template?.defaultModels ?? []).map((m) =>
          buildModelInfo(provider.id, m.protocol ?? provider.protocol, m.id, m.name, false),
        );
        sendJson(res, 200, {
          supported: discovered.supported,
          models: discovered.models.length > 0 ? discovered.models : defaults,
          discoveredCount: discovered.models.length,
          error: discovered.error,
        });
        return;
      }

      // Capabilities helper
      if (method === 'GET' && pathname === '/api/capabilities') {
        const providerId = urlObj.searchParams.get('providerId') || 'custom';
        const protocol = (urlObj.searchParams.get('protocol') || 'openai-chat') as ProviderConfig['protocol'];
        const modelId = urlObj.searchParams.get('modelId') || '';
        sendJson(res, 200, {
          capabilities: resolveModelCapabilities(providerId, protocol, modelId),
        });
        return;
      }

      // Sessions
      if (method === 'GET' && pathname === '/api/sessions') {
        sendJson(res, 200, { sessions: engine.store.listSessions(100) });
        return;
      }

      if (method === 'POST' && pathname === '/api/sessions') {
        const body = await readJsonBody(req);
        const workspaceRoot =
          typeof body.workspaceRoot === 'string' && body.workspaceRoot.trim()
            ? path.resolve(body.workspaceRoot)
            : process.cwd();
        const session = engine.createSession({
          workspaceRoot,
          title: typeof body.title === 'string' ? body.title : undefined,
          providerId: typeof body.providerId === 'string' ? body.providerId : undefined,
          modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
          protocol: body.protocol as SessionState['protocol'] | undefined,
          reasoningEffort: body.reasoningEffort as SessionState['reasoningEffort'] | undefined,
          performanceProfile: body.performanceProfile as SessionState['performanceProfile'] | undefined,
          permissionMode: body.permissionMode as SessionState['permissionMode'] | undefined,
          language: body.language as SessionState['language'] | undefined,
        });
        sendJson(res, 201, {
          session,
          capabilities: resolveModelCapabilities(session.providerId, session.protocol, session.modelId),
        });
        return;
      }

      const sessionMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)$/);
      if (sessionMatch) {
        const id = sessionMatch[1]!;
        if (method === 'GET') {
          const session = engine.store.loadSession(id);
          if (!session) {
            sendJson(res, 404, { error: 'Session not found.' });
            return;
          }
          sendJson(res, 200, {
            session,
            capabilities: resolveModelCapabilities(session.providerId, session.protocol, session.modelId),
          });
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = engine.updateSessionSettings(id, body as Partial<SessionState>);
          sendJson(res, 200, {
            session: updated,
            capabilities: resolveModelCapabilities(updated.providerId, updated.protocol, updated.modelId),
          });
          return;
        }
        if (method === 'DELETE') {
          const deleted = engine.store.deleteSession(id);
          sendJson(res, 200, { deleted });
          return;
        }
      }

      const compactMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)\/compact$/);
      if (method === 'POST' && compactMatch) {
        const result = engine.compactSession(compactMatch[1]!);
        sendJson(res, 200, result);
        return;
      }

      const cancelMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)\/cancel$/);
      if (method === 'POST' && cancelMatch) {
        const cancelled = engine.cancelSession(cancelMatch[1]!);
        sendJson(res, 200, { cancelled });
        return;
      }

      // Run Turn with live SSE stream
      const turnsMatch = pathname.match(/^\/api\/sessions\/([a-zA-Z0-9_-]+)\/turns$/);
      if (method === 'POST' && turnsMatch) {
        const sessionId = turnsMatch[1]!;
        const body = await readJsonBody(req);
        const message = String(body.message ?? '').trim();
        if (!message) {
          sendJson(res, 400, { error: 'message is required.' });
          return;
        }

        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-content-type-options': 'nosniff',
        });

        const sendSse = (payload: unknown) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify(payload)}\n\n`);
          }
        };

        const reqAbort = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) {
            reqAbort.abort();
          }
        });

        try {
          await engine.runTurn({
            sessionId,
            userMessage: message,
            signal: reqAbort.signal,
            onEvent: (ev) => sendSse(ev),
            approvalHandler: async (approvalReq) => {
              return await new Promise<ApprovalDecision>((resolve) => {
                pendingApprovals.set(approvalReq.id, resolve);
                const onAbort = () => {
                  if (pendingApprovals.delete(approvalReq.id)) {
                    resolve('deny');
                  }
                };
                reqAbort.signal.addEventListener('abort', onAbort, { once: true });
              });
            },
          });
        } catch (err) {
          if (err instanceof ProviderApiError) {
            sendSse({
              type: 'error',
              code: err.code,
              message: err.message,
              retryable: err.retryable,
              requiresKeyReplacement: err.requiresKeyReplacement,
              actionHint: err.actionHint,
            });
          } else {
            sendSse({
              type: 'error',
              code: 'turn_failed',
              message: redactText(err instanceof Error ? err.message : String(err)),
            });
          }
        } finally {
          if (!res.writableEnded) {
            res.write('data: [DONE]\n\n');
            res.end();
          }
        }
        return;
      }

      // Tool approval resolution
      const approvalMatch = pathname.match(/^\/api\/approvals\/([a-zA-Z0-9_-]+)$/);
      if (method === 'POST' && approvalMatch) {
        const approvalId = approvalMatch[1]!;
        const body = await readJsonBody(req);
        const decision = String(body.decision ?? 'deny') as ApprovalDecision;
        const resolver = pendingApprovals.get(approvalId);
        if (!resolver) {
          sendJson(res, 404, { error: 'Approval request not found or already resolved.' });
          return;
        }
        pendingApprovals.delete(approvalId);
        resolver(
          decision === 'allow_once' || decision === 'allow_session' || decision === 'deny'
            ? decision
            : 'deny',
        );
        sendJson(res, 200, { ok: true, decision });
        return;
      }

      // MCP management
      if (method === 'GET' && pathname === '/api/mcp') {
        const cfg = engine.getConfig();
        sendJson(res, 200, {
          servers: cfg.mcpServers,
          statuses: engine.mcp.listStatuses(),
        });
        return;
      }

      if (method === 'PUT' && pathname === '/api/mcp') {
        const body = await readJsonBody(req);
        const servers = Array.isArray(body.servers) ? (body.servers as McpServerConfig[]) : [];
        engine.updateConfig({ mcpServers: servers });
        const statuses = await engine.mcp.syncServers(servers, engine.tools);
        sendJson(res, 200, { servers, statuses });
        return;
      }

      // Skills
      if (method === 'GET' && pathname === '/api/skills') {
        const workspace = urlObj.searchParams.get('workspace') || process.cwd();
        sendJson(res, 200, { skills: discoverSkills(workspace, engine.store.haskaHome) });
        return;
      }

      // Audit logs
      if (method === 'GET' && pathname === '/api/audit') {
        const limit = Math.min(500, Math.max(1, Number(urlObj.searchParams.get('limit') ?? 100)));
        sendJson(res, 200, { entries: engine.audit.readRecent(limit) });
        return;
      }

      sendJson(res, 404, { error: `Unknown endpoint: ${method} ${pathname}` });
    } catch (err) {
      sendJson(res, 500, {
        error: redactText(err instanceof Error ? err.message : String(err)),
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : requestedPort;

  return {
    url: `http://${host}:${port}`,
    host,
    port,
    token,
    close: async () => {
      for (const resolver of pendingApprovals.values()) {
        resolver('deny');
      }
      pendingApprovals.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
