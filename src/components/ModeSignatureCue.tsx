import { useEffect, useRef, useState } from 'react';
import type { AuctionMode } from '../types';
import { playArenaCue } from '../lib/sound';

/** Brief feedback for confirmed actions. Cues never contain private bids. */
export function ModeSignatureCue({ mode, eventKey, label, muted, sound = true, celebrate = false }: {
  mode: AuctionMode;
  eventKey: string | null;
  label: string;
  muted: boolean;
  sound?: boolean;
  celebrate?: boolean;
}) {
  const seen = useRef<string | null>(null);
  const [visible, setVisible] = useState<string | null>(null);
  const latest = useRef({ muted, sound });
  latest.current = { muted, sound };
  useEffect(() => {
    if (!eventKey) { setVisible(null); return; }
    if (seen.current === eventKey) return;
    seen.current = eventKey;
    setVisible(eventKey);
    if (!latest.current.muted && latest.current.sound) playArenaCue(mode);
    const timer = window.setTimeout(() => setVisible(null), 850);
    return () => window.clearTimeout(timer);
  }, [eventKey, mode]);

  if (!visible || visible !== eventKey) return null;
  return <div className={`signature-cue signature-cue--${mode} ${celebrate ? 'signature-celebration' : ''}`} key={visible} aria-hidden="true">
    <span className="signature-cue-icon"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {mode === 'open' && <g className="signature-impact"><path d="M12 49h40v6H12zM19 44h25l5 5H14zM23 14l9-8 18 17-9 9zM31 23l-17 18 5 5 18-18"/><path d="M46 37l7 4m-3-10 8 1"/></g>}
      {mode === 'sealed' && <><path d="M9 25l23-15 23 15v25H9z"/><g className="signature-envelope"><path d="M9 25l23 16 23-16M9 50l17-15m29 15L38 35"/><circle cx="32" cy="40" r="5"/></g></>}
      {mode === 'duel' && <><g className="signature-left"><path d="M6 14l19 4v32L6 46zM12 23l8 2m-8 6 8 2"/></g><g className="signature-right"><path d="M58 14l-19 4v32l19-4zM52 23l-8 2m8 6-8 2"/></g><path d="M34 13l-8 19h9l-6 19 13-25H32z"/></>}
      {mode === 'draft' && <><g className="signature-left"><rect x="7" y="14" width="19" height="34" rx="3"/><path d="M12 39h9"/></g><g className="signature-right"><rect x="38" y="14" width="19" height="34" rx="3"/><path d="M43 39h9"/></g><path d="M24 24h15l-5-5m6 19H25l5 5"/></>}
      {mode === 'roulette' && <><g className="signature-wheel"><circle cx="32" cy="34" r="22"/><circle cx="32" cy="34" r="6"/><path d="M32 12v16m0 12v16M10 34h16m12 0h16M16 18l12 12m8 8 12 12m0-32L36 30m-8 8L16 50"/></g><path d="M26 4h12l-6 12z" fill="currentColor"/></>}
    </svg></span><strong>{label}</strong><span className="signature-cue-line" />
  </div>;
}
