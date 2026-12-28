import { useEffect, useRef, useState } from 'react';
import type { GameState, LotRecord } from '../types';
import { playerById } from '../lib/players';
import { cr } from '../lib/format';
import { playMarquee } from '../lib/sound';

export function SigningSpotlight({ state }: { state: GameState }) {
  const seen = useRef({ seed: state.seed, count: state.history.length });
  const [record, setRecord] = useState<LotRecord | null>(null);
  useEffect(() => {
    if (seen.current.seed !== state.seed || state.history.length < seen.current.count) {
      seen.current = { seed: state.seed, count: state.history.length };
      setRecord(null);
      return;
    }
    if (state.history.length === seen.current.count) return;
    seen.current.count = state.history.length;
    const latest = state.history[state.history.length - 1];
    if (latest?.teamId == null) return;
    setRecord(latest);
    if (latest.price >= 15 && !state.muted) playMarquee();
  }, [state.seed, state.history, state.muted]);
  useEffect(() => {
    if (!record) return;
    const timer = window.setTimeout(() => setRecord(null), 2600);
    return () => window.clearTimeout(timer);
  }, [record]);
  if (!record || record.teamId == null) return null;
  const team = state.teams[record.teamId];
  if (!team) return null;
  return <aside className="signing-spotlight" style={{ '--signing-color': team.color } as React.CSSProperties} role="status">
    <span>{record.price >= 15 ? 'MARQUEE SIGNING' : state.mode === 'draft' || state.mode === 'roulette' ? 'DRAFT LOCKED' : 'SOLD'}</span>
    <strong>{playerById(record.playerId).name}</strong><small>{team.name}{record.price > 0 ? ` · ${cr(record.price)}` : ''}</small>
  </aside>;
}
