import React from 'react';
import { OctagonAlert, Play, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { TranslationStrings } from '../i18n/translations';

export type MotionPreference = 'auto' | 'full' | 'reduced' | 'off';

export interface SystemHealthDto {
  version: string;
  platform: string;
  arch: string;
  portableMode: boolean;
  haskaHome: string;
  storageBackend: string;
  vaultBackend: string;
  browserDetected: boolean;
  desktopCapabilities?: {
    canScreenshot: boolean;
    canInputControl: boolean;
    screenshotTool: string | null;
    inputTool: string | null;
  };
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  motionPreference: MotionPreference;
  onChangeMotionPreference: (pref: MotionPreference) => void;
  onReplayIntro: () => void;
  onEmergencyStop: () => Promise<void>;
  health: SystemHealthDto | null;
  t: TranslationStrings;
}

export function SettingsModal({
  open,
  onClose,
  motionPreference,
  onChangeMotionPreference,
  onReplayIntro,
  onEmergencyStop,
  health,
  t,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.settingsAbout}>
      <div className="modal-panel" style={{ maxWidth: 660 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} />
            <strong>{t.settingsAbout}</strong>
          </div>
          <button className="btn btn-sm btn-ghost" type="button" onClick={onClose} aria-label={t.close}>
            <X size={16} />
          </button>
        </div>

        <div className="form-grid">
          <div className="notice-box">
            <div style={{ fontWeight: 600, marginBottom: 8 }}>{t.motionSection}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div className="segmented" role="group" aria-label={t.motionSection}>
                {(['auto', 'full', 'reduced', 'off'] as MotionPreference[]).map((pref) => (
                  <button
                    key={pref}
                    type="button"
                    className={motionPreference === pref ? 'active' : ''}
                    onClick={() => onChangeMotionPreference(pref)}
                  >
                    {t.motionOptions[pref]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onReplayIntro();
                }}
              >
                <Play size={13} />
                {t.replayIntro}
              </button>
            </div>
          </div>

          <div className="notice-box err">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <OctagonAlert size={15} />
                  {t.emergencyStop}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {t.emergencyStopDesc}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={async () => {
                  await onEmergencyStop();
                  onClose();
                }}
              >
                {t.emergencyStop}
              </button>
            </div>
          </div>

          <div className="notice-box">
            <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={15} />
              {t.runtimeDiagnostics}
            </div>
            {health ? (
              <div className="diag-grid mono">
                <span>Version</span>
                <span>HASKA Agent v{health.version}</span>
                <span>Platform</span>
                <span>
                  {health.platform} ({health.arch})
                </span>
                <span>Edition</span>
                <span>{health.portableMode ? t.portableEdition : t.installedEdition}</span>
                <span>Data Directory</span>
                <span style={{ wordBreak: 'break-all' }}>{health.haskaHome}</span>
                <span>Credential Vault</span>
                <span>{health.vaultBackend}</span>
                <span>Session Storage</span>
                <span>{health.storageBackend}</span>
                <span>Browser CDP</span>
                <span>{health.browserDetected ? 'Detected' : 'Not detected'}</span>
                <span>Desktop CUA</span>
                <span>
                  {health.desktopCapabilities?.canInputControl
                    ? `${health.desktopCapabilities.screenshotTool} / ${health.desktopCapabilities.inputTool}`
                    : 'Unavailable (headless)'}
                </span>
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)' }}>Loading diagnostics...</div>
            )}
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
            <span>HASKA Agent — Your Models. Your Tools. Your Control.</span>
            <span>Apache-2.0 · HASKA Company</span>
          </div>
        </div>
      </div>
    </div>
  );
}
