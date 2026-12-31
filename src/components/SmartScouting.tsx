import { useMemo, useState } from 'react';
import type { GameState } from '../types';
import { smartScouting } from '../lib/smart-scouting';
import { cr } from '../lib/format';
import { playerById } from '../lib/players';
import { PlayerSheet } from './PlayerSheet';

export function SmartScouting({ state, team }: { state: GameState; team: number }) {
  const picks = useMemo(() => smartScouting(state, team), [state, team]);
  const [selected, setSelected] = useState<string | null>(null);
  return <section className="smart-scouting" aria-label="Private squad recommendations">
    <header><span>SMART SCOUTING</span><small>PRIVATE · UPCOMING</small></header>
    {picks.length ? picks.map(({ player, reasons }) => <button type="button" key={player.id} onClick={() => setSelected(player.id)}>
      <span><b>{player.name}</b><small>{reasons.join(' · ')}</small></span><strong>{cr(player.basePrice)} ↗</strong>
    </button>) : <p>No affordable upcoming cards match an unmet core need.</p>}
    <p>Base prices only. Final bids can change.</p>
    {selected && <PlayerSheet player={playerById(selected)} showRatings={state.showRatings} onClose={() => setSelected(null)} />}
  </section>;
}
