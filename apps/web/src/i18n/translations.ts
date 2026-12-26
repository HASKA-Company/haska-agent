export type UiLang = 'en' | 'ar';

export interface TranslationStrings {
  appName: string;
  tagline: string;
  newSession: string;
  sessions: string;
  noSessions: string;
  workspace: string;
  openFolder: string;
  provider: string;
  model: string;
  effort: string;
  effortUnsupported: string;
  profile: string;
  mode: string;
  apiKeys: string;
  setupProvider: string;
  replaceKey: string;
  keyConfigured: string;
  keyMissing: string;
  localNoKey: string;
  enterApiKey: string;
  testConnection: string;
  testing: string;
  saveAndUse: string;
  advancedMode: string;
  simpleMode: string;
  baseUrl: string;
  protocol: string;
  authHeader: string;
  customModelId: string;
  discoverModels: string;
  privacyNotice: string;
  directConnectionBanner: string;
  send: string;
  stop: string;
  composerPlaceholder: string;
  thinking: string;
  executionPlan: string;
  approvalRequired: string;
  destructiveWarning: string;
  allowOnce: string;
  allowSession: string;
  deny: string;
  contextUsage: string;
  compactNow: string;
  usageSummary: string;
  estCost: string;
  extensions: string;
  mcpServers: string;
  skills: string;
  auditLog: string;
  close: string;
  deleteSession: string;
  quickStartTitle: string;
  quickStartSubtitle: string;
  step1: string;
  step2: string;
  step3: string;
  modes: Record<string, { label: string; desc: string }>;
  profiles: Record<string, string>;
  efforts: Record<string, string>;
}

