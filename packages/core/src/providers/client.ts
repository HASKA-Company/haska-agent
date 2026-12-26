import type {
  ModelInfo,
  NetworkPolicyConfig,
  ProviderConfig,
} from '../types/index.js';
import { DEFAULT_NETWORK_POLICY, validateOutboundUrl } from '../security/network-policy.js';
import { redactText } from '../security/redaction.js';
import { buildModelInfo } from './capabilities.js';
import { classifyProviderError, type ProviderErrorCode } from './errors.js';
import { getProviderTemplate } from './registry.js';
import {
  executeAnthropicMessagesTurn,
  type ProtocolTurnRequest,
  type ProtocolTurnResponse,
} from './protocols/anthropic-messages.js';
import { executeOpenAiChatTurn } from './protocols/openai-chat.js';
import { executeOpenAiResponsesTurn } from './protocols/openai-responses.js';

export interface ConnectionTestResult {
  ok: boolean;
  statusCode?: number;
  errorCode?: ProviderErrorCode;
  requiresKeyReplacement?: boolean;
  actionHint?: string;
  latencyMs: number;
  discoveredModels: ModelInfo[];
  modelDiscoverySupported: boolean;
  message: string;
}

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function buildModelsUrl(provider: ProviderConfig): string {
  const cleanBase = provider.baseUrl.replace(/\/+$/, '');
  const template = getProviderTemplate(provider.templateId);
  const endpoint = template?.modelsEndpoint ?? '/models';
  if (cleanBase.endsWith('/v1') && endpoint.startsWith('/v1/')) {
    return `${cleanBase}${endpoint.slice(3)}`;
  }
  if (!cleanBase.endsWith('/v1') && endpoint === '/models') {
    return `${cleanBase}/v1/models`;
  }
  return `${cleanBase}${endpoint}`;
}

function buildAuthHeaders(provider: ProviderConfig, apiKey: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    ...(provider.extraHeaders ?? {}),
  };
  if (provider.protocol === 'anthropic-messages') {
    headers['anthropic-version'] = '2023-06-01';
  }
  if (apiKey) {
    if (provider.authHeader === 'bearer') {
      headers['authorization'] = `Bearer ${apiKey}`;
    } else if (provider.authHeader === 'x-api-key') {
      headers['x-api-key'] = apiKey;
    }
  }
  return headers;
}

