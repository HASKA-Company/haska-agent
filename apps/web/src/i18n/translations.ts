export type UiLang = 'en' | 'ar';

export interface TranslationStrings {
  appName: string;
  tagline: string;
  signatureTagline: string;
  newSession: string;
  sessions: string;
  searchSessions: string;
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
  emergencyStop: string;
  emergencyStopDesc: string;
  returnSafeMode: string;
  fullAccessBanner: string;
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
  settingsAbout: string;
  motionSection: string;
  replayIntro: string;
  skipIntro: string;
  runtimeDiagnostics: string;
  portableEdition: string;
  installedEdition: string;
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
  activityThinking: string;
  activityRunning: string;
  activityApproval: string;
  activityStreaming: string;
  initStages: Record<'connecting' | 'providers' | 'sessions' | 'ready', string>;
  motionOptions: Record<'auto' | 'full' | 'reduced' | 'off', string>;
  modes: Record<string, { label: string; desc: string }>;
  profiles: Record<string, string>;
  efforts: Record<string, string>;
}

export const TRANSLATIONS: Record<UiLang, TranslationStrings> = {
  en: {
    appName: 'HASKA Agent',
    tagline: 'Your Models. Your Tools. Your Control.',
    signatureTagline: 'Your Models. Your Tools. Your Control.',
    newSession: 'New Session',
    sessions: 'Sessions',
    searchSessions: 'Filter sessions...',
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
    replaceKey: 'Replace API Key',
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
    emergencyStop: 'Emergency Stop',
    emergencyStopDesc: 'Immediately aborts all active turns, stops background tasks, closes browser sessions, and reverts permissions to safe Workspace mode.',
    returnSafeMode: 'Return to Workspace',
    fullAccessBanner: 'Full Access active (OS user privileges — no silent elevation). Destructive operations still require confirmation.',
    composerPlaceholder: 'Describe a task — code, files, PowerShell/terminal commands, research, browser automation, or analysis...',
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
    settingsAbout: 'Settings & About',
    motionSection: 'Startup Motion (HASKA SIGNAL)',
    replayIntro: 'Replay Intro',
    skipIntro: 'Skip',
    runtimeDiagnostics: 'Runtime & Security Diagnostics',
    portableEdition: 'Portable Edition',
    installedEdition: 'Installed Edition',
    mcpServers: 'MCP Servers',
    skills: 'Skills (SKILL.md)',
    auditLog: 'Security Audit Log',
    close: 'Close',
    deleteSession: 'Delete',
    quickStartTitle: 'Your Models. Your Tools. Your Control.',
    quickStartSubtitle: 'Select your API provider, add your key, verify the connection, and start executing real tasks immediately.',
    step1: '1. Choose Provider (MiraiAPI, MWAPI, Anthropic, OpenAI, Ollama, or Custom)',
    step2: '2. Paste API key & run live connection test + model discovery',
    step3: '3. Select model, reasoning effort & permissions, then run tasks',
    activityThinking: 'Reasoning...',
    activityRunning: 'Executing tool',
    activityApproval: 'Awaiting your approval',
    activityStreaming: 'Responding...',
    initStages: {
      connecting: 'Connecting to local engine...',
      providers: 'Loading providers & credential vault...',
      sessions: 'Restoring workspace sessions...',
      ready: 'Workspace ready',
    },
    motionOptions: {
      auto: 'Auto (OS)',
      full: 'Full',
      reduced: 'Reduced',
      off: 'Off',
    },
    modes: {
      read_only: { label: 'Read Only', desc: 'Inspect files & analyze without modifications.' },
      plan: { label: 'Plan Mode', desc: 'Research and create structured execution plans only.' },
      workspace: { label: 'Workspace', desc: 'Least-privilege default: asks approval before edits or commands.' },
      auto_approve: { label: 'Auto Approve', desc: 'Auto-runs safe workspace edits & commands; confirms destructive ops.' },
      full_access: { label: 'Full Access', desc: 'Broad access within OS user account (no silent elevation).' },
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
    tagline: 'نماذجك. أدواتك. تحكمك الكامل.',
    signatureTagline: 'Your Models. Your Tools. Your Control.',
    newSession: 'جلسة جديدة',
    sessions: 'الجلسات',
    searchSessions: 'تصفية الجلسات...',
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
    emergencyStop: 'إيقاف طارئ',
    emergencyStopDesc: 'يوقف فورًا جميع الجلسات النشطة والمهام الخلفية والمتصفح ويعيد الصلاحيات إلى وضع مساحة العمل الآمن.',
    returnSafeMode: 'العودة للوضع الآمن',
    fullAccessBanner: 'وضع الوصول الكامل مفعّل (ضمن صلاحيات حساب النظام فقط دون رفع امتيازات). العمليات الحساسة ما زالت تتطلب تأكيدك.',
    composerPlaceholder: 'اكتب المهمة المطلوبة — برمجة، إدارة ملفات، أوامر PowerShell/التيرمنال، أتمتة المتصفح، تحليل بيانات...',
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
    extensions: 'MCP والمهارات والسجل',
    settingsAbout: 'الإعدادات وحول التطبيق',
    motionSection: 'حركة البداية (HASKA SIGNAL)',
    replayIntro: 'إعادة عرض المقدمة',
    skipIntro: 'تخطي',
    runtimeDiagnostics: 'تشخيص البيئة والأمان',
    portableEdition: 'الإصدار المحمول (Portable)',
    installedEdition: 'الإصدار المثبّت',
    mcpServers: 'خوادم MCP',
    skills: 'المهارات (SKILL.md)',
    auditLog: 'سجل التدقيق الأمني',
    close: 'إغلاق',
    deleteSession: 'حذف',
    quickStartTitle: 'نماذجك. أدواتك. تحكمك الكامل.',
    quickStartSubtitle: 'اختر مزود API، أدخل مفتاحك، اختبر الاتصال، وابدأ تنفيذ المهام الحقيقية فورًا.',
    step1: '١. اختر المزود (MiraiAPI أو MWAPI أو Anthropic أو OpenAI أو Ollama أو مخصص)',
    step2: '٢. أدخل مفتاح API واضغط اختبار الاتصال لاكتشاف النماذج',
    step3: '٣. اختر النموذج ومستوى التفكير والصلاحيات وابدأ التنفيذ',
    activityThinking: 'جارٍ التفكير...',
    activityRunning: 'جارٍ تنفيذ الأداة',
    activityApproval: 'بانتظار موافقتك',
    activityStreaming: 'جارٍ صياغة الرد...',
    initStages: {
      connecting: 'جارٍ الاتصال بالمحرك المحلي...',
      providers: 'جارٍ تحميل المزودين وخزينة المفاتيح...',
      sessions: 'جارٍ استعادة جلسات العمل...',
      ready: 'مساحة العمل جاهزة',
    },
    motionOptions: {
      auto: 'تلقائي (النظام)',
      full: 'كامل',
      reduced: 'مخفّف',
      off: 'إيقاف',
    },
    modes: {
      read_only: { label: 'قراءة فقط', desc: 'فحص الملفات والتحليل دون أي تعديلات.' },
      plan: { label: 'وضع التخطيط', desc: 'البحث وإعداد خطة تنفيذ منظمة فقط دون تعديل.' },
      workspace: { label: 'مساحة العمل', desc: 'الوضع الافتراضي الآمن: يطلب موافقتك قبل التعديل أو تنفيذ الأوامر.' },
      auto_approve: { label: 'موافقة تلقائية', desc: 'تنفيذ تلقائي آمن داخل مساحة العمل مع تأكيد العمليات الحساسة.' },
      full_access: { label: 'وصول كامل', desc: 'وصول موسّع ضمن صلاحيات مستخدم النظام فقط دون رفع امتيازات تلقائي.' },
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
