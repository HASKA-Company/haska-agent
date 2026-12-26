import React, { useEffect, useState } from 'react';
import { BookOpen, Plug, ShieldCheck, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { TranslationStrings } from '../i18n/translations';

interface ExtensionsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceRoot: string;
  t: TranslationStrings;
}

export function ExtensionsModal({ open, onClose, workspaceRoot, t }: ExtensionsModalProps) {
  const [tab, setTab] = useState<'mcp' | 'skills' | 'audit'>('mcp');
  const [mcpStatuses, setMcpStatuses] = useState<Array<{ id: string; name: string; transport: string; connected: boolean; toolCount: number; error?: string }>>([]);
  const [skills, setSkills] = useState<Array<{ name: string; description: string; source: string; filePath: string }>>([]);
  const [auditEntries, setAuditEntries] = useState<Array<{ timestamp: string; category: string; action: string; outcome: string }>>([]);

  useEffect(() => {
    if (!open) return;
    void apiFetch<{ statuses: typeof mcpStatuses }>('/api/mcp').then((r) => setMcpStatuses(r.statuses)).catch(() => {});
    void apiFetch<{ skills: typeof skills }>(`/api/skills?workspace=${encodeURIComponent(workspaceRoot)}`)
      .then((r) => setSkills(r.skills))
      .catch(() => {});
    void apiFetch<{ entries: typeof auditEntries }>('/api/audit?limit=60')
      .then((r) => setAuditEntries(r.entries.reverse()))
      .catch(() => {});
  }, [open, workspaceRoot]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.extensions}>
      <div className="modal-panel" style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <strong>{t.extensions}</strong>
          <button className="btn btn-sm btn-ghost" type="button" onClick={onClose} aria-label={t.close}>
            <X size={16} />
          </button>
        </div>

        <div className="segmented" style={{ marginBottom: 14 }}>
          <button type="button" className={tab === 'mcp' ? 'active' : ''} onClick={() => setTab('mcp')}>
            <Plug size={13} style={{ marginInlineEnd: 4 }} />
            {t.mcpServers}
          </button>
          <button type="button" className={tab === 'skills' ? 'active' : ''} onClick={() => setTab('skills')}>
            <BookOpen size={13} style={{ marginInlineEnd: 4 }} />
            {t.skills}
          </button>
          <button type="button" className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
            <ShieldCheck size={13} style={{ marginInlineEnd: 4 }} />
            {t.auditLog}
          </button>
        </div>

        {tab === 'mcp' && (
          <div className="form-grid">
            {mcpStatuses.length === 0 ? (
              <div className="notice-box">No MCP servers configured in $HASKA_HOME/config.json.</div>
            ) : (
              mcpStatuses.map((s) => (
                <div key={s.id} className="notice-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{s.name} ({s.transport})</strong>
                    <span>{s.connected ? `Connected (${s.toolCount} tools)` : s.error || 'Disconnected'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'skills' && (
          <div className="form-grid">
            {skills.length === 0 ? (
              <div className="notice-box">
                No skills discovered yet. Place folders containing <code className="mono">SKILL.md</code> in{' '}
                <code className="mono">.haska/skills/</code> or <code className="mono">.agents/skills/</code>.
              </div>
            ) : (
              skills.map((s) => (
                <div key={s.name} className="notice-box">
                  <strong>{s.name}</strong> <span style={{ color: 'var(--text-muted)' }}>({s.source})</span>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>{s.description}</div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="form-grid" style={{ maxHeight: 380, overflowY: 'auto' }}>
            {auditEntries.length === 0 ? (
              <div className="notice-box">No audit entries recorded yet.</div>
            ) : (
              auditEntries.map((e, idx) => (
                <div key={idx} className="notice-box mono" style={{ fontSize: 11 }}>
                  [{e.timestamp.slice(11, 19)}] [{e.category}] {e.action} → <strong>{e.outcome}</strong>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
