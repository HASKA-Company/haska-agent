import type {
  ModelCapabilities,
  ModelInfo,
  PricingEstimate,
  ProtocolType,
  ReasoningEffort,
} from '../types/index.js';

interface KnownModelRule {
  match: RegExp;
  maxContextTokens: number;
  maxOutputTokens: number;
  supportsVision: boolean;
  supportsTools: boolean;
  reasoningModeAnthropic?: ModelCapabilities['reasoningMode'];
  reasoningModeOpenAiResponses?: ModelCapabilities['reasoningMode'];
  reasoningModeOpenAiChat?: ModelCapabilities['reasoningMode'];
  effortsAnthropic?: ReasoningEffort[];
  effortsResponses?: ReasoningEffort[];
  effortsChat?: ReasoningEffort[];
  pricing: PricingEstimate | null;
}

const KNOWN_MODEL_RULES: KnownModelRule[] = [
  {
    match: /claude-(?:opus|sonnet)-4[-.]?6/i,
    maxContextTokens: 200_000,
    maxOutputTokens: 32_000,
    supportsVision: true,
    supportsTools: true,
    reasoningModeAnthropic: 'anthropic_adaptive',
    effortsAnthropic: ['low', 'medium', 'high', 'max'],
    reasoningModeOpenAiChat: 'none',
    effortsChat: [],
    pricing: {
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      cachedInputPerMillionUsd: 0.3,
      sourceNote: 'Estimated reference pricing (actual relay/provider billing may differ)',
    },
  },
  {
    match: /claude-opus-4/i,
    maxContextTokens: 200_000,
    maxOutputTokens: 32_000,
    supportsVision: true,
    supportsTools: true,
    reasoningModeAnthropic: 'anthropic_adaptive',
    effortsAnthropic: ['low', 'medium', 'high', 'max'],
    pricing: {
      inputPerMillionUsd: 15.0,
      outputPerMillionUsd: 75.0,
      cachedInputPerMillionUsd: 1.5,
      sourceNote: 'Estimated reference pricing (actual relay/provider billing may differ)',
    },
  },
  {
    match: /claude-(?:sonnet-4|haiku-4)/i,
    maxContextTokens: 200_000,
    maxOutputTokens: 16_384,
    supportsVision: true,
    supportsTools: true,
    reasoningModeAnthropic: 'anthropic_adaptive',
    effortsAnthropic: ['low', 'medium', 'high'],
    pricing: {
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      cachedInputPerMillionUsd: 0.3,
      sourceNote: 'Estimated reference pricing (actual relay/provider billing may differ)',
    },
  },
  {
    match: /claude-3[-.]?7/i,
    maxContextTokens: 200_000,
    maxOutputTokens: 16_384,
    supportsVision: true,
    supportsTools: true,
    reasoningModeAnthropic: 'anthropic_budget',
    effortsAnthropic: ['low', 'medium', 'high'],
    pricing: {
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      sourceNote: 'Estimated reference pricing',
    },
  },
  {
    match: /claude-3[-.]?5/i,
    maxContextTokens: 200_000,
    maxOutputTokens: 8_192,
    supportsVision: true,
    supportsTools: true,
    reasoningModeAnthropic: 'none',
    effortsAnthropic: [],
    pricing: {
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      sourceNote: 'Estimated reference pricing',
    },
  },
  {
    match: /(?:^|\/)(?:gpt-6|gpt-5|codex)/i,
    maxContextTokens: 256_000,
    maxOutputTokens: 32_768,
    supportsVision: true,
    supportsTools: true,
    reasoningModeOpenAiResponses: 'openai_responses',
    effortsResponses: ['low', 'medium', 'high', 'max'],
    reasoningModeOpenAiChat: 'openai_chat',
    effortsChat: ['low', 'medium', 'high'],
    pricing: {
      inputPerMillionUsd: 2.5,
      outputPerMillionUsd: 10.0,
      cachedInputPerMillionUsd: 0.25,
      sourceNote: 'Estimated reference pricing (actual provider billing may differ)',
    },
  },
  {
    match: /(?:^|\/)(?:o1|o3|o4)(?:$|[-_])/i,
    maxContextTokens: 200_000,
    maxOutputTokens: 32_768,
    supportsVision: true,
    supportsTools: true,
    reasoningModeOpenAiResponses: 'openai_responses',
    effortsResponses: ['low', 'medium', 'high'],
    reasoningModeOpenAiChat: 'openai_chat',
    effortsChat: ['low', 'medium', 'high'],
    pricing: {
      inputPerMillionUsd: 2.0,
      outputPerMillionUsd: 8.0,
      sourceNote: 'Estimated reference pricing',
    },
  },
  {
    match: /(?:^|\/)gpt-4(?:o|\.1|\.5|-turbo)/i,
    maxContextTokens: 128_000,
    maxOutputTokens: 16_384,
    supportsVision: true,
    supportsTools: true,
    reasoningModeOpenAiResponses: 'none',
    effortsResponses: [],
    reasoningModeOpenAiChat: 'none',
    effortsChat: [],
    pricing: {
      inputPerMillionUsd: 2.5,
      outputPerMillionUsd: 10.0,
      sourceNote: 'Estimated reference pricing',
    },
  },
  {
    match: /deepseek-r1|qwq/i,
    maxContextTokens: 128_000,
    maxOutputTokens: 16_384,
    supportsVision: false,
    supportsTools: true,
    reasoningModeOpenAiChat: 'none',
    effortsChat: [],
    pricing: null,
  },
];

