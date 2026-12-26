import type { CostEstimate, ModelCapabilities, TokenUsage } from '../types/index.js';

export function estimateTurnCost(
  usage: TokenUsage,
  capabilities: ModelCapabilities,
): CostEstimate {
  const pricing = capabilities.pricing;
  if (!pricing) {
    return {
      estimatedUsd: null,
      isEstimated: true,
      note: 'Cost unavailable: no verified pricing table for this model/provider.',
    };
  }

  const cachedTokens = usage.cacheReadTokens ?? 0;
  const uncachedInput = Math.max(0, usage.inputTokens - cachedTokens);
  const inputRate = pricing.inputPerMillionUsd / 1_000_000;
  const cachedRate = (pricing.cachedInputPerMillionUsd ?? pricing.inputPerMillionUsd) / 1_000_000;
  const outputRate = pricing.outputPerMillionUsd / 1_000_000;

  const totalUsd =
    uncachedInput * inputRate +
    cachedTokens * cachedRate +
    usage.outputTokens * outputRate;

  return {
    estimatedUsd: Number(totalUsd.toFixed(6)),
    isEstimated: true,
    note: pricing.sourceNote,
  };
}
