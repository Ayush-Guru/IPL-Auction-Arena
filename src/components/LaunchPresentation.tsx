import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties } from 'react';
import { playSetupCue } from '../lib/setup-audio';
import { useModalFocus } from './useModalFocus';

const PHASES = {
  lights: 'Stadium lights on',
  rise: 'Arena ready',
  open: 'Let the bidding begin',
};

/** The same stadium sequence is used for local and hosted launches. */
export function LaunchPresentation({ count, muted, onCancel, opening = false }: {
  count: number; muted: boolean; onCancel?: () => void; opening?: boolean;
}) {
  const dialog = useModalFocus(() => onCancel?.());
  const phase = count > 2 ? 'lights' : count === 2 ? 'rise' : 'open';
  useEffect(() => {
    if (!muted) playSetupCue(count === 1 ? 'launch' : 'countdown');
  }, [count, muted]);

  return createPortal(
    <div className={`launch-countdown launch-arena phase--${phase}`} role="dialog" aria-modal="true" aria-label="Auction countdown" ref={dialog} tabIndex={-1}>
      <div className="launch-stadium" aria-hidden="true">
        <div className="launch-stands" />
        <div className="launch-light-bank bank-left" /><div className="launch-light-bank bank-right" />
        <div className="launch-beam beam-left" /><div className="launch-beam beam-right" />
        <div className="launch-floor"><div className="launch-floor-grid" /><div className="launch-floor-ring" /></div>
        <div className="launch-sparks">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{
          '--spark-x': `${8 + (i * 37) % 85}%`, '--spark-y': `${12 + (i * 23) % 67}%`,
          '--spark-delay': `${-(i % 7) * .31}s`,
        } as CSSProperties} />)}</div>
      </div>
      <div className="launch-arena-brand" aria-hidden="true"><i /> IPL AUCTION ARENA <i /></div>
      <div className="launch-hero">
        <div className="launch-display" aria-hidden="true">
          <div className="launch-trophy-wrap"><div className="launch-trophy-halo" /><img src="/images/start-trophy.png" alt="" /></div>
          <div className="launch-podium"><i /><i /><i /></div>
        </div>
        <div className="countdown-content">
          <small>{opening ? 'Opening auction' : PHASES[phase]}</small>
          <div className="launch-count-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle className="ring-track" cx="60" cy="60" r="54" />
              <circle className="ring-progress" cx="60" cy="60" r="54" strokeDasharray="339.3" strokeDashoffset={339.3 * (1 - Math.min(5, Math.max(0, count)) / 5)} />
            </svg>
            <strong key={opening ? 'go' : count} aria-live="polite" aria-atomic="true">{opening ? 'GO' : count}</strong>
          </div>
          <span>AUCTION STARTING</span>
          <div className="launch-count-steps" aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <i key={i} className={i < count ? 'is-lit' : ''} />)}</div>
        </div>
      </div>
      {onCancel && <button type="button" onClick={onCancel}>Cancel countdown</button>}
    </div>, document.body,
  );
}
