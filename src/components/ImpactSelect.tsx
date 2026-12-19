import { MAX_OVERSEAS_XI } from '../lib/constants';
import { playerById } from '../lib/players';
import { effectiveXI } from '../lib/sim';
import { isOverseas, squadStats } from '../lib/squad';

/** The simulator introduces the impact player at the innings break. */
export function ImpactSelect({ xi, impact, squad, onChange }: { xi: string[]; impact: string | null; squad: string[]; onChange: (id: string) => void }) {
  const options = squad.filter((id) => !xi.includes(id));
  const overseas = squadStats(xi).overseas;
  const effective = xi.length === 11 && impact ? effectiveXI({ id: 0, name: '', xi, impact, city: '', venue: '', pitch: 'Balanced' }) : xi;
  const outgoing = xi.find((id) => !effective.includes(id));
  return <section className="impact-choice" aria-label="Impact player selection">
    <div><span>12TH PLAYER · IMPACT</span><h3>Impact player</h3><p>{impact && outgoing ? `At the innings break, ${playerById(impact).name} replaces ${playerById(outgoing).name}.` : 'Choose a squad player outside your XI. The simulation brings them on automatically at the innings break.'}</p></div>
    <label>Choose impact player
      <select aria-label="Choose impact player" value={impact ?? ''} onChange={(event) => onChange(event.target.value)}>
        {!impact && <option value="" disabled>Select impact player</option>}
        {options.map((id) => { const p = playerById(id); const blocked = isOverseas(p) && overseas >= MAX_OVERSEAS_XI; return <option key={id} value={id} disabled={blocked && id !== impact}>{p.name} · {p.role}{blocked ? ' (overseas limit)' : ''}</option>; })}
      </select>
    </label>
    {!options.length && <small>Select 11 players to see your available impact options.</small>}
  </section>;
}
