import type { Player } from '../types';
import { cr } from '../lib/format';

export function DraftComparison({ players, showRatings, round }: { players: Player[]; showRatings: boolean; round: number }) {
  if (players.length !== 2) return null;
  const [a, b] = players;
  const rows = [
    ...(showRatings ? [
      ['OVR', a.t20, b.t20], ['BATTING', a.batting, b.batting],
      ['BOWLING', a.bowling, b.bowling], ['FIELDING', a.fielding, b.fielding],
    ] : []),
    ['ROLE', a.role, b.role], ['BASE', cr(a.basePrice), cr(b.basePrice)],
  ];
  return <aside className="draft-comparison" aria-label="Compare the two players">
    <header><small>PAIR {String(round).padStart(2, '0')}</small><b>PLAYER COMPARE</b></header>
    <div>{rows.map(([label, left, right]) => <p key={label as string}><b>{left}</b><span>{label}</span><b>{right}</b></p>)}</div>
    {!showRatings && <small>Ratings hidden</small>}
  </aside>;
}
