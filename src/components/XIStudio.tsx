import type { Player } from '../types';
import { LineupPlan } from './LineupPlan';

export function XIStudio({ players, showRatings, order, onChange, resolvePlayer }: { players: Player[]; showRatings: boolean; order: string[]; onChange: (order: string[]) => void; resolvePlayer: (id: string) => Player }) {
  const average = (group: Player[]) => group.length ? Math.round(group.reduce((sum, p) => sum + p.batting, 0) / group.length) : null;
  const openers = players.slice(0, 2);
  const finishers = players.slice(5, 8);
  const bowlers = players.filter(p => p.role === 'Bowler' || p.role === 'All-rounder');
  return <details className="xi-studio">
    <summary><span><b>XI STUDIO</b><small>Batting phases & bowling cover</small></span><strong>{bowlers.length} bowling options</strong></summary>
    <div className="xi-studio-grid">
      {([['OPENERS', openers], ['FINISHING GROUP', finishers]] as const).map(([label, group]) => <div key={label}>
        <span>{label}</span><b>{group.map(p => p.name.split(' ').slice(-1)[0]).join(' · ') || 'Not selected'}</b>
        {showRatings && <small>Batting avg {average(group) ?? '—'}</small>}
      </div>)}
      <div><span>BOWLING COVER</span><b>{bowlers.length} options</b><small>{bowlers.map(p => p.name.split(' ').slice(-1)[0]).join(' · ') || 'Add a bowler'}</small></div>
    </div>
    <LineupPlan order={order} onChange={onChange} resolvePlayer={resolvePlayer} />
  </details>;
}
