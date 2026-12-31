import type { GameState } from '../types';
import { Crest } from './Crest';

/** Only counts contests already recorded by the auction. */
export function RivalryBoard({ state, team }: { state: GameState; team: number }) {
  const rivals = (state.rivalries ?? []).filter(r => r.a === team || r.b === team)
    .sort((a, b) => b.contests - a.contests || b.lastLot - a.lastLot).slice(0, 3);
  let streak = 0;
  for (let i = state.history.length - 1; i >= 0 && state.history[i].teamId === team; i--) streak++;
  return <section className="rivalry-board" aria-label="Auction rivalry">
    <header><span>RIVALRY TRACKER</span><small>CONFIRMED CONTESTS</small></header>
    <div className="rivalry-streak"><span>Consecutive lot wins</span><b>{streak}</b></div>
    {rivals.length ? rivals.map(r => {
      const other = state.teams[r.a === team ? r.b : r.a];
      return other && <div className="rivalry-row" key={other.name}><Crest name={other.name} color={other.color} size={24}/><span><b>{other.name}</b><small>{r.lastLot === state.lotIndex ? 'Contesting this lot' : 'Earlier contest'}</small></span><strong>{r.contests} {r.contests === 1 ? 'lot' : 'lots'}</strong></div>;
    }) : <p>Rivals appear after a contested lot.</p>}
  </section>;
}
