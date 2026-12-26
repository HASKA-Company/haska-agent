export type ProtocolType = 'anthropic-messages' | 'openai-chat' | 'openai-responses';

export type ReasoningEffort = 'low' | 'medium' | 'high' | 'max';

export type PerformanceProfile = 'fast' | 'standard' | 'deep';

export type PermissionMode =
  | 'read_only'
  | 'plan'
  | 'workspace'
  | 'auto_approve'
  | 'full_access';

export type Language = 'en' | 'ar';

export type AuthHeaderStyle = 'x-api-key' | 'bearer' | 'none';

export type ReasoningWireMode =
  | 'none'
  | 'anthropic_adaptive'
  | 'anthropic_budget'
  | 'openai_responses'
  | 'openai_chat';

export interface PricingEstimate {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedInputPerMillionUsd?: number;
  sourceNote: string;
}

export interface ModelCapabilities {
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  reasoningMode: ReasoningWireMode;
  supportedEfforts: ReasoningEffort[];
  maxContextTokens: number;
  maxOutputTokens: number;
  pricing: PricingEstimate | null;
}

export interface ModelInfo {
  id: string;
  name: string;
  providerId: string;
  protocol?: ProtocolType;
  discovered?: boolean;
  capabilities: ModelCapabilities;
}

export interface ProviderTemplate {
  id: string;
  name: string;
  descriptionEn: string;
  descriptionAr: string;
  defaultBaseUrl: string;
  protocolBaseUrls?: Partial<Record<ProtocolType, string>>;
  defaultProtocol: ProtocolType;
  supportedProtocols: ProtocolType[];
  authHeader: AuthHeaderStyle;
  protocolAuthHeaders?: Partial<Record<ProtocolType, AuthHeaderStyle>>;
  requiresApiKey: boolean;
  modelsEndpoint: string | null;
  supportsModelDiscovery: boolean;
  docsUrl: string;
  privacyNoticeEn: string;
  privacyNoticeAr: string;
  isLocal: boolean;
  defaultModels: Array<{ id: string; name: string; protocol?: ProtocolType }>;
}

export interface ProviderConfig {
  id: string;
  templateId: string;
  name: string;
  baseUrl: string;
  protocol: ProtocolType;
  authHeader: AuthHeaderStyle;
  requiresApiKey: boolean;
  defaultModel: string;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
  isLocal?: boolean;
}

export interface TextPart {
  type: 'text';
  text: string;
}

export interface ThinkingPart {
  type: 'thinking';
  thinking: string;
  signature?: string;
  /** Raw provider item preserved for OpenAI Responses reasoning round-tripping */
  rawItem?: Record<string, unknown>;
}

export interface ToolCallPart {
  type: 'tool_call';
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  rawArguments?: string;
}

export interface ToolResultPart {
  type: 'tool_result';
  toolCallId: string;
  toolName: string;
  content: string;
  isError?: boolean;
}

export interface ImagePart {
  type: 'image';
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  base64Data: string;
}

export type ContentPart =
  | TextPart
  | ThinkingPart
  | ToolCallPart
  | ToolResultPart
  | ImagePart;

export interface CanonicalMessage {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  parts: ContentPart[];
  createdAt: string;
  providerId?: string;
  modelId?: string;
  usage?: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  totalTokens: number;
}

export interface CostEstimate {
  estimatedUsd: number | null;
  isEstimated: true;
  note: string;
}

export interface ToolJsonSchema {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
}

export type ToolRiskCategory =
  | 'read'
  | 'write'
  | 'destructive'
  | 'shell'
  | 'network'
  | 'browser'
  | 'desktop'
  | 'mcp'
  | 'subagent'
  | 'plan';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: ToolJsonSchema;
  riskCategory: ToolRiskCategory;
  untrustedOutput?: boolean;
}

export interface PlanItem {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
  notes?: string;
}

export interface SessionUsageSummary {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  hasUnknownCostTurns: boolean;
  turnCount: number;
}