async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class ProviderClient {
  private readonly networkPolicy: NetworkPolicyConfig;
  private readonly maxRetries: number;

  constructor(options?: { networkPolicy?: NetworkPolicyConfig; maxRetries?: number }) {
    this.networkPolicy = options?.networkPolicy ?? DEFAULT_NETWORK_POLICY;
    this.maxRetries = options?.maxRetries ?? 3;
  }

  public async streamTurn(req: ProtocolTurnRequest): Promise<ProtocolTurnResponse> {
    const urlCheck = validateOutboundUrl(req.provider.baseUrl, this.networkPolicy, {
      allowLocalhostOverride: req.provider.isLocal || this.networkPolicy.allowLocalhost,
    });
    if (!urlCheck.allowed) {
      throw new Error(`Provider request blocked by network policy: ${urlCheck.reason}`);
    }

    if (req.provider.requiresApiKey && !req.apiKey) {
      throw new Error(
        `No API key configured for provider "${req.provider.name}". Please add your API key first.`,
      );
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (req.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const timeoutMs = req.provider.timeoutMs ?? 120_000;
      const timeoutController = new AbortController();
      const onOuterAbort = () => timeoutController.abort();
      req.signal?.addEventListener('abort', onOuterAbort, { once: true });
      const timer = setTimeout(() => timeoutController.abort(), timeoutMs);

      try {
        const attemptReq: ProtocolTurnRequest = {
          ...req,
          signal: timeoutController.signal,
        };

        if (req.provider.protocol === 'anthropic-messages') {
          return await executeAnthropicMessagesTurn(attemptReq);
        }
        if (req.provider.protocol === 'openai-responses') {
          return await executeOpenAiResponsesTurn(attemptReq);
        }
        return await executeOpenAiChatTurn(attemptReq);
      } catch (err) {
        lastError = err;
        if (req.signal?.aborted || (err instanceof Error && err.name === 'AbortError' && !timeoutController.signal.aborted)) {
          throw err;
        }
        const classified = classifyProviderError(err, req.provider.name, req.apiKey ? [req.apiKey] : []);
        const retryable =
          classified.retryable &&
          (classified.statusCode === undefined || RETRYABLE_STATUSES.has(classified.statusCode));
        if (!retryable || attempt >= this.maxRetries) {
          throw classified;
        }

        const retryAfterHeader = (err as { retryAfter?: string | null })?.retryAfter;
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : Number.NaN;
        const baseDelay = Number.isFinite(retryAfterSec)
          ? Math.min(retryAfterSec * 1000, 15_000)
          : Math.min(500 * 2 ** attempt, 8_000);
        const jitter = Math.floor(Math.random() * 250);
        await sleepAbortable(baseDelay + jitter, req.signal);
      } finally {
        clearTimeout(timer);
        req.signal?.removeEventListener('abort', onOuterAbort);
      }
    }

    const fallbackMsg = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(redactText(fallbackMsg, req.apiKey ? [req.apiKey] : []));
  }

  public async discoverModels(
    provider: ProviderConfig,
    apiKey: string | null,
    signal?: AbortSignal,
  ): Promise<{ supported: boolean; models: ModelInfo[]; statusCode?: number; error?: string }> {
    const modelsUrl = buildModelsUrl(provider);
    const urlCheck = validateOutboundUrl(modelsUrl, this.networkPolicy, {
      allowLocalhostOverride: provider.isLocal || this.networkPolicy.allowLocalhost,
    });
    if (!urlCheck.allowed) {
      return {
        supported: false,
        models: [],
        error: `Blocked by network policy: ${urlCheck.reason}`,
      };
    }

    try {
      const resp = await fetch(modelsUrl, {
        method: 'GET',
        headers: buildAuthHeaders(provider, apiKey),
        signal: signal ?? AbortSignal.timeout(15_000),
      });

      if (resp.status === 404 || resp.status === 405 || resp.status === 501) {
        return {
          supported: false,
          models: [],
          statusCode: resp.status,
          error: 'Provider does not expose a /models discovery endpoint; enter Model ID manually.',
        };
      }

      if (!resp.ok) {
        const body = await resp.text().catch(() => '');
        return {
          supported: true,
          models: [],
          statusCode: resp.status,
          error: redactText(`HTTP ${resp.status}: ${body.slice(0, 300)}`, apiKey ? [apiKey] : []),
        };
      }

      const json = (await resp.json()) as {
        data?: Array<{ id?: string; display_name?: string; name?: string }>;
        models?: Array<{ id?: string; display_name?: string; name?: string }>;
      };

      const rawList = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.models)
          ? json.models
          : [];

      const seen = new Set<string>();
      const models: ModelInfo[] = [];
      for (const item of rawList) {
        const id = (item.id ?? item.name ?? '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        models.push(
          buildModelInfo(provider.id, provider.protocol, id, item.display_name ?? item.name ?? id, true),
        );
      }

      models.sort((a, b) => a.id.localeCompare(b.id));
      return { supported: true, models, statusCode: resp.status };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        supported: false,
        models: [],
        error: redactText(msg, apiKey ? [apiKey] : []),
      };
    }
  }

  public async testConnection(
    provider: ProviderConfig,
    apiKey: string | null,
    signal?: AbortSignal,
  ): Promise<ConnectionTestResult> {
    const started = Date.now();
    if (provider.requiresApiKey && !apiKey) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        discoveredModels: [],
        modelDiscoverySupported: false,
        message: 'API key is required for this provider.',
      };
    }

    const discovery = await this.discoverModels(provider, apiKey, signal);
    const latencyMs = Date.now() - started;

    if (discovery.statusCode === 200) {
      return {
        ok: true,
        statusCode: 200,
        latencyMs,
        discoveredModels: discovery.models,
        modelDiscoverySupported: true,
        message:
          discovery.models.length > 0
            ? `Connected successfully (${discovery.models.length} models discovered).`
            : 'Connected successfully (provider returned an empty model list; specify Model ID manually).',
      };
    }

    if (discovery.statusCode === 401 || discovery.statusCode === 402 || discovery.statusCode === 403) {
      const classified = classifyProviderError(
        Object.assign(new Error(discovery.error || `HTTP ${discovery.statusCode}`), {
          status: discovery.statusCode,
        }),
        provider.name,
        apiKey ? [apiKey] : [],
      );
      return {
        ok: false,
        statusCode: discovery.statusCode,
        errorCode: classified.code,
        requiresKeyReplacement: classified.requiresKeyReplacement,
        actionHint: classified.actionHint,
        latencyMs,
        discoveredModels: [],
        modelDiscoverySupported: discovery.supported,
        message: classified.message,
      };
    }

    // If /models is simply not implemented (404/405), fall back to template defaults and report honestly.
    if (discovery.statusCode === 404 || discovery.statusCode === 405 || discovery.statusCode === 501) {
      const template = getProviderTemplate(provider.templateId);
      const fallbackModels = (template?.defaultModels ?? []).map((m) =>
        buildModelInfo(provider.id, provider.protocol, m.id, m.name, false),
      );
      return {
        ok: true,
        statusCode: discovery.statusCode,
        latencyMs,
        discoveredModels: fallbackModels,
        modelDiscoverySupported: false,
        message:
          'Endpoint reachable, but automatic /models discovery is unsupported by this provider. Configure Model ID manually.',
      };
    }

    return {
      ok: false,
      statusCode: discovery.statusCode,
      latencyMs,
      discoveredModels: [],
      modelDiscoverySupported: discovery.supported,
      message: discovery.error ?? 'Connection failed.',
    };
  }
}
