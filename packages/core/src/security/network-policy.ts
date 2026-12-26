import type { NetworkPolicyConfig } from '../types/index.js';

export interface UrlValidationResult {
  allowed: boolean;
  reason?: string;
  hostname?: string;
}

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  '169.254.170.2',
]);

const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

export const DEFAULT_NETWORK_POLICY: NetworkPolicyConfig = {
  allowLocalhost: true,
  allowedDomains: [],
  blockedDomains: [],
};

function matchesDomain(hostname: string, rule: string): boolean {
  const host = hostname.toLowerCase();
  const normalized = rule.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith('*.')) {
    const suffix = normalized.slice(1);
    return host.endsWith(suffix) || host === normalized.slice(2);
  }
  return host === normalized || host.endsWith(`.${normalized}`);
}

export function validateOutboundUrl(
  rawUrl: string,
  policy: NetworkPolicyConfig = DEFAULT_NETWORK_POLICY,
  options?: { allowLocalhostOverride?: boolean },
): UrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: `Invalid URL: ${rawUrl}` };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      allowed: false,
      reason: `Disallowed URL protocol "${parsed.protocol}". Only http: and https: are permitted.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_METADATA_HOSTS.has(hostname)) {
    return {
      allowed: false,
      hostname,
      reason: `Blocked cloud metadata endpoint (${hostname}) to prevent SSRF.`,
    };
  }

  const isLocal = LOCALHOST_HOSTS.has(hostname);
  const allowLocal = options?.allowLocalhostOverride ?? policy.allowLocalhost;
  if (isLocal && !allowLocal) {
    return {
      allowed: false,
      hostname,
      reason: 'Localhost outbound access is disabled by network policy.',
    };
  }

  if (policy.blockedDomains.some((d) => matchesDomain(hostname, d))) {
    return {
      allowed: false,
      hostname,
      reason: `Host "${hostname}" is explicitly blocked by network policy.`,
    };
  }

  if (
    !isLocal &&
    policy.allowedDomains.length > 0 &&
    !policy.allowedDomains.some((d) => matchesDomain(hostname, d))
  ) {
    return {
      allowed: false,
      hostname,
      reason: `Host "${hostname}" is not in the configured allowedDomains list.`,
    };
  }

  return { allowed: true, hostname };
}
