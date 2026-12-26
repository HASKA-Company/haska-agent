const SECRET_PATTERNS: Array<{ type: string; pattern: RegExp }> = [
  { type: 'anthropic_api_key', pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g },
  { type: 'openai_project_key', pattern: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{16,}\b/g },
  { type: 'generic_sk_key', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { type: 'github_token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { type: 'github_pat', pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { type: 'aws_access_key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { type: 'google_api_key', pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { type: 'slack_token', pattern: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g },
  { type: 'private_key_block', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { type: 'bearer_header', pattern: /(Authorization["']?\s*[:=]\s*["']?Bearer\s+)([A-Za-z0-9._~+/=-]{12,})/gi },
  { type: 'x_api_key_header', pattern: /(x-api-key["']?\s*[:=]\s*["']?)([A-Za-z0-9._~+/=-]{12,})/gi },
  { type: 'env_secret_assignment', pattern: /((?:API_KEY|API_TOKEN|AUTH_TOKEN|ACCESS_TOKEN|SECRET_KEY|PASSWORD|PRIVATE_KEY)\s*=\s*["']?)([^\s"']{10,})/gi },
];

const registeredSecrets = new Set<string>();

export function registerSecretForRedaction(secret: string | null | undefined): void {
  if (!secret) return;
  const trimmed = secret.trim();
  if (trimmed.length >= 8) {
    registeredSecrets.add(trimmed);
  }
}

export function unregisterSecretForRedaction(secret: string | null | undefined): void {
  if (!secret) return;
  registeredSecrets.delete(secret.trim());
}

export function clearRegisteredSecrets(): void {
  registeredSecrets.clear();
}

export interface SecretDetection {
  type: string;
  preview: string;
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function detectSecrets(text: string, extraSecrets: string[] = []): SecretDetection[] {
  if (!text) return [];
  const findings: SecretDetection[] = [];
  const seen = new Set<string>();

  for (const secret of [...registeredSecrets, ...extraSecrets]) {
    if (secret && secret.length >= 8 && text.includes(secret)) {
      const key = `registered:${maskSecret(secret)}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push({ type: 'configured_credential', preview: maskSecret(secret) });
      }
    }
  }

  for (const { type, pattern } of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const candidate = match[2] ?? match[0];
      const key = `${type}:${maskSecret(candidate)}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push({ type, preview: maskSecret(candidate) });
      }
    }
  }

  return findings;
}

export function redactText(text: string, extraSecrets: string[] = []): string {
  if (!text) return text;
  let result = text;

  const allSecrets = [...registeredSecrets, ...extraSecrets]
    .filter((s) => Boolean(s) && s.trim().length >= 8)
    .sort((a, b) => b.length - a.length);

  for (const secret of allSecrets) {
    if (result.includes(secret)) {
      result = result.split(secret).join('[REDACTED_SECRET]');
    }
  }

  for (const { pattern } of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, (...args: unknown[]) => {
      // If regex has capture groups (prefix, secret), preserve prefix and mask secret.
      const prefix = typeof args[1] === 'string' && typeof args[2] === 'string' ? args[1] : null;
      if (prefix !== null) {
        return `${prefix}[REDACTED_SECRET]`;
      }
      return '[REDACTED_SECRET]';
    });
  }

  return result;
}

export function redactObject<T>(value: T, extraSecrets: string[] = [], depth = 0): T {
  if (depth > 12 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return redactText(value, extraSecrets) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, extraSecrets, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      if (
        lower.includes('apikey') ||
        lower.includes('api_key') ||
        lower === 'authorization' ||
        lower === 'x-api-key' ||
        lower.includes('secret') ||
        lower.includes('password') ||
        lower === 'token'
      ) {
        out[key] = typeof val === 'string' && val.length > 0 ? '[REDACTED_SECRET]' : val;
      } else {
        out[key] = redactObject(val, extraSecrets, depth + 1);
      }
    }
    return out as T;
  }
  return value;
}