export interface SessionState {
  id: string;
  title: string;
  workspaceRoot: string;
  providerId: string;
  modelId: string;
  protocol: ProtocolType;
  reasoningEffort: ReasoningEffort;
  performanceProfile: PerformanceProfile;
  permissionMode: PermissionMode;
  language: Language;
  messages: CanonicalMessage[];
  plan: PlanItem[];
  compactedSummary?: string;
  usage: SessionUsageSummary;
  createdAt: string;
  updatedAt: string;
}

export type ApprovalDecision = 'allow_once' | 'allow_session' | 'deny';

export interface ApprovalRequest {
  id: string;
  toolName: string;
  riskCategory: ToolRiskCategory;
  reason: string;
  arguments: Record<string, unknown>;
  isDestructive: boolean;
  targetPaths?: string[];
}

export type ApprovalHandler = (req: ApprovalRequest) => Promise<ApprovalDecision>;

export interface ContextUsageInfo {
  estimatedUsedTokens: number;
  maxContextTokens: number;
  utilizationRatio: number;
  compactionRecommended: boolean;
}

export type AgentEvent =
  | {
      type: 'turn_start';
      sessionId: string;
      turnId: string;
      providerId: string;
      modelId: string;
      protocol: ProtocolType;
      reasoningEffortApplied: ReasoningEffort | null;
      profile: PerformanceProfile;
    }
  | { type: 'text_delta'; text: string }
  | { type: 'thinking_delta'; text: string }
  | {
      type: 'tool_call_start';
      toolCallId: string;
      toolName: string;
      arguments: Record<string, unknown>;
      riskCategory: ToolRiskCategory;
    }
  | { type: 'tool_approval_required'; request: ApprovalRequest }
  | {
      type: 'tool_result';
      toolCallId: string;
      toolName: string;
      output: string;
      isError: boolean;
      durationMs: number;
      injectionWarning?: string;
    }
  | { type: 'plan_updated'; plan: PlanItem[] }
  | { type: 'usage'; usage: TokenUsage; cost: CostEstimate; context: ContextUsageInfo }
  | { type: 'compaction'; beforeMessages: number; afterMessages: number; summaryChars: number }
  | { type: 'subagent_event'; subagentId: string; role: string; event: AgentEvent }
  | { type: 'warning'; code: string; message: string }
  | {
      type: 'error';
      code: string;
      message: string;
      retryable?: boolean;
      requiresKeyReplacement?: boolean;
      actionHint?: string;
    }
  | { type: 'cancelled'; reason: string }
  | {
      type: 'turn_end';
      sessionId: string;
      turnId: string;
      stopReason: 'completed' | 'max_steps' | 'cancelled' | 'error';
      assistantMessage: CanonicalMessage;
    };

export interface McpServerConfig {
  id: string;
  name: string;
  enabled: boolean;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}

export interface SkillMetadata {
  name: string;
  description: string;
  filePath: string;
  source: 'workspace' | 'user';
}

export interface SkillDocument extends SkillMetadata {
  content: string;
}

export interface NetworkPolicyConfig {
  allowLocalhost: boolean;
  allowedDomains: string[];
  blockedDomains: string[];
}

export interface HaskaConfig {
  version: 1;
  activeProviderId: string;
  activeModelId: string;
  reasoningEffort: ReasoningEffort;
  performanceProfile: PerformanceProfile;
  permissionMode: PermissionMode;
  language: Language;
  theme: 'light' | 'dark' | 'system';
  motionPreference?: 'auto' | 'full' | 'reduced' | 'off';
  introCompleted?: boolean;
  providers: Record<string, ProviderConfig>;
  mcpServers: McpServerConfig[];
  networkPolicy: NetworkPolicyConfig;
  tokenBudgetPerTurn?: number;
}

export interface AuditEntry {
  timestamp: string;
  sessionId?: string;
  category: 'provider' | 'tool' | 'permission' | 'security' | 'session' | 'mcp' | 'system';
  action: string;
  outcome: 'allowed' | 'denied' | 'error' | 'info' | 'warning';
  details: Record<string, unknown>;
}
