import type { AuctionMode } from '../types';
import { useEffect, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

const SCENES: Record<AuctionMode, { title: string; cue: string }> = {
  open: { title: 'OPEN BID', cue: 'Live bidding' },
  sealed: { title: 'BLIND BID', cue: 'Sealed bids' },
  duel: { title: 'FACE OFF', cue: 'Head-to-head' },
  draft: { title: 'KEEP OR GIVE', cue: 'Card exchange' },
  roulette: { title: 'ROULETTE', cue: 'Wheel selection' },
};

export const MODE_TRANSITION_MS = 1500;

function SceneMark({ mode }: { mode: AuctionMode }) {
  return <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    {mode === 'open' && <><path d="m13 23 14-14 13 13-14 14zM28 33l18 18m-4 4 7-7M9 48h24v7H9z"/><path d="m20 16 13 13"/></>}
    {mode === 'sealed' && <><rect x="9" y="16" width="46" height="32" rx="4"/><path d="m11 19 21 17 21-17M11 46l15-14m27 14L38 32"/><circle cx="32" cy="36" r="4"/></>}
    {mode === 'duel' && <><path d="m13 12 28 28m-4 4 10-10m-8 12 10 8M51 12 23 40m4 4L17 34m8 12-10 8"/><path d="m13 12 3 11 7-7zm38 0-3 11-7-7z"/></>}
    {mode === 'draft' && <><path d="M10 23h38m-8-8 8 8-8 8M54 42H16m8-8-8 8 8 8"/><path d="M15 13v5m34 29v5"/></>}
    {mode === 'roulette' && <><circle cx="32" cy="32" r="23"/><circle cx="32" cy="32" r="6"/><path d="M32 9v17m0 12v17M9 32h17m12 0h17M16 16l12 12m8 8 12 12m0-32L36 28m-8 8L16 48"/></>}
  </svg>;
}

export function ModeSceneArt({ mode }: { mode: AuctionMode }) {
  return <div className={`mode-scene-art scene--${mode}`} aria-hidden="true">
    <div className="scene-floor" />
    <div className="scene-ring ring-one" /><div className="scene-ring ring-two" />
    {mode === 'open' && <div className="scene-particles">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--angle': `${i * 360 / 14}deg`, '--distance': `${70 + (i % 3) * 15}px`, '--particle-delay': `${(i % 4) * 18}ms` } as CSSProperties} />)}</div>}
    {mode === 'sealed' && <div className="scene-mist" />}
    {mode === 'duel' && <div className="scene-clash" />}
    {mode === 'draft' && <div className="scene-exchange-track" />}
    {mode === 'roulette' && <div className="scene-wheel-rim" />}
    <div className="scene-object"><div className="scene-object-face"><SceneMark mode={mode} /></div></div>
    {(mode === 'duel' || mode === 'draft') && <div className="scene-object scene-object-second"><div className="scene-object-face"><SceneMark mode={mode} /></div></div>}
  </div>;
}

export function ModeTransition({ mode, onSkip }: { mode: AuctionMode; onSkip: () => void }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onSkip(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onSkip]);
  return createPortal(<div className={`mode-transition scene--${mode}`} role="dialog" aria-label={`${SCENES[mode].title} introduction`} style={{ '--mode-transition-duration': `${MODE_TRANSITION_MS}ms` } as CSSProperties} onClick={onSkip}>
    <div className="mode-transition-content"><ModeSceneArt mode={mode} /><strong>{SCENES[mode].title}</strong><small>{SCENES[mode].cue}</small></div>
    <button type="button" className="mode-transition-skip" onClick={onSkip}>Skip intro →</button>
  </div>, document.body);
}
