import { redactText } from '../security/redaction.js';

export type ProviderErrorCode =
  | 'invalid_api_key'
  | 'expired_api_key'
  | 'insufficient_balance'
  | 'model_not_found'
  | 'rate_limited'
  | 'context_length_exceeded'
  | 'stream_interrupted'
  | 'network_error'
  | 'timeout'
  | 'provider_error';

export class ProviderApiError extends Error {
  public readonly code: ProviderErrorCode;
  public readonly statusCode?: number;
  public readonly retryable: boolean;
  public readonly requiresKeyReplacement: boolean;
  public readonly actionHint: string;

  constructor(options: {
    code: ProviderErrorCode;
    message: string;
    statusCode?: number;
    retryable: boolean;
    requiresKeyReplacement: boolean;
    actionHint: string;
  }) {
    super(options.message);
    this.name = 'ProviderApiError';
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.retryable = options.retryable;
    this.requiresKeyReplacement = options.requiresKeyReplacement;
    this.actionHint = options.actionHint;
  }
}

export function classifyProviderError(
  err: unknown,
  providerName: string,
  extraSecrets: string[] = [],
): ProviderApiError {
  if (err instanceof ProviderApiError) {
    return err;
  }

  const rawMsg = err instanceof Error ? err.message : String(err);
  const safeMsg = redactText(rawMsg, extraSecrets);
  const lower = safeMsg.toLowerCase();
  const status = (err as { status?: number })?.status;

  if (
    lower.includes('expired') ||
    lower.includes('revoked') ||
    lower.includes('key has expired') ||
    lower.includes('token expired')
  ) {
    return new ProviderApiError({
      code: 'expired_api_key',
      statusCode: status ?? 401,
      retryable: false,
      requiresKeyReplacement: true,
      message: `${providerName}: API key appears expired or revoked. ${safeMsg}`,
      actionHint: 'Open Providers & API Keys to replace your expired key — your current session will continue immediately.',
    });
  }

  if (
    status === 402 ||
    lower.includes('insufficient_quota') ||
    lower.includes('insufficient balance') ||
    lower.includes('insufficient credit') ||
    lower.includes('credit balance is too low') ||
    lower.includes('out of quota') ||
    lower.includes('billing_hard_limit') ||
    lower.includes('quota exceeded')
  ) {
    return new ProviderApiError({
      code: 'insufficient_balance',
      statusCode: status ?? 402,
      retryable: false,
      requiresKeyReplacement: true,
      message: `${providerName} reported insufficient balance or quota. ${safeMsg}`,
      actionHint: 'Top up your provider account balance or replace your API key with an active voucher/key.',
    });
  }

  if (
    status === 401 ||
    lower.includes('invalid_api_key') ||
    lower.includes('incorrect api key') ||
    lower.includes('authentication_error') ||
    lower.includes('unauthorized')
  ) {
    return new ProviderApiError({
      code: 'invalid_api_key',
      statusCode: status ?? 401,
      retryable: false,
      requiresKeyReplacement: true,
      message: `${providerName} rejected authentication (HTTP ${status ?? 401}). ${safeMsg}`,
      actionHint: 'Verify or replace your API key in Providers & API Keys and run Test Connection.',
    });
  }

  if (
    status === 404 ||
    lower.includes('model_not_found') ||
    lower.includes('does not exist') ||
    lower.includes('not_found_error') ||
    lower.includes('unknown model')
  ) {
    return new ProviderApiError({
      code: 'model_not_found',
      statusCode: status ?? 404,
      retryable: false,
      requiresKeyReplacement: false,
      message: `${providerName} could not find the requested model or endpoint. ${safeMsg}`,
      actionHint: 'Click Test Connection / Refresh Models or verify the exact Model ID and API Protocol for your plan.',
    });
  }

  if (status === 429 || lower.includes('rate_limit') || lower.includes('too many requests')) {
    return new ProviderApiError({
      code: 'rate_limited',
      statusCode: 429,
      retryable: true,
      requiresKeyReplacement: false,
      message: `${providerName} rate-limited the request (HTTP 429). ${safeMsg}`,
      actionHint: 'Wait a moment and retry, or switch to a lighter model/Fast profile.',
    });
  }

  if (
    lower.includes('context_length_exceeded') ||
    lower.includes('maximum context length') ||
    lower.includes('prompt is too long') ||
    lower.includes('too many tokens')
  ) {
    return new ProviderApiError({
      code: 'context_length_exceeded',
      statusCode: status ?? 400,
      retryable: false,
      requiresKeyReplacement: false,
      message: `${providerName}: Context length exceeded. ${safeMsg}`,
      actionHint: 'Use Compact Context (/compact or sidebar Compact button) to condense earlier turns and continue.',
    });
  }

  if (lower.includes('timeout') || lower.includes('timed out') || status === 408 || status === 504) {
    return new ProviderApiError({
      code: 'timeout',
      statusCode: status ?? 408,
      retryable: true,
      requiresKeyReplacement: false,
      message: `${providerName} request timed out. ${safeMsg}`,
      actionHint: 'Check network connectivity or increase provider timeout in Advanced Settings.',
    });
  }

  if (lower.includes('stream') || lower.includes('terminated') || lower.includes('premature close')) {
    return new ProviderApiError({
      code: 'stream_interrupted',
      statusCode: status,
      retryable: true,
      requiresKeyReplacement: false,
      message: `${providerName} response stream was interrupted. ${safeMsg}`,
      actionHint: 'Your session was saved. Retry the turn to continue cleanly.',
    });
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('econnreset')
  ) {
    return new ProviderApiError({
      code: 'network_error',
      statusCode: status,
      retryable: true,
      requiresKeyReplacement: false,
      message: `Unable to reach ${providerName}. ${safeMsg}`,
      actionHint: 'Verify your internet connection, local server status (e.g., Ollama), or Base URL.',
    });
  }

  return new ProviderApiError({
    code: 'provider_error',
    statusCode: status,
    retryable: status !== undefined && status >= 500,
    requiresKeyReplacement: status === 403,
    message: `${providerName} error: ${safeMsg}`,
    actionHint: 'Check provider status, protocol compatibility, or test the connection.',
  });
}
