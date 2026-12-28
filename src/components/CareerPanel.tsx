import { CommandDrawer } from './CommandDrawer';
import { loadCareer } from '../lib/career';

export function CareerPanel() {
  return <CommandDrawer title="Manager career" label="Career vault"><CareerContent /></CommandDrawer>;
}

function CareerContent() {
  const entries = loadCareer();
  const wins = entries.reduce((sum, e) => sum + e.wins, 0);
  const trophies = entries.filter(e => e.champion).length;
  const managers = [...new Set(entries.map(e => e.manager))].map(manager => ({
    manager, trophies: entries.filter(e => e.manager === manager && e.champion).length,
    wins: entries.filter(e => e.manager === manager).reduce((sum, e) => sum + e.wins, 0),
  })).sort((a, b) => b.trophies - a.trophies || b.wins - a.wins || a.manager.localeCompare(b.manager));
  return <section className="career-content">
    <div className="career-intro"><span>MANAGER RECORD</span><h3>Career vault</h3><p>Completed campaigns saved on this device.</p></div>
    <div className="career-stats">{[['Seasons', entries.length], ['Wins', wins], ['Trophies', trophies]].map(([label, value]) =>
      <div key={label}><small>{label}</small><b>{value}</b></div>)}</div>
    {managers.length > 0 && <div className="career-ranking"><span>DEVICE MANAGER RANKING</span>
      {managers.map((m, i) => <div key={m.manager}><b>#{i + 1} {m.manager}</b><small>{m.trophies} trophies · {m.wins} wins</small></div>)}
    </div>}
    {entries.length ? <div className="career-list">{entries.map(entry => <article key={entry.id}>
      <div><strong>{entry.team}</strong><small>{entry.manager} · {entry.wins}/{entry.matches} wins</small></div>
      <div className="career-badges">{entry.awards.map(a => <span key={a}>{a}</span>)}</div>
      {entry.biggestSigning && <small>Top signing · {entry.biggestSigning}</small>}
    </article>)}</div> : <p className="career-empty">Finish a season to unlock your first campaign record and achievements.</p>}
  </section>;
}
