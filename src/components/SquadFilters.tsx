import type { Player } from '../types';
import { filterSquad, SQUAD_FILTERS, type SquadFilter } from '../lib/squad-filter';

/** Role filters are view-only: the squad and selected XI are never changed. */
export function SquadFilters({ players, value, onChange }: { players: Player[]; value: SquadFilter; onChange: (value: SquadFilter) => void }) {
  return <div className="squad-filter" role="group" aria-label="Filter squad by role">
    {SQUAD_FILTERS.map((item) => {
      const count = filterSquad(players, item.id).length;
      return <button type="button" key={item.id} className={`squad-filter-btn ${value === item.id ? 'active' : ''}`} aria-pressed={value === item.id} aria-label={`${item.name} (${count})`} onClick={() => onChange(item.id)}>
        <span>{item.label}</span><b>{String(count).padStart(2, '0')}</b>
      </button>;
    })}
  </div>;
}
