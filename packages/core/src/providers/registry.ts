import type {
  AuthHeaderStyle,
  ProviderConfig,
  ProviderTemplate,
  ProtocolType,
} from '../types/index.js';

export const PROVIDER_TEMPLATES: Record<string, ProviderTemplate> = {
  miraiapi: {
    id: 'miraiapi',
    name: 'MiraiAPI',
    descriptionEn:
      'Multi-model API relay supporting OpenAI-compatible and Anthropic-compatible routes depending on your active package.',
    descriptionAr:
      'بوابة API متعددة النماذج تدعم المسارات المتوافقة مع OpenAI وAnthropic بحسب الباقة المفعلة لديك.',
    defaultBaseUrl: 'https://api.miraiapi.com/v1',
    protocolBaseUrls: {
      'openai-chat': 'https://api.miraiapi.com/v1',
      'openai-responses': 'https://api.miraiapi.com/v1',
      'anthropic-messages': 'https://api.miraiapi.com',
    },
    defaultProtocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
    authHeader: 'bearer',
    protocolAuthHeaders: {
      'openai-chat': 'bearer',
      'openai-responses': 'bearer',
      'anthropic-messages': 'x-api-key',
    },
    requiresApiKey: true,
    modelsEndpoint: '/models',
    supportsModelDiscovery: true,
    docsUrl: 'https://miraiapi.com/usage/',
    privacyNoticeEn:
      'Requests connect directly from your machine to MiraiAPI (api.miraiapi.com) and are governed by MiraiAPI terms and privacy policy.',
    privacyNoticeAr:
      'تتصل الطلبات مباشرة من جهازك إلى خوادم MiraiAPI (api.miraiapi.com) وتخضع لشروط وسياسة خصوصية MiraiAPI.',
    isLocal: false,
    defaultModels: [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Package Dependent)', protocol: 'anthropic-messages' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6 (Package Dependent)', protocol: 'anthropic-messages' },
      { id: 'gpt-5.2', name: 'GPT-5.2 (Package Dependent)', protocol: 'openai-chat' },
      { id: 'gpt-4.1', name: 'GPT-4.1 (Package Dependent)', protocol: 'openai-chat' },
    ],
  },

  mwapi: {
    id: 'mwapi',
    name: 'MWAPI',
    descriptionEn:
      'Unified multi-model routing gateway supporting Anthropic Messages (/v1/messages) and OpenAI-compatible endpoints.',
    descriptionAr:
      'بوابة توجيه موحدة للنماذج المتعددة تدعم بروتوكول Anthropic Messages (/v1/messages) ونقاط OpenAI المتوافقة.',
    defaultBaseUrl: 'https://api.mwapi.dev',
    protocolBaseUrls: {
      'anthropic-messages': 'https://api.mwapi.dev',
      'openai-chat': 'https://api.mwapi.dev/v1',
      'openai-responses': 'https://api.mwapi.dev/v1',
    },
    defaultProtocol: 'anthropic-messages',
    supportedProtocols: ['anthropic-messages', 'openai-chat', 'openai-responses'],
    authHeader: 'bearer',
    protocolAuthHeaders: {
      'anthropic-messages': 'bearer',
      'openai-chat': 'bearer',
      'openai-responses': 'bearer',
    },
    requiresApiKey: true,
    modelsEndpoint: '/v1/models',
    supportsModelDiscovery: true,
    docsUrl: 'https://mwapi.dev',
    privacyNoticeEn:
      'Requests connect directly from your machine to MWAPI (api.mwapi.dev) and are governed by MWAPI terms and privacy policy.',
    privacyNoticeAr:
      'تتصل الطلبات مباشرة من جهازك إلى خوادم MWAPI (api.mwapi.dev) وتخضع لشروط وسياسة خصوصية MWAPI.',
    isLocal: false,
    defaultModels: [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Package Dependent)', protocol: 'anthropic-messages' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6 (Package Dependent)', protocol: 'anthropic-messages' },
      { id: 'gpt-5.2', name: 'GPT-5.2 (Package Dependent)', protocol: 'openai-chat' },
      { id: 'gpt-4o', name: 'GPT-4o (Package Dependent)', protocol: 'openai-chat' },
    ],
  },

  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    descriptionEn: 'Official Anthropic Messages API with adaptive/extended thinking and native tool use.',
    descriptionAr: 'واجهة Anthropic Messages الرسمية مع التفكير التكيفي والممتد واستدعاء الأدوات الأصلي.',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultProtocol: 'anthropic-messages',
    supportedProtocols: ['anthropic-messages'],
    authHeader: 'x-api-key',
    requiresApiKey: true,
    modelsEndpoint: '/v1/models',
    supportsModelDiscovery: true,
    docsUrl: 'https://docs.anthropic.com',
    privacyNoticeEn:
      'Requests connect directly from your machine to Anthropic (api.anthropic.com) under Anthropic API privacy terms.',
    privacyNoticeAr:
      'تتصل الطلبات مباشرة من جهازك إلى خوادم Anthropic (api.anthropic.com) وفق شروط خصوصية Anthropic API.',
    isLocal: false,
    defaultModels: [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5' },
      { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet' },
    ],
  },

  openai: {
    id: 'openai',
    name: 'OpenAI',
    descriptionEn: 'Official OpenAI Responses API & Chat Completions API with native reasoning effort controls.',
    descriptionAr: 'واجهة OpenAI Responses وChat Completions الرسمية مع التحكم الحقيقي بمستوى التفكير.',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultProtocol: 'openai-responses',
    supportedProtocols: ['openai-responses', 'openai-chat'],
    authHeader: 'bearer',
    requiresApiKey: true,
    modelsEndpoint: '/models',
    supportsModelDiscovery: true,
    docsUrl: 'https://platform.openai.com/docs',
    privacyNoticeEn:
      'Requests connect directly from your machine to OpenAI (api.openai.com) under OpenAI API privacy terms.',
    privacyNoticeAr:
      'تتصل الطلبات مباشرة من جهازك إلى خوادم OpenAI (api.openai.com) وفق شروط خصوصية OpenAI API.',
    isLocal: false,
    defaultModels: [
      { id: 'gpt-5.2', name: 'GPT-5.2', protocol: 'openai-responses' },
      { id: 'gpt-5-mini', name: 'GPT-5 Mini', protocol: 'openai-responses' },
      { id: 'o3', name: 'o3', protocol: 'openai-responses' },
      { id: 'o4-mini', name: 'o4-mini', protocol: 'openai-responses' },
      { id: 'gpt-4.1', name: 'GPT-4.1', protocol: 'openai-chat' },
      { id: 'gpt-4o', name: 'GPT-4o', protocol: 'openai-chat' },
    ],
  },

  ollama: {
    id: 'ollama',
    name: 'Ollama (Local)',
    descriptionEn: 'Run open-weight models 100% locally via Ollama OpenAI-compatible API without sending data to the cloud.',
    descriptionAr: 'تشغيل النماذج المفتوحة محليًا بالكامل عبر Ollama دون إرسال بياناتك إلى أي خادم خارجي.',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    defaultProtocol: 'openai-chat',
    supportedProtocols: ['openai-chat'],
    authHeader: 'none',
    requiresApiKey: false,
    modelsEndpoint: '/models',
    supportsModelDiscovery: true,
    docsUrl: 'https://ollama.com/blog/openai-compatibility',
    privacyNoticeEn:
      'All prompts and code stay strictly on your local machine (127.0.0.1).',
    privacyNoticeAr:
      'تبقى جميع المحادثات والأكواد محليًا على جهازك بالكامل (127.0.0.1).',
    isLocal: true,
    defaultModels: [
      { id: 'qwen2.5-coder:14b', name: 'Qwen 2.5 Coder 14B (Local)' },
      { id: 'llama3.3:latest', name: 'Llama 3.3 (Local)' },
      { id: 'deepseek-r1:14b', name: 'DeepSeek R1 14B (Local)' },
    ],
  },

  custom: {
    id: 'custom',
    name: 'Custom Provider',
    descriptionEn: 'Connect any OpenAI-compatible, Responses-compatible, or Anthropic-compatible API endpoint or local server.',
    descriptionAr: 'اربط أي مزود متوافق مع OpenAI أو Responses أو Anthropic أو خادم محلي مخصص.',
    defaultBaseUrl: 'http://127.0.0.1:8000/v1',
    defaultProtocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses', 'anthropic-messages'],
    authHeader: 'bearer',
    protocolAuthHeaders: {
      'openai-chat': 'bearer',
      'openai-responses': 'bearer',
      'anthropic-messages': 'x-api-key',
    },
    requiresApiKey: true,
    modelsEndpoint: '/models',
    supportsModelDiscovery: true,
    docsUrl: 'https://github.com/HASKA-Company/haska-agent/blob/main/docs/providers.md',
    privacyNoticeEn:
      'Requests connect directly to the custom Base URL you configure. Verify the endpoint trust and privacy policy before sending sensitive data.',
    privacyNoticeAr:
      'تتصل الطلبات مباشرة بعنوان Base URL المخصص الذي تدخله. تحقق من موثوقية الخادم وسياسة خصوصيته قبل إرسال بيانات حساسة.',
    isLocal: false,
    defaultModels: [],
  },
};

