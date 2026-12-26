import React, { useEffect, useRef, useState } from 'react';
import type { TranslationStrings, UiLang } from '../i18n/translations';

export type InitStage = 'connecting' | 'providers' | 'sessions' | 'ready';

interface SignalIntroProps {
  variant: 'first-run' | 'returning' | 'replay';
  reducedMotion: boolean;
  initStage: InitStage;
  lang: UiLang;
  t: TranslationStrings;
  onComplete: () => void;
}

export function SignalIntro({
  variant,
  reducedMotion,
  initStage,
  lang,
  t,
  onComplete,
}: SignalIntroProps) {
  const [exiting, setExiting] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const minDurationMs = reducedMotion ? 450 : variant === 'returning' ? 900 : 2550;

  useEffect(() => {
    const timer = window.setTimeout(() => setMinElapsed(true), minDurationMs);
    return () => window.clearTimeout(timer);
  }, [minDurationMs]);

  // Trigger exit transition once both minimum choreography and real initialization complete.
  useEffect(() => {
    if (minElapsed && initStage === 'ready' && !exiting) {
      setExiting(true);
    }
  }, [minElapsed, initStage, exiting]);

  // Dedicated exit timer effect — never cancels itself when `exiting` transitions to true.
  useEffect(() => {
    if (!exiting) return undefined;
    const doneTimer = window.setTimeout(
      () => onCompleteRef.current(),
      reducedMotion ? 160 : 380,
    );
    return () => window.clearTimeout(doneTimer);
  }, [exiting, reducedMotion]);

  const handleSkip = () => {
    if (exiting) {
      onCompleteRef.current();
      return;
    }
    setExiting(true);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const stageLabel = t.initStages[initStage] ?? t.initStages.connecting;

  return (
    <div
      className={`signal-overlay ${variant === 'returning' ? 'returning' : ''} ${exiting ? 'exiting' : ''}`}
      data-testid="haska-signal-intro"
      data-variant={variant}
      role="status"
      aria-live="polite"
      aria-label="HASKA Agent Startup"
    >
      <div className="signal-grid" aria-hidden="true" />

      <div className="signal-stage">
        <div className="signal-svg-wrap">
          <svg
            className="signal-svg"
            viewBox="0 0 148 148"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <line
              x1="14"
              y1="38"
              x2="48"
              y2="46"
              stroke="var(--accent)"
              strokeOpacity="0.45"
              strokeWidth="1.4"
              className="signal-trace"
              style={{ ['--dash' as string]: '45', ['--delay' as string]: '0.32s' }}
            />
            <line
              x1="134"
              y1="38"
              x2="100"
              y2="46"
              stroke="var(--accent)"
              strokeOpacity="0.45"
              strokeWidth="1.4"
              className="signal-trace"
              style={{ ['--dash' as string]: '45', ['--delay' as string]: '0.38s' }}
            />
            <line
              x1="14"
              y1="110"
              x2="48"
              y2="102"
              stroke="var(--accent)"
              strokeOpacity="0.45"
              strokeWidth="1.4"
              className="signal-trace"
              style={{ ['--dash' as string]: '45', ['--delay' as string]: '0.44s' }}
            />
            <line
              x1="134"
              y1="110"
              x2="100"
              y2="102"
              stroke="var(--accent)"
              strokeOpacity="0.45"
              strokeWidth="1.4"
              className="signal-trace"
              style={{ ['--dash' as string]: '45', ['--delay' as string]: '0.5s' }}
            />

            <polygon
              points="43,16 105,16 132,43 132,105 105,132 43,132 16,105 16,43"
              stroke="var(--accent)"
              strokeWidth="1.5"
              className="signal-lock-ring"
            />

            <polygon
              points="43,16 105,16 132,43 132,105 105,132 43,132 16,105 16,43"
              fill="var(--accent)"
              fillOpacity="0.08"
              stroke="var(--accent)"
              strokeWidth="3"
              className="signal-frame"
              style={{ ['--dash' as string]: '340' }}
            />

            <path
              d="M48 44V104"
              stroke="var(--accent)"
              strokeWidth="6.5"
              strokeLinecap="round"
              className="signal-trace"
              style={{ ['--dash' as string]: '66', ['--delay' as string]: '0.72s' }}
            />
            <path
              d="M100 44V104"
              stroke="var(--accent)"
              strokeWidth="6.5"
              strokeLinecap="round"
              className="signal-trace"
              style={{ ['--dash' as string]: '66', ['--delay' as string]: '0.78s' }}
            />
            <path
              d="M48 74H100"
              stroke="var(--accent-hover)"
              strokeWidth="6.5"
              strokeLinecap="round"
              className="signal-trace"
              style={{ ['--dash' as string]: '58', ['--delay' as string]: '0.92s' }}
            />
            <path
              d="M48 44H62M86 104H100"
              stroke="var(--accent)"
              strokeWidth="6.5"
              strokeLinecap="round"
              className="signal-trace"
              style={{ ['--dash' as string]: '40', ['--delay' as string]: '0.98s' }}
            />

            <circle cx="14" cy="38" r="2.6" fill="var(--accent)" className="signal-node" style={{ ['--delay' as string]: '0.16s' }} />
            <circle cx="134" cy="38" r="2.6" fill="var(--accent)" className="signal-node" style={{ ['--delay' as string]: '0.22s' }} />
            <circle cx="14" cy="110" r="2.6" fill="var(--accent)" className="signal-node" style={{ ['--delay' as string]: '0.28s' }} />
            <circle cx="134" cy="110" r="2.6" fill="var(--accent)" className="signal-node" style={{ ['--delay' as string]: '0.34s' }} />

            <circle cx="48" cy="44" r="4.2" fill="var(--text-primary)" className="signal-node" style={{ ['--delay' as string]: '0.52s' }} />
            <circle cx="100" cy="44" r="4.2" fill="var(--text-primary)" className="signal-node" style={{ ['--delay' as string]: '0.58s' }} />
            <circle cx="48" cy="104" r="4.2" fill="var(--text-primary)" className="signal-node" style={{ ['--delay' as string]: '0.64s' }} />
            <circle cx="100" cy="104" r="4.2" fill="var(--text-primary)" className="signal-node" style={{ ['--delay' as string]: '0.70s' }} />
            <circle cx="74" cy="74" r="5" fill="var(--accent-hover)" className="signal-node-core" />
          </svg>
        </div>

        <h1 className="signal-wordmark">
          <span>HASKA</span> <span className="signal-wordmark-accent">AGENT</span>
        </h1>
        <p className="signal-tagline">Your Models. Your Tools. Your Control.</p>
        {lang === 'ar' && (
          <p className="signal-tagline-sub">نماذجك. أدواتك. تحكمك الكامل.</p>
        )}
      </div>

      <div className="signal-status-bar">
        <div className="signal-stage-pill">
          <span className={`signal-stage-dot ${initStage === 'ready' ? 'ready' : ''}`} />
          <span>{stageLabel}</span>
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={handleSkip}
          data-testid="signal-skip-btn"
        >
          {t.skipIntro} (Esc)
        </button>
      </div>
    </div>
  );
}
