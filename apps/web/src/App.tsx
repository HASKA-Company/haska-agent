import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  FolderOpen,
  Globe,
  KeyRound,
  Moon,
  OctagonAlert,
  Plus,
  Send,
  Settings,
  Shield,
  Sliders,
  Square,
  Sun,
  Trash2,
  Wrench,
} from 'lucide-react';
import { apiFetch, streamSessionTurn } from './api';
import { ExtensionsModal } from './components/ExtensionsModal';
import { HaskaLogo } from './components/HaskaLogo';
import { ProviderModal, type ProviderItemDto, type ProviderTemplateDto } from './components/ProviderModal';
import {
  SettingsModal,
  type MotionPreference,
  type SystemHealthDto,
} from './components/SettingsModal';
import { SignalIntro, type InitStage } from './components/SignalIntro';
import { TRANSLATIONS, type UiLang } from './i18n/translations';

interface ContentPartDto {
  type: 'text' | 'thinking' | 'tool_call' | 'tool_result' | 'image';
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  arguments?: Record<string, unknown>;
  toolCallId?: string;
  toolName?: string;
  content?: string;
  isError?: boolean;
}

interface SessionDto {
  id: string;
  title: string;
  workspaceRoot: string;
  providerId: string;
  modelId: string;
  protocol: string;
  reasoningEffort: 'low' | 'medium' | 'high' | 'max';
  performanceProfile: 'fast' | 'standard' | 'deep';
  permissionMode: 'read_only' | 'plan' | 'workspace' | 'auto_approve' | 'full_access';
  language: UiLang;
  messages: Array<{ id: string; role: string; parts: ContentPartDto[]; createdAt: string }>;
  plan: Array<{ id: string; title: string; status: string }>;
  usage: {
    inputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    hasUnknownCostTurns: boolean;
    turnCount: number;
  };
}

interface CapabilitiesDto {
  reasoningMode: string;
  supportedEfforts: Array<'low' | 'medium' | 'high' | 'max'>;
  maxContextTokens: number;
  maxOutputTokens: number;
}

interface PendingApprovalDto {
  id: string;
  toolName: string;
  riskCategory: string;
  reason: string;
  arguments: Record<string, unknown>;
  isDestructive: boolean;
}

interface LiveToolCard {
  toolCallId: string;
  toolName: string;
  riskCategory: string;
  arguments: Record<string, unknown>;
  output?: string;
  isError?: boolean;
  durationMs?: number;
  injectionWarning?: string;
}

interface ActionableBanner {
  code?: string;
  message: string;
  actionHint?: string;
  requiresKeyReplacement?: boolean;
}

const EFFORTS: Array<'low' | 'medium' | 'high' | 'max'> = ['low', 'medium', 'high', 'max'];

function readOsReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function App() {
  const [lang, setLang] = useState<UiLang>('en');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [motionPreference, setMotionPreference] = useState<MotionPreference>('auto');
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => readOsReducedMotion());
  const [introVisible, setIntroVisible] = useState<boolean>(true);
  const [introVariant, setIntroVariant] = useState<'first-run' | 'returning' | 'replay'>(() => {
    try {
      return window.localStorage.getItem('haska_intro_seen') === '1' ? 'returning' : 'first-run';
    } catch {
      return 'first-run';
    }
  });
  const [initStage, setInitStage] = useState<InitStage>('connecting');
  const [health, setHealth] = useState<SystemHealthDto | null>(null);

  const [providers, setProviders] = useState<ProviderItemDto[]>([]);
  const [templates, setTemplates] = useState<ProviderTemplateDto[]>([]);
  const [sessions, setSessions] = useState<
    Array<{ id: string; title: string; providerId: string; modelId: string; updatedAt: string }>
  >([]);
  const [sessionFilter, setSessionFilter] = useState('');
  const [session, setSession] = useState<SessionDto | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitiesDto | null>(null);
  const [contextRatio, setContextRatio] = useState(0);
  const [inputText, setInputText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveText, setLiveText] = useState('');
  const [liveThinking, setLiveThinking] = useState('');
  const [liveTools, setLiveTools] = useState<LiveToolCard[]>([]);
  const [banner, setBanner] = useState<ActionableBanner | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalDto | null>(null);
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const t = TRANSLATIONS[lang];

  const effectiveReducedMotion =
    motionPreference === 'reduced' || (motionPreference === 'auto' && osReducedMotion);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-motion', effectiveReducedMotion ? 'reduced' : 'full');
  }, [effectiveReducedMotion]);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: effectiveReducedMotion ? 'auto' : 'smooth' });
  }, [session?.messages.length, liveText, liveTools.length, pendingApproval, effectiveReducedMotion]);

  const refreshMetadata = async () => {
    const [provRes, sessRes] = await Promise.all([
      apiFetch<{ providers: ProviderItemDto[]; templates: ProviderTemplateDto[] }>('/api/providers'),
      apiFetch<{ sessions: typeof sessions }>('/api/sessions'),
    ]);
    setProviders(provRes.providers);
    setTemplates(provRes.templates);
    setSessions(sessRes.sessions);
    return { providers: provRes.providers, sessions: sessRes.sessions };
  };

  const loadSessionById = async (id: string) => {
    const res = await apiFetch<{ session: SessionDto; capabilities: CapabilitiesDto }>(`/api/sessions/${id}`);
    setSession(res.session);
    setCapabilities(res.capabilities);
    setLang(res.session.language === 'ar' ? 'ar' : 'en');
  };

  const createNewSession = async (workspaceOverride?: string) => {
    const res = await apiFetch<{ session: SessionDto; capabilities: CapabilitiesDto }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        workspaceRoot: workspaceOverride || session?.workspaceRoot,
        language: lang,
      }),
    });
    setSession(res.session);
    setCapabilities(res.capabilities);
    await refreshMetadata();
  };

  useEffect(() => {
    void (async () => {
      try {
        setInitStage('connecting');
        const healthRes = await apiFetch<SystemHealthDto>('/api/health');
        setHealth(healthRes);

        setInitStage('providers');
        const cfgRes = await apiFetch<{
          config: {
            language: UiLang;
            theme: 'light' | 'dark' | 'system';
            motionPreference?: MotionPreference;
            introCompleted?: boolean;
          };
        }>('/api/config');

        if (cfgRes.config.language === 'ar' || cfgRes.config.language === 'en') {
          setLang(cfgRes.config.language);
        }
        if (cfgRes.config.theme === 'light' || cfgRes.config.theme === 'dark') {
          setTheme(cfgRes.config.theme);
        }
        if (cfgRes.config.motionPreference) {
          setMotionPreference(cfgRes.config.motionPreference);
          if (cfgRes.config.motionPreference === 'off') {
            setIntroVisible(false);
          }
        }
        if (cfgRes.config.introCompleted) {
          setIntroVariant('returning');
        }

        setInitStage('sessions');
        const { sessions: list } = await refreshMetadata();
        if (list.length > 0) {
          await loadSessionById(list[0]!.id);
        } else {
          await createNewSession();
        }
        setInitStage('ready');
      } catch (err) {
        setInitStage('ready');
        setBanner({ message: err instanceof Error ? err.message : String(err) });
      }
    })();
  }, []);

  const handleIntroComplete = () => {
    setIntroVisible(false);
    try {
      window.localStorage.setItem('haska_intro_seen', '1');
    } catch {
      // Ignore storage errors.
    }
    void apiFetch('/api/config', {
      method: 'PATCH',
      body: JSON.stringify({ introCompleted: true }),
    }).catch(() => {});
  };

  const handleChangeMotionPreference = (pref: MotionPreference) => {
    setMotionPreference(pref);
    void apiFetch('/api/config', {
      method: 'PATCH',
      body: JSON.stringify({ motionPreference: pref }),
    }).catch(() => {});
  };

  const patchSession = async (patch: Partial<SessionDto>) => {
    if (!session) return;
    const res = await apiFetch<{ session: SessionDto; capabilities: CapabilitiesDto }>(`/api/sessions/${session.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setSession(res.session);
    setCapabilities(res.capabilities);
    await refreshMetadata();
  };

  const handlePickWorkspace = async () => {
    if (window.haskaDesktop?.pickWorkspaceFolder) {
      const folder = await window.haskaDesktop.pickWorkspaceFolder();
      if (folder) await patchSession({ workspaceRoot: folder });
      return;
    }
    const next = window.prompt(t.workspace, session?.workspaceRoot || '');
    if (next && next.trim()) {
      await patchSession({ workspaceRoot: next.trim() });
    }
  };

  const handleSend = async () => {
    if (!session || !inputText.trim() || streaming) return;
    const prompt = inputText.trim();
    setInputText('');
    setStreaming(true);
    setLiveText('');
    setLiveThinking('');
    setLiveTools([]);
    setBanner(null);
    setPendingApproval(null);

    setSession((prev) =>
      prev
        ? {
            ...prev,
            messages: [
              ...prev.messages,
              {
                id: `local_${Date.now()}`,
                role: 'user',
                parts: [{ type: 'text', text: prompt }],
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : prev,
    );

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      await streamSessionTurn(
        session.id,
        prompt,
        (ev) => {
          const type = String(ev.type || '');
          if (type === 'text_delta') {
            setLiveText((prev) => prev + String(ev.text ?? ''));
          } else if (type === 'thinking_delta') {
            setLiveThinking((prev) => prev + String(ev.text ?? ''));
          } else if (type === 'tool_call_start') {
            setLiveTools((prev) => [
              ...prev,
              {
                toolCallId: String(ev.toolCallId),
                toolName: String(ev.toolName),
                riskCategory: String(ev.riskCategory ?? ''),
                arguments: (ev.arguments as Record<string, unknown>) ?? {},
              },
            ]);
          } else if (type === 'tool_approval_required') {
            setPendingApproval(ev.request as PendingApprovalDto);
          } else if (type === 'tool_result') {
            setPendingApproval(null);
            setLiveTools((prev) =>
              prev.map((tc) =>
                tc.toolCallId === String(ev.toolCallId)
                  ? {
                      ...tc,
                      output: String(ev.output ?? ''),
                      isError: Boolean(ev.isError),
                      durationMs: Number(ev.durationMs ?? 0),
                      injectionWarning: typeof ev.injectionWarning === 'string' ? ev.injectionWarning : undefined,
                    }
                  : tc,
              ),
            );
          } else if (type === 'plan_updated') {
            const plan = Array.isArray(ev.plan) ? (ev.plan as SessionDto['plan']) : [];
            setSession((prev) => (prev ? { ...prev, plan } : prev));
          } else if (type === 'usage') {
            const ctx = ev.context as { utilizationRatio?: number } | undefined;
            if (ctx?.utilizationRatio !== undefined) {
              setContextRatio(ctx.utilizationRatio);
            }
          } else if (type === 'warning') {
            setBanner({ code: String(ev.code || ''), message: String(ev.message ?? '') });
          } else if (type === 'error') {
            setBanner({
              code: String(ev.code || 'error'),
              message: String(ev.message ?? ''),
              actionHint: typeof ev.actionHint === 'string' ? ev.actionHint : undefined,
              requiresKeyReplacement: Boolean(ev.requiresKeyReplacement),
            });
          }
        },
        ctrl.signal,
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setBanner({ message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      setLiveText('');
      setLiveThinking('');
      setLiveTools([]);
      setPendingApproval(null);
      if (session) {
        await loadSessionById(session.id).catch(() => {});
        await refreshMetadata().catch(() => {});
      }
    }
  };

  const handleStop = async () => {
    abortRef.current?.abort();
    if (session) {
      await apiFetch(`/api/sessions/${session.id}/cancel`, { method: 'POST' }).catch(() => {});
    }
  };

  const handleEmergencyStop = async () => {
    abortRef.current?.abort();
    setPendingApproval(null);
    await apiFetch('/api/emergency-stop', {
      method: 'POST',
      body: JSON.stringify({ sessionId: session?.id, revertToSafeMode: true }),
    }).catch(() => {});
    if (session) {
      await loadSessionById(session.id).catch(() => {});
    }
    setBanner({ message: `${t.emergencyStop}: ${t.returnSafeMode}` });
  };

  const handleApproval = async (decision: 'allow_once' | 'allow_session' | 'deny') => {
    if (!pendingApproval) return;
    const id = pendingApproval.id;
    setPendingApproval(null);
    await apiFetch(`/api/approvals/${id}`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
  };

  const handleCompact = async () => {
    if (!session) return;
    await apiFetch(`/api/sessions/${session.id}/compact`, { method: 'POST' });
    setBanner(null);
    await loadSessionById(session.id);
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await apiFetch(`/api/sessions/${id}`, { method: 'DELETE' });
    const { sessions: next } = await refreshMetadata();
    if (session?.id === id) {
      if (next.length > 0) await loadSessionById(next[0]!.id);
      else await createNewSession();
    }
  };

  const activeProvider = providers.find((p) => p.id === session?.providerId);
  const needsKey = Boolean(activeProvider?.requiresApiKey && !activeProvider?.hasApiKey);
  const supportedEfforts = capabilities?.supportedEfforts ?? [];

  const filteredSessions = useMemo(() => {
    const q = sessionFilter.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.providerId.toLowerCase().includes(q) ||
        s.modelId.toLowerCase().includes(q),
    );
  }, [sessions, sessionFilter]);

  const activeRunningTool = liveTools.find((tc) => tc.durationMs === undefined);
  const activityLabel = pendingApproval
    ? t.activityApproval
    : activeRunningTool
      ? `${t.activityRunning}: ${activeRunningTool.toolName}`
      : liveThinking && !liveText
        ? t.activityThinking
        : t.activityStreaming;

  return (
    <>
      {introVisible && (
        <SignalIntro
          variant={introVariant}
          reducedMotion={effectiveReducedMotion}
          initStage={initStage}
          lang={lang}
          t={t}
          onComplete={handleIntroComplete}
        />
      )}

      <div className="haska-shell">
        <aside className="haska-sidebar">
          <div className="brand-header">
            <div className="brand-identity">
              <HaskaLogo size={32} active={streaming} />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="brand-title">{t.appName}</span>
                  {health?.portableMode && <span className="portable-badge">Portable</span>}
                </div>
                <div className="brand-subtitle">{t.tagline}</div>
              </div>
            </div>
          </div>

          <div className="sidebar-actions">
            <button className="btn btn-primary" type="button" onClick={() => void createNewSession()}>
              <Plus size={15} />
              {t.newSession}
            </button>
            <button className="btn" type="button" onClick={() => setProviderModalOpen(true)}>
              <KeyRound size={15} />
              {t.apiKeys}
              <span className={`status-dot ${needsKey ? 'missing' : 'ok'}`} />
            </button>
          </div>

          <div className="section-label">{t.sessions}</div>
          <input
            type="search"
            className="session-search"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            placeholder={t.searchSessions}
            aria-label={t.searchSessions}
          />
          <div className="sessions-list">
            {filteredSessions.length === 0 ? (
              <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--text-muted)' }}>{t.noSessions}</div>
            ) : (
              filteredSessions.map((s) => (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  className={`session-item ${session?.id === s.id ? 'active' : ''}`}
                  onClick={() => void loadSessionById(s.id)}
                  onKeyDown={(e) => e.key === 'Enter' && void loadSessionById(s.id)}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="session-item-title">{s.title}</div>
                    <div className="session-item-meta mono">
                      {s.providerId} · {s.modelId}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    aria-label={t.deleteSession}
                    onClick={(e) => void handleDeleteSession(s.id, e)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="sidebar-footer">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
              <span style={{ color: 'var(--text-muted)' }}>
                {t.contextUsage}: {Math.round(contextRatio * 100)}%
              </span>
              <button className="btn btn-sm btn-ghost" type="button" onClick={() => void handleCompact()}>
                {t.compactNow}
              </button>
            </div>
            <div className="meter-bar">
              <div
                className={`meter-fill ${contextRatio > 0.75 ? 'warn' : ''}`}
                style={{ width: `${Math.min(100, Math.round(contextRatio * 100))}%` }}
              />
            </div>
            {session && (
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{session.usage.totalTokens.toLocaleString()} tok</span>
                <span>
                  {t.estCost}: ${session.usage.estimatedCostUsd.toFixed(4)}
                  {session.usage.hasUnknownCostTurns ? '+' : ''}
                </span>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button className="btn btn-sm" type="button" onClick={() => setExtensionsOpen(true)}>
                <Sliders size={13} />
                MCP
              </button>
              <button className="btn btn-sm" type="button" onClick={() => setSettingsOpen(true)}>
                <Settings size={13} />
                {t.settingsAbout.split(' ')[0]}
              </button>
            </div>
          </div>
        </aside>

        <main className="haska-main">
          <header className="topbar">
            <div className="topbar-group">
              <button
                className="control-chip"
                type="button"
                onClick={() => void handlePickWorkspace()}
                title={session?.workspaceRoot}
              >
                <FolderOpen size={13} />
                <span
                  className="mono"
                  style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {session?.workspaceRoot || '...'}
                </span>
              </button>

              <div className="control-chip">
                <span className={`status-dot ${needsKey ? 'missing' : 'ok'}`} />
                <select
                  aria-label={t.provider}
                  value={session?.providerId || 'miraiapi'}
                  onChange={(e) => void patchSession({ providerId: e.target.value })}
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="control-chip">
                <span style={{ color: 'var(--text-muted)' }}>{t.model}:</span>
                <input
                  className="mono"
                  style={{ background: 'transparent', border: 'none', width: 155, fontSize: 12 }}
                  value={session?.modelId || ''}
                  onChange={(e) => setSession((prev) => (prev ? { ...prev, modelId: e.target.value } : prev))}
                  onBlur={() => session && void patchSession({ modelId: session.modelId })}
                />
              </div>

              <div
                className="segmented"
                title={supportedEfforts.length === 0 ? t.effortUnsupported : t.effort}
                aria-label={t.effort}
              >
                {EFFORTS.map((eff) => {
                  const supported = supportedEfforts.includes(eff);
                  return (
                    <button
                      key={eff}
                      type="button"
                      disabled={!supported}
                      className={session?.reasoningEffort === eff && supported ? 'active' : ''}
                      onClick={() => void patchSession({ reasoningEffort: eff })}
                    >
                      {t.efforts[eff]}
                    </button>
                  );
                })}
              </div>

              <div className="control-chip">
                <select
                  aria-label={t.profile}
                  value={session?.performanceProfile || 'standard'}
                  onChange={(e) =>
                    void patchSession({
                      performanceProfile: e.target.value as SessionDto['performanceProfile'],
                    })
                  }
                >
                  <option value="fast">{t.profiles.fast}</option>
                  <option value="standard">{t.profiles.standard}</option>
                  <option value="deep">{t.profiles.deep}</option>
                </select>
              </div>

              <div className={`control-chip mode-${session?.permissionMode || 'workspace'}`}>
                <Shield size={13} />
                <select
                  aria-label={t.mode}
                  value={session?.permissionMode || 'workspace'}
                  onChange={(e) =>
                    void patchSession({
                      permissionMode: e.target.value as SessionDto['permissionMode'],
                    })
                  }
                >
                  {Object.entries(t.modes).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="topbar-group">
              {(streaming || session?.permissionMode === 'full_access') && (
                <button
                  className="btn btn-sm btn-danger"
                  type="button"
                  onClick={() => void handleEmergencyStop()}
                  title={t.emergencyStopDesc}
                >
                  <OctagonAlert size={13} />
                  {t.emergencyStop}
                </button>
              )}
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => {
                  const next: UiLang = lang === 'en' ? 'ar' : 'en';
                  setLang(next);
                  void patchSession({ language: next });
                }}
              >
                <Globe size={13} />
                {lang === 'en' ? 'العربية' : 'EN'}
              </button>
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => {
                  const next = theme === 'dark' ? 'light' : 'dark';
                  setTheme(next);
                  void apiFetch('/api/config', { method: 'PATCH', body: JSON.stringify({ theme: next }) }).catch(() => {});
                }}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>
          </header>

          {session?.permissionMode === 'full_access' && (
            <div className="full-access-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={14} />
                <span>{t.fullAccessBanner}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void patchSession({ permissionMode: 'workspace' })}
              >
                {t.returnSafeMode}
              </button>
            </div>
          )}

          {session && session.plan.length > 0 && (
            <div className="plan-strip">
              <strong style={{ fontSize: 12 }}>{t.executionPlan}:</strong>
              {session.plan.map((item) => (
                <span key={item.id} className="plan-pill">
                  <span>{item.status === 'done' ? '✓' : item.status === 'in_progress' ? '●' : '○'}</span>
                  <span>{item.title}</span>
                </span>
              ))}
            </div>
          )}

          <section className="workspace-stream">
            <div className="stream-container">
              {(!session || session.messages.length === 0) && !streaming && (
                <div className="empty-card msg-enter">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                    <HaskaLogo size={44} />
                    <div>
                      <h1 style={{ margin: 0 }}>{t.quickStartTitle}</h1>
                      <p style={{ color: 'var(--text-secondary)', margin: '4px 0 0' }}>{t.quickStartSubtitle}</p>
                    </div>
                  </div>
                  <div className="empty-steps">
                    <div>{t.step1}</div>
                    <div>{t.step2}</div>
                    <div>{t.step3}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {needsKey && (
                      <button className="btn btn-primary" type="button" onClick={() => setProviderModalOpen(true)}>
                        <KeyRound size={15} />
                        {t.setupProvider} ({activeProvider?.name})
                      </button>
                    )}
                    <button className="btn" type="button" onClick={() => setSettingsOpen(true)}>
                      <Settings size={14} />
                      {t.settingsAbout}
                    </button>
                  </div>
                </div>
              )}

              {session?.messages.map((msg) => {
                if (msg.role === 'tool') {
                  return (
                    <div key={msg.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {msg.parts.map((part, idx) => (
                        <div key={idx} className={`tool-card ${part.isError ? 'error' : ''}`}>
                          <div className="tool-card-header">
                            <span className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <Wrench size={13} />
                              <strong>{part.toolName}</strong>
                            </span>
                            <span>{part.isError ? 'ERROR' : 'OK'}</span>
                          </div>
                          <pre className="tool-output mono">{(part.content || '').slice(0, 1400)}</pre>
                        </div>
                      ))}
                    </div>
                  );
                }

                const thinkingParts = msg.parts.filter((p) => p.type === 'thinking' && p.thinking);
                const textParts = msg.parts.filter((p) => p.type === 'text' && p.text);
                const callParts = msg.parts.filter((p) => p.type === 'tool_call');

                return (
                  <article key={msg.id} className={`msg-card msg-enter ${msg.role}`}>
                    <div className="msg-role">
                      <span>{msg.role === 'user' ? 'User' : 'HASKA Agent'}</span>
                      <span className="mono">{msg.createdAt.slice(11, 19)}</span>
                    </div>
                    {thinkingParts.map((tp, idx) => (
                      <details key={idx} className="thinking-box">
                        <summary>{t.thinking}</summary>
                        <div className="msg-text" style={{ marginTop: 6 }}>
                          {tp.thinking}
                        </div>
                      </details>
                    ))}
                    {textParts.map((p, idx) => (
                      <div key={idx} className="msg-text">
                        {p.text}
                      </div>
                    ))}
                    {callParts.length > 0 && (
                      <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {callParts.map((c, idx) => (
                          <span key={idx} className="plan-pill mono">
                            <Wrench size={12} /> {c.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}

              {streaming && (
                <article className="msg-card assistant msg-enter">
                  <div className="msg-role" style={{ alignItems: 'center' }}>
                    <span className="activity-pill">
                      <span className="signal-stage-dot" />
                      <span>{activityLabel}</span>
                    </span>
                  </div>
                  {liveThinking && (
                    <details open className="thinking-box">
                      <summary>{t.thinking}</summary>
                      <div className="msg-text" style={{ marginTop: 6 }}>
                        {liveThinking}
                      </div>
                    </details>
                  )}
                  {liveText && <div className="msg-text">{liveText}</div>}
                  {liveTools.map((tc) => (
                    <div
                      key={tc.toolCallId}
                      className={`tool-card ${tc.isError ? 'error' : ''}`}
                      style={{ marginTop: 8 }}
                    >
                      <div className="tool-card-header">
                        <strong className="mono">
                          {tc.toolName} ({tc.riskCategory})
                        </strong>
                        <span>{tc.durationMs !== undefined ? `${tc.durationMs}ms` : 'running...'}</span>
                      </div>
                      <pre className="tool-output mono">{JSON.stringify(tc.arguments, null, 2)}</pre>
                      {tc.output && <pre className="tool-output mono">{tc.output.slice(0, 1200)}</pre>}
                      {tc.injectionWarning && (
                        <div style={{ color: 'var(--warning)', marginTop: 6 }}>{tc.injectionWarning}</div>
                      )}
                    </div>
                  ))}
                </article>
              )}

              {pendingApproval && (
                <div className={`approval-card msg-enter ${pendingApproval.isDestructive ? 'destructive' : ''}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                    <AlertTriangle size={16} />
                    <span>
                      {t.approvalRequired}: <code className="mono">{pendingApproval.toolName}</code>
                    </span>
                  </div>
                  <p style={{ margin: '6px 0' }}>{pendingApproval.reason}</p>
                  {pendingApproval.isDestructive && (
                    <p style={{ margin: '4px 0', fontWeight: 600 }}>{t.destructiveWarning}</p>
                  )}
                  <pre className="tool-output mono">{JSON.stringify(pendingApproval.arguments, null, 2)}</pre>
                  <div className="approval-actions">
                    <button className="btn btn-primary" type="button" onClick={() => void handleApproval('allow_once')}>
                      {t.allowOnce}
                    </button>
                    {!pendingApproval.isDestructive && (
                      <button className="btn" type="button" onClick={() => void handleApproval('allow_session')}>
                        {t.allowSession}
                      </button>
                    )}
                    <button className="btn btn-danger" type="button" onClick={() => void handleApproval('deny')}>
                      {t.deny}
                    </button>
                  </div>
                </div>
              )}

              {banner && (
                <div className="notice-box err error-action-banner msg-enter">
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontWeight: 600 }}>{banner.message}</div>
                    {banner.actionHint && (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {banner.actionHint}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {banner.requiresKeyReplacement && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setProviderModalOpen(true)}
                      >
                        <KeyRound size={13} />
                        {t.replaceKey}
                      </button>
                    )}
                    {banner.code === 'context_length_exceeded' && (
                      <button type="button" className="btn btn-sm" onClick={() => void handleCompact()}>
                        {t.compactNow}
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div ref={streamEndRef} />
            </div>
          </section>

          <footer className="composer-wrap">
            <div className="composer-box">
              <div className="composer-row">
                <textarea
                  className="composer-textarea"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={t.composerPlaceholder}
                  disabled={streaming}
                />
                {streaming ? (
                  <button
                    className="btn btn-danger"
                    type="button"
                    onClick={() => void handleStop()}
                    style={{ height: 52 }}
                  >
                    <Square size={15} />
                    {t.stop}
                  </button>
                ) : (
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!inputText.trim()}
                    style={{ height: 52 }}
                  >
                    <Send size={15} />
                    {t.send}
                  </button>
                )}
              </div>
              <div className="privacy-foot">
                <span>{t.directConnectionBanner}</span>
                <span>{session ? t.modes[session.permissionMode]?.desc : ''}</span>
              </div>
            </div>
          </footer>
        </main>

        <ProviderModal
          open={providerModalOpen}
          onClose={() => setProviderModalOpen(false)}
          providers={providers}
          templates={templates}
          initialProviderId={session?.providerId || 'miraiapi'}
          lang={lang}
          t={t}
          onSaved={async (providerId, modelId, protocol) => {
            setBanner(null);
            await refreshMetadata();
            if (session) {
              await patchSession({ providerId, modelId, protocol });
            }
          }}
        />

        <ExtensionsModal
          open={extensionsOpen}
          onClose={() => setExtensionsOpen(false)}
          workspaceRoot={session?.workspaceRoot || ''}
          t={t}
        />

        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          motionPreference={motionPreference}
          onChangeMotionPreference={handleChangeMotionPreference}
          onReplayIntro={() => {
            setIntroVariant('replay');
            setInitStage('ready');
            setIntroVisible(true);
          }}
          onEmergencyStop={handleEmergencyStop}
          health={health}
          t={t}
        />
      </div>
    </>
  );
}
