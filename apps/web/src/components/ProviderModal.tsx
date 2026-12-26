import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { TranslationStrings, UiLang } from '../i18n/translations';

export interface ProviderTemplateDto {
  id: string;
  name: string;
  descriptionEn: string;
  descriptionAr: string;
  defaultBaseUrl: string;
  protocolBaseUrls?: Record<string, string>;
  defaultProtocol: string;
  supportedProtocols: string[];
  authHeader: string;
  protocolAuthHeaders?: Record<string, string>;
  requiresApiKey: boolean;
  privacyNoticeEn: string;
  privacyNoticeAr: string;
  isLocal: boolean;
  defaultModels: Array<{ id: string; name: string; protocol?: string }>;
}

export interface ProviderItemDto {
  id: string;
  templateId: string;
  name: string;
  baseUrl: string;
  protocol: string;
  authHeader: string;
  requiresApiKey: boolean;
  defaultModel: string;
  isLocal?: boolean;
  hasApiKey: boolean;
  template: ProviderTemplateDto | null;
}

interface ProviderModalProps {
  open: boolean;
  onClose: () => void;
  providers: ProviderItemDto[];
  templates: ProviderTemplateDto[];
  initialProviderId: string;
  lang: UiLang;
  t: TranslationStrings;
  onSaved: (providerId: string, modelId: string, protocol: string) => Promise<void>;
}