export function resolveModelCapabilities(
  providerId: string,
  protocol: ProtocolType,
  modelId: string,
): ModelCapabilities {
  const isLocal = providerId === 'ollama';
  const rule = KNOWN_MODEL_RULES.find((r) => r.match.test(modelId));

  if (!rule) {
    // Unknown or custom model: be strictly honest — do NOT fabricate reasoning effort or pricing.
    return {
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: false,
      reasoningMode: 'none',
      supportedEfforts: [],
      maxContextTokens: isLocal ? 32_768 : 128_000,
      maxOutputTokens: 8_192,
      pricing: null,
    };
  }

  let reasoningMode: ModelCapabilities['reasoningMode'] = 'none';
  let supportedEfforts: ReasoningEffort[] = [];

  if (protocol === 'anthropic-messages') {
    reasoningMode = rule.reasoningModeAnthropic ?? 'none';
    supportedEfforts = rule.effortsAnthropic ?? [];
  } else if (protocol === 'openai-responses') {
    reasoningMode = rule.reasoningModeOpenAiResponses ?? 'none';
    supportedEfforts = rule.effortsResponses ?? [];
  } else if (protocol === 'openai-chat') {
    reasoningMode = rule.reasoningModeOpenAiChat ?? 'none';
    supportedEfforts = rule.effortsChat ?? [];
  }

  // Relay gateways (MiraiAPI/MWAPI) have custom voucher pricing; label pricing accordingly or null for local.
  const pricing = isLocal
    ? {
        inputPerMillionUsd: 0,
        outputPerMillionUsd: 0,
        sourceNote: 'Local model ($0 API cost)',
      }
    : rule.pricing;

  return {
    supportsStreaming: true,
    supportsTools: rule.supportsTools,
    supportsVision: rule.supportsVision,
    reasoningMode,
    supportedEfforts,
    maxContextTokens: rule.maxContextTokens,
    maxOutputTokens: rule.maxOutputTokens,
    pricing,
  };
}

export function resolveEffectiveReasoningEffort(
  requested: ReasoningEffort,
  capabilities: ModelCapabilities,
): { applied: ReasoningEffort | null; downgradedFrom?: ReasoningEffort } {
  if (capabilities.reasoningMode === 'none' || capabilities.supportedEfforts.length === 0) {
    return { applied: null, downgradedFrom: requested };
  }
  if (capabilities.supportedEfforts.includes(requested)) {
    return { applied: requested };
  }
  // Fall back gracefully to the highest supported effort below or equal to requested.
  const order: ReasoningEffort[] = ['low', 'medium', 'high', 'max'];
  const idx = order.indexOf(requested);
  for (let i = idx - 1; i >= 0; i--) {
    const candidate = order[i];
    if (candidate && capabilities.supportedEfforts.includes(candidate)) {
      return { applied: candidate, downgradedFrom: requested };
    }
  }
  const fallback = capabilities.supportedEfforts[0] ?? null;
  return { applied: fallback, downgradedFrom: requested };
}

export function buildModelInfo(
  providerId: string,
  protocol: ProtocolType,
  modelId: string,
  displayName?: string,
  discovered = false,
): ModelInfo {
  return {
    id: modelId,
    name: displayName || modelId,
    providerId,
    protocol,
    discovered,
    capabilities: resolveModelCapabilities(providerId, protocol, modelId),
  };
}
