import type { PerformanceProfile, ReasoningEffort } from '../types/index.js';

export interface ProfileSettings {
  id: PerformanceProfile;
  labelEn: string;
  labelAr: string;
  maxStepsPerTurn: number;
  maxOutputTokens: number;
  recommendedEffort: ReasoningEffort;
  compactionThresholdRatio: number;
  maxSubagentSteps: number;
}

export const PERFORMANCE_PROFILES: Record<PerformanceProfile, ProfileSettings> = {
  fast: {
    id: 'fast',
    labelEn: 'Fast',
    labelAr: 'سريع',
    maxStepsPerTurn: 12,
    maxOutputTokens: 4_096,
    recommendedEffort: 'low',
    compactionThresholdRatio: 0.72,
    maxSubagentSteps: 5,
  },
  standard: {
    id: 'standard',
    labelEn: 'Standard',
    labelAr: 'متوازن',
    maxStepsPerTurn: 28,
    maxOutputTokens: 8_192,
    recommendedEffort: 'medium',
    compactionThresholdRatio: 0.78,
    maxSubagentSteps: 10,
  },
  deep: {
    id: 'deep',
    labelEn: 'Deep',
    labelAr: 'عميق',
    maxStepsPerTurn: 60,
    maxOutputTokens: 16_384,
    recommendedEffort: 'high',
    compactionThresholdRatio: 0.84,
    maxSubagentSteps: 18,
  },
};

export function getProfileSettings(profile: PerformanceProfile): ProfileSettings {
  return PERFORMANCE_PROFILES[profile] ?? PERFORMANCE_PROFILES.standard;
}
