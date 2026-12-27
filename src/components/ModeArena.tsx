import { useEffect, useId, useRef } from 'react';
import type { AuctionMode } from '../types';
import { playArenaCue } from '../lib/sound';

const COPY: Record<AuctionMode, { title: string; color: string }> = {
  open: { title: 'Live auction floor', color: '#f6b94d' },
  sealed: { title: 'Sealed vault', color: '#b493ff' },
  duel: { title: 'Face Off arena', color: '#69caff' },
  draft: { title: 'Keep or Give exchange', color: '#5ce0c4' },
  roulette: { title: 'Roulette chamber', color: '#f3cb68' },
};

/** A small, responsive stage. All artwork is drawn here, independent of player posters. */
export function ModeArena({ mode, phase, status, muted, active = false }: { mode: AuctionMode; phase: string; status: string; muted: boolean; active?: boolean }) {
  const id = useId().replace(/:/g, '');
  const previous = useRef(phase);
  useEffect(() => {
    if (previous.current !== phase && !muted) playArenaCue(mode);
    previous.current = phase;
  }, [mode, phase, muted]);
  const paint = (name: string) => `url(#${id}-${name})`;
  return <section className={`mode-arena mode-arena--${mode} ${active ? 'is-active' : ''}`} style={{ '--mode-color': COPY[mode].color } as React.CSSProperties} aria-label={COPY[mode].title}>
    <div className="mode-arena-art" key={phase} aria-hidden="true">
      <svg viewBox="0 0 360 156" focusable="false">
        <defs>
          <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff3c5"/><stop offset=".32" stopColor="currentColor"/><stop offset=".72" stopColor="#635784"/><stop offset="1" stopColor="#25263d"/></linearGradient>
          <linearGradient id={`${id}-dark`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#35415b"/><stop offset="1" stopColor="#101725"/></linearGradient>
          <radialGradient id={`${id}-glow`}><stop stopColor="currentColor" stopOpacity=".55"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
        </defs>
        <ellipse cx="180" cy="85" rx="162" ry="68" fill={paint('glow')}/>
        <g className="mode-arena-platform" fill="none" stroke="currentColor">
          <ellipse cx="180" cy="120" rx="139" ry="24" fill="#11182a" strokeOpacity=".5"/>
          <path d="M41 120v8c0 13 62 24 139 24s139-11 139-24v-8" fill={paint('dark')} strokeOpacity=".55"/>
          <ellipse cx="180" cy="119" rx="139" ry="23" strokeWidth="2"/>
          <ellipse className="mode-arena-orbit" cx="180" cy="119" rx="113" ry="16" strokeDasharray="13 8 2 8" strokeWidth="2"/>
        </g>
        {mode === 'open' && <g className="mode-arena-object">
          <path d="M132 102l48-18 48 18-48 18z" fill={paint('metal')} stroke="currentColor"/>
          <path d="M132 102v10l48 19 48-19v-10l-48 18z" fill={paint('dark')} stroke="currentColor"/>
          <g className="mode-arena-hammer" transform="rotate(-22 180 70)"><path d="M175 66h9v36h-9z" fill={paint('metal')}/><path d="M150 50l12-5 38 5 9 9-12 15-38-5-9-10z" fill={paint('metal')} stroke="#fff0bc"/><path d="M160 49l-2 19m39-17-2 22" stroke="#fff0bc" strokeWidth="2"/></g>
          <g fill="currentColor" opacity=".8"><path d="M101 66l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M250 48l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/></g>
        </g>}
        {mode === 'sealed' && <g className="mode-arena-object">
          <path d="M122 49l58-25 58 25v53l-58 22-58-22z" fill={paint('dark')} stroke="currentColor" strokeWidth="2"/>
          <path d="M122 49l58 24 58-24-58-25z" fill={paint('metal')} stroke="currentColor"/>
          <path d="M180 73v51" stroke="currentColor" strokeWidth="2"/>
          <g className="mode-arena-envelope"><path d="M136 57l65 9v37l-65-9z" fill={paint('metal')} stroke="#e4d7ff"/><path d="M136 57l32 27 33-18m-65 28 24-17m41 26-26-20" fill="none" stroke="#443467" strokeWidth="2"/><circle cx="168" cy="83" r="6" fill="#6548a0" stroke="#f0dbff"/></g>
          <path d="M246 69v-6a8 8 0 0116 0v6m-19 0h22v17h-22z" fill={paint('metal')} stroke="currentColor"/>
        </g>}
        {(mode === 'duel' || mode === 'draft') && <g className="mode-arena-object">
          {[-1, 1].map((side, i) => <g key={side} className={`mode-arena-card mode-arena-card--${i}`} transform={`translate(${180 + side * 62} 65) rotate(${side * (mode === 'duel' ? 12 : 4)})`}>
            <path d="M-24-38l5-4h44v71l-5 5h-44z" fill={paint('metal')} stroke="currentColor"/>
            <rect x="-24" y="-38" width="44" height="72" rx="4" fill={paint('dark')} stroke="#d9dcff"/>
            <path d="M-15 18h26m-26 6h18" stroke="currentColor" strokeWidth="2"/>
            <path d={mode === 'duel' ? 'M-2-26l-9 19h10l-3 15 13-23H-1z' : 'M-13-12H8l-6-6m6 6-6 6M9 1h-21l6-6m-6 6 6 6'} fill={mode === 'duel' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"/>
          </g>)}
          <path className="mode-arena-link" d={mode === 'duel' ? 'M177 31l-12 23 18-5-11 29 23-35-17 4 10-16z' : 'M151 53h55l-9-7m9 7-9 7m11 14h-55l9-7m-9 7 9 7'} fill="none" stroke="currentColor" strokeWidth="3"/>
        </g>}
        {mode === 'roulette' && <g className="mode-arena-wheel" transform="translate(180 76)">
          <ellipse cy="34" rx="62" ry="12" fill={paint('dark')} stroke="currentColor"/>
          <g className="mode-arena-wheel-face"><circle r="43" fill={paint('metal')} stroke="#ffedb6" strokeWidth="2"/><circle r="36" fill={paint('dark')} stroke="currentColor"/>
            {Array.from({ length: 10 }, (_, i) => <path key={i} d="M0 0L0-35A35 35 0 0 1 20.57-28.32Z" transform={`rotate(${i * 36})`} fill={i % 2 ? '#89642a' : '#34304a'} stroke="currentColor" strokeWidth=".8"/>)}
            <circle r="8" fill={paint('metal')} stroke="#fff0bc"/>
          </g><path d="M-7-48H7L0-34z" fill="#fff0b8" stroke="currentColor"/>
        </g>}
      </svg>
    </div>
    <div className="mode-arena-copy"><span><i /> ARENA STAGE</span><strong>{COPY[mode].title}</strong><small>{status}</small></div>
    <div className="mode-arena-lines" aria-hidden="true" />
  </section>;
}