export const TRANSLATIONS: Record<UiLang, TranslationStrings> = {
  en: {
    appName: 'HASKA Agent',
    tagline: 'Autonomous Multi-Provider AI Workspace',
    newSession: 'New Session',
    sessions: 'Sessions',
    noSessions: 'No saved sessions yet.',
    workspace: 'Workspace',
    openFolder: 'Change Folder',
    provider: 'Provider',
    model: 'Model',
    effort: 'Reasoning',
    effortUnsupported: 'Reasoning effort is not supported by this model/protocol.',
    profile: 'Profile',
    mode: 'Permissions',
    apiKeys: 'Providers & API Keys',
    setupProvider: 'Configure API Key',
    replaceKey: 'Replace Key',
    keyConfigured: 'Key Stored',
    keyMissing: 'Key Needed',
    localNoKey: 'Local (No Key)',
    enterApiKey: 'Enter or replace API key (stored in local vault)',
    testConnection: 'Test Connection',
    testing: 'Testing...',
    saveAndUse: 'Save & Activate',
    advancedMode: 'Advanced Settings',
    simpleMode: 'Simple Mode',
    baseUrl: 'Base URL',
    protocol: 'API Protocol',
    authHeader: 'Auth Header',
    customModelId: 'Model ID',
    discoverModels: 'Refresh Models',
    privacyNotice: 'Privacy & Connection',
    directConnectionBanner: 'Direct connection from your device to your chosen API provider — never routed via HASKA servers.',
    send: 'Run',
    stop: 'Stop',
    composerPlaceholder: 'Describe a task — code, files, terminal commands, research, browser automation, or analysis...',
    thinking: 'Reasoning Trace',
    executionPlan: 'Execution Plan',
    approvalRequired: 'Action Approval Required',
    destructiveWarning: 'Irreversible or high-risk action. Review carefully before approving.',
    allowOnce: 'Allow Once',
    allowSession: 'Allow for Session',
    deny: 'Deny',
    contextUsage: 'Context Window',
    compactNow: 'Compact',
    usageSummary: 'Session Usage',
    estCost: 'Est. Cost',
    extensions: 'MCP, Skills & Audit',
    mcpServers: 'MCP Servers',
    skills: 'Skills (SKILL.md)',
    auditLog: 'Security Audit Log',
    close: 'Close',
    deleteSession: 'Delete',
    quickStartTitle: 'Ready to execute real tasks',
    quickStartSubtitle: 'Select your API provider, add your key, verify the connection, and start working immediately.',
    step1: '1. Choose Provider (MiraiAPI, MWAPI, Anthropic, OpenAI, Ollama, or Custom)',
    step2: '2. Paste API key & run live connection test',
    step3: '3. Select model, permissions & run tasks',
    modes: {
      read_only: { label: 'Read Only', desc: 'Inspect files & analyze without modifications.' },
      plan: { label: 'Plan Mode', desc: 'Research and create structured execution plans only.' },
      workspace: { label: 'Workspace', desc: 'Least-privilege default: asks approval before edits or commands.' },
      auto_approve: { label: 'Auto Approve', desc: 'Auto-runs safe workspace edits & commands; confirms destructive ops.' },
      full_access: { label: 'Full Access', desc: 'Enables cross-workspace, browser & desktop control within OS user privileges.' },
    },
    profiles: {
      fast: 'Fast',
      standard: 'Standard',
      deep: 'Deep',
    },
    efforts: {
      low: 'Low',
      medium: 'Medium',
      high: 'High',
      max: 'Max',
    },
  },
  ar: {
    appName: 'HASKA Agent',
    tagline: 'مساحة عمل ذكية مستقلة ومتعددة المزودين',
    newSession: 'جلسة جديدة',
    sessions: 'الجلسات',
    noSessions: 'لا توجد جلسات محفوظة بعد.',
    workspace: 'مجلد العمل',
    openFolder: 'تغيير المجلد',
    provider: 'المزود',
    model: 'النموذج',
    effort: 'مستوى التفكير',
    effortUnsupported: 'هذا النموذج أو البروتوكول لا يدعم التحكم في مستوى التفكير.',
    profile: 'الأداء',
    mode: 'الصلاحيات',
    apiKeys: 'المزودون ومفاتيح API',
    setupProvider: 'إعداد مفتاح API',
    replaceKey: 'استبدال المفتاح',
    keyConfigured: 'المفتاح محفوظ',
    keyMissing: 'يلزم مفتاح',
    localNoKey: 'محلي (بلا مفتاح)',
    enterApiKey: 'أدخل مفتاح API أو استبدل المفتاح المنتهي (يُحفظ مشفرًا محليًا)',
    testConnection: 'اختبار الاتصال',
    testing: 'جارٍ الاختبار...',
    saveAndUse: 'حفظ وتفعيل',
    advancedMode: 'الوضع المتقدم',
    simpleMode: 'الوضع البسيط',
    baseUrl: 'عنوان Base URL',
    protocol: 'بروتوكول API',
    authHeader: 'ترويسة المصادقة',
    customModelId: 'معرّف النموذج (Model ID)',
    discoverModels: 'تحديث النماذج',
    privacyNotice: 'الخصوصية والاتصال',
    directConnectionBanner: 'اتصال مباشر من جهازك إلى مزود API الذي تختاره — دون تمرير بياناتك عبر خوادم HASKA.',
    send: 'تنفيذ',
    stop: 'إيقاف',
    composerPlaceholder: 'اكتب المهمة المطلوبة — برمجة، إدارة ملفات، أوامر تيرمنال، أتمتة المتصفح، تحليل بيانات...',
    thinking: 'مسار التفكير',
    executionPlan: 'خطة التنفيذ',
    approvalRequired: 'مطلوب تأكيد العملية',
    destructiveWarning: 'عملية حساسة أو غير قابلة للتراجع. يرجى المراجعة الدقيقة قبل الموافقة.',
    allowOnce: 'سماح مرة واحدة',
    allowSession: 'سماح لهذه الجلسة',
    deny: 'رفض',
    contextUsage: 'استهلاك السياق',
    compactNow: 'ضغط السياق',
    usageSummary: 'الاستهلاك',
    estCost: 'التكلفة التقديرية',
    extensions: 'MCP والمهارات والسجل الأمني',
    mcpServers: 'خوادم MCP',
    skills: 'المهارات (SKILL.md)',
    auditLog: 'سجل التدقيق الأمني',
    close: 'إغلاق',
    deleteSession: 'حذف',
    quickStartTitle: 'جاهز لتنفيذ المهام الحقيقية',
    quickStartSubtitle: 'اختر مزود API، أدخل مفتاحك، اختبر الاتصال، وابدأ العمل فورًا.',
    step1: '١. اختر المزود (MiraiAPI أو MWAPI أو Anthropic أو OpenAI أو Ollama أو مخصص)',
    step2: '٢. أدخل مفتاح API واضغط اختبار الاتصال',
    step3: '٣. اختر النموذج ومستوى الصلاحيات وابدأ التنفيذ',
    modes: {
      read_only: { label: 'قراءة فقط', desc: 'فحص الملفات والتحليل دون أي تعديلات.' },
      plan: { label: 'وضع التخطيط', desc: 'البحث وإعداد خطة تنفيذ منظمة فقط دون تعديل.' },
      workspace: { label: 'مساحة العمل', desc: 'الوضع الافتراضي الآمن: يطلب موافقتك قبل التعديل أو تنفيذ الأوامر.' },
      auto_approve: { label: 'موافقة تلقائية', desc: 'تنفيذ تلقائي آمن داخل مساحة العمل مع تأكيد العمليات الحساسة.' },
      full_access: { label: 'وصول كامل', desc: 'يتيح التحكم الموسع بالمتصفح وسطح المكتب ضمن صلاحيات المستخدم فقط.' },
    },
    profiles: {
      fast: 'سريع',
      standard: 'متوازن',
      deep: 'عميق',
    },
    efforts: {
      low: 'منخفض',
      medium: 'متوسط',
      high: 'مرتفع',
      max: 'أقصى',
    },
  },
};