export function listProviderTemplates(): ProviderTemplate[] {
  return Object.values(PROVIDER_TEMPLATES);
}

export function getProviderTemplate(templateId: string): ProviderTemplate | undefined {
  return PROVIDER_TEMPLATES[templateId];
}

export function createProviderConfigFromTemplate(
  templateId: string,
  overrides?: Partial<ProviderConfig>,
): ProviderConfig {
  const template = PROVIDER_TEMPLATES[templateId] ?? PROVIDER_TEMPLATES.custom!;
  const protocol: ProtocolType = overrides?.protocol ?? template.defaultProtocol;
  const baseUrl =
    overrides?.baseUrl ??
    template.protocolBaseUrls?.[protocol] ??
    template.defaultBaseUrl;
  const authHeader: AuthHeaderStyle =
    overrides?.authHeader ??
    template.protocolAuthHeaders?.[protocol] ??
    template.authHeader;

  return {
    id: overrides?.id ?? template.id,
    templateId: template.id,
    name: overrides?.name ?? template.name,
    baseUrl,
    protocol,
    authHeader,
    requiresApiKey: overrides?.requiresApiKey ?? template.requiresApiKey,
    defaultModel: overrides?.defaultModel ?? template.defaultModels[0]?.id ?? '',
    extraHeaders: overrides?.extraHeaders,
    timeoutMs: overrides?.timeoutMs ?? 120_000,
    isLocal: overrides?.isLocal ?? template.isLocal,
  };
}

export function buildDefaultProvidersMap(): Record<string, ProviderConfig> {
  const result: Record<string, ProviderConfig> = {};
  for (const template of Object.values(PROVIDER_TEMPLATES)) {
    result[template.id] = createProviderConfigFromTemplate(template.id);
  }
  return result;
}