export function ProviderModal({
  open,
  onClose,
  providers,
  templates,
  initialProviderId,
  lang,
  t,
  onSaved,
}: ProviderModalProps) {
  const [selectedId, setSelectedId] = useState(initialProviderId || 'miraiapi');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [protocol, setProtocol] = useState('openai-chat');
  const [authHeader, setAuthHeader] = useState('bearer');
  const [modelId, setModelId] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<Array<{ id: string; name: string }>>([]);
  const [testFeedback, setTestFeedback] = useState<{
    ok: boolean;
    message: string;
    actionHint?: string;
    latencyMs?: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const prov = providers.find((p) => p.id === selectedId);
    const tmpl = templates.find((x) => x.id === (prov?.templateId || selectedId));
    setBaseUrl(prov?.baseUrl || tmpl?.defaultBaseUrl || '');
    setProtocol(prov?.protocol || tmpl?.defaultProtocol || 'openai-chat');
    setAuthHeader(prov?.authHeader || tmpl?.authHeader || 'bearer');
    setModelId(prov?.defaultModel || tmpl?.defaultModels[0]?.id || '');
    setDiscoveredModels(tmpl?.defaultModels ?? []);
    setApiKey('');
    setTestFeedback(null);
  }, [open, selectedId, providers, templates]);

  if (!open) return null;

  const activeProvider = providers.find((p) => p.id === selectedId);
  const activeTemplate = templates.find((x) => x.id === (activeProvider?.templateId || selectedId));
  const requiresKey = activeProvider?.requiresApiKey ?? activeTemplate?.requiresApiKey ?? true;

  const handleProtocolChange = (nextProto: string) => {
    setProtocol(nextProto);
    if (activeTemplate?.protocolBaseUrls?.[nextProto]) {
      setBaseUrl(activeTemplate.protocolBaseUrls[nextProto]!);
    }
    if (activeTemplate?.protocolAuthHeaders?.[nextProto]) {
      setAuthHeader(activeTemplate.protocolAuthHeaders[nextProto]!);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        latencyMs: number;
        message: string;
        actionHint?: string;
        discoveredModels: Array<{ id: string; name: string }>;
      }>(`/api/providers/${selectedId}/test`, {
        method: 'POST',
        body: JSON.stringify({
          templateId: activeTemplate?.id ?? 'custom',
          name: activeProvider?.name ?? activeTemplate?.name ?? selectedId,
          baseUrl,
          protocol,
          authHeader,
          requiresApiKey: requiresKey,
          isLocal: activeTemplate?.isLocal ?? false,
          apiKey: apiKey.trim() || undefined,
        }),
      });
      setTestFeedback({
        ok: res.ok,
        message: res.message,
        actionHint: res.actionHint,
        latencyMs: res.latencyMs,
      });
      if (res.discoveredModels.length > 0) {
        setDiscoveredModels(res.discoveredModels);
        if (!modelId || !res.discoveredModels.some((m) => m.id === modelId)) {
          setModelId(res.discoveredModels[0]!.id);
        }
      }
    } catch (err) {
      setTestFeedback({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch(`/api/providers/${selectedId}`, {
        method: 'PUT',
        body: JSON.stringify({
          templateId: activeTemplate?.id ?? 'custom',
          name: activeProvider?.name ?? activeTemplate?.name ?? selectedId,
          baseUrl: baseUrl.trim(),
          protocol,
          authHeader,
          requiresApiKey: requiresKey,
          defaultModel: modelId.trim(),
          isLocal: activeTemplate?.isLocal ?? false,
          apiKey: apiKey.trim() || undefined,
          setAsActive: true,
        }),
      });
      await onSaved(selectedId, modelId.trim(), protocol);
      onClose();
    } catch (err) {
      setTestFeedback({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.apiKeys}>
      <div className="modal-panel">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={18} />
            <strong>{t.apiKeys}</strong>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm" type="button" onClick={() => setAdvanced((v) => !v)}>
              <SlidersHorizontal size={14} />
              {advanced ? t.simpleMode : t.advancedMode}
            </button>
            <button className="btn btn-sm btn-ghost" type="button" onClick={onClose} aria-label={t.close}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="form-grid">
          <div className="provider-pills">
            {templates.map((tmpl) => {
              const item = providers.find((p) => p.id === tmpl.id);
              const isSelected = selectedId === tmpl.id;
              return (
                <button
                  key={tmpl.id}
                  type="button"
                  className={`provider-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => setSelectedId(tmpl.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <strong style={{ fontSize: 13 }}>{tmpl.name}</strong>
                    <span className={`status-dot ${!tmpl.requiresApiKey || item?.hasApiKey ? 'ok' : 'missing'}`} />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                    {!tmpl.requiresApiKey ? t.localNoKey : item?.hasApiKey ? t.keyConfigured : t.keyMissing}
                  </div>
                </button>
              );
            })}
          </div>

          {activeTemplate && (
            <div className="notice-box">
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{activeTemplate.name}</div>
              <div style={{ color: 'var(--text-secondary)' }}>
                {lang === 'ar' ? activeTemplate.descriptionAr : activeTemplate.descriptionEn}
              </div>
            </div>
          )}

          {requiresKey && (
            <label className="field-label">
              <span>{activeProvider?.hasApiKey ? t.replaceKey : t.setupProvider}</span>
              <input
                className="field-input mono"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={activeProvider?.hasApiKey ? '•••••••••••••••• (leave empty to keep current)' : t.enterApiKey}
                autoComplete="off"
              />
            </label>
          )}

          {activeTemplate && activeTemplate.supportedProtocols.length > 1 && (
            <label className="field-label">
              <span>{t.protocol}</span>
              <select
                className="field-input"
                value={protocol}
                onChange={(e) => handleProtocolChange(e.target.value)}
              >
                {activeTemplate.supportedProtocols.map((proto) => (
                  <option key={proto} value={proto}>
                    {proto}
                  </option>
                ))}
              </select>
            </label>
          )}

          {advanced && (
            <>
              <label className="field-label">
                <span>{t.baseUrl}</span>
                <input
                  className="field-input mono"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.example.com/v1"
                />
              </label>

              <label className="field-label">
                <span>{t.authHeader}</span>
                <select className="field-input" value={authHeader} onChange={(e) => setAuthHeader(e.target.value)}>
                  <option value="bearer">Authorization: Bearer</option>
                  <option value="x-api-key">x-api-key</option>
                  <option value="none">None (Local)</option>
                </select>
              </label>
            </>
          )}

          <label className="field-label">
            <span>{t.customModelId}</span>
            <input
              className="field-input mono"
              list="haska-discovered-models"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              placeholder="claude-sonnet-4-6 / gpt-5.2"
            />
            <datalist id="haska-discovered-models">
              {discoveredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </datalist>
          </label>

          {testFeedback && (
            <div className={`notice-box ${testFeedback.ok ? 'ok' : 'err'}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                {testFeedback.ok ? <CheckCircle2 size={15} /> : <ShieldAlert size={15} />}
                <span>
                  {testFeedback.message}
                  {testFeedback.latencyMs !== undefined ? ` (${testFeedback.latencyMs}ms)` : ''}
                </span>
              </div>
              {testFeedback.actionHint && (
                <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-secondary)' }}>
                  {testFeedback.actionHint}
                </div>
              )}
            </div>
          )}

          {activeTemplate && (
            <div className="notice-box" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              <strong>{t.privacyNotice}:</strong>{' '}
              {lang === 'ar' ? activeTemplate.privacyNoticeAr : activeTemplate.privacyNoticeEn}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
            <button className="btn" type="button" onClick={handleTest} disabled={testing}>
              <RefreshCw size={14} />
              {testing ? t.testing : t.testConnection}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-ghost" type="button" onClick={onClose}>
                {t.close}
              </button>
              <button className="btn btn-primary" type="button" onClick={handleSave} disabled={saving || !baseUrl.trim()}>
                {t.saveAndUse}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
