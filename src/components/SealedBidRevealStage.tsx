import type { GameState, Player } from '../types';
import { cr } from '../lib/format';
import { Crest } from './Crest';
import { PlayerFace } from './PlayerFace';
import { RatedPlayerPoster, useRatedPlayerPoster } from './RatedPlayerPoster';

/** Full-screen reveal board for the sealed auction result. */
export function SealedBidRevealStage({ state, player }: { state: GameState; player: Player }) {
  const poster = useRatedPlayerPoster(player, state.showRatings);
  const order = state.sealedRevealOrder ?? [];
  const bids = order
    .map((teamId) => ({ teamId, amount: state.sealedBids[teamId] }))
    .filter((bid): bid is { teamId: number; amount: number } => typeof bid.amount === 'number' && bid.amount >= 0)
    .sort((a, b) => b.amount - a.amount || Number(b.teamId === state.bidder) - Number(a.teamId === state.bidder));
  const bidTeamIds = new Set(bids.map((bid) => bid.teamId));
  const revealRows = [
    ...bids.map((bid, index) => ({ ...bid, rank: index + 1, status: 'bid' as const })),
    ...state.teams.flatMap((team, teamId) => {
      if (bidTeamIds.has(teamId)) return [];
      return [{ teamId, amount: undefined, rank: undefined, status: state.passed.includes(teamId) ? 'passed' as const : 'no-bid' as const }];
    }),
  ];
  const teamCount = Math.min(10, Math.max(2, state.teams.length));
  const winner = state.bidder === null ? undefined : state.teams[state.bidder];
  const winnerAmount = state.bid ?? (winner ? state.sealedBids[state.bidder!] : undefined);
  const opening = !state.revealed;

  return <main className={`sealed-bid-reveal-screen ${opening ? 'is-opening' : 'is-revealed'}`} aria-label="Sealed bid reveal">
    <div className="sealed-reveal-atmosphere" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
    <header className="sealed-reveal-topbar">
      <div><span className="sealed-reveal-live-dot" /> SEALED AUCTION <b>·</b> LOT {state.lotIndex + 1} / {state.lots.length}</div>
      <span className="sealed-reveal-top-status">{opening ? 'VAULT OPENING' : 'ALL BIDS OPEN'}</span>
    </header>

    <div className="sealed-reveal-heading">
      <span>THE VAULT IS OPEN</span>
      <h1>{opening ? 'SEALED BIDS' : 'BIDS REVEALED'}</h1>
      <p>{opening ? 'Opening every submitted bid together' : `${bids.length} bids · highest bid wins`}</p>
    </div>

    <div className="sealed-reveal-layout">
      <aside className="sealed-reveal-player" aria-label={`Player on the block: ${player.name}`}>
        <div className="sealed-reveal-player-art">
          {poster.src
            ? <RatedPlayerPoster player={player} src={poster.src} onError={poster.onError} note={`LOT ${String(state.lotIndex + 1).padStart(2, '0')}`} />
            : <div className="sealed-reveal-fallback"><PlayerFace player={player} size={180} cardArtwork /><span>PLAYER ON THE BLOCK</span></div>}
          <span className="sealed-reveal-card-glint" aria-hidden="true" />
        </div>
        <div className="sealed-reveal-player-copy">
          <span>PLAYER ON THE BLOCK</span>
          <h2>{player.name}</h2>
          <p>{player.role} <i /> {player.country}</p>
          <b>BASE PRICE · {cr(player.basePrice)}</b>
        </div>
      </aside>

      <section className="sealed-reveal-board" aria-live="polite">
        <header className="sealed-reveal-board-head">
          <div><span>ROOM REVEAL</span><h2>{opening ? 'Opening the envelopes' : 'Every bid, in one view'}</h2></div>
          <b>{bids.length} <small>BIDS</small></b>
        </header>
        {opening
          ? <div className="sealed-reveal-opening-state"><i className="sealed-reveal-vault-ring" /><strong>UNSEALING</strong><span>All teams reveal together</span></div>
          : <div className="sealed-reveal-bids-grid" data-team-count={teamCount}>
            {revealRows.map(({ teamId, amount, rank, status }) => {
              const team = state.teams[teamId];
              const topThree = rank !== undefined && rank <= 3;
              const isWinner = teamId === state.bidder;
              const rankTone = rank === 1 ? '#f8d47c' : rank === 2 ? '#cad7ed' : rank === 3 ? '#dba276' : '#9baec6';
              const statusLabel = status === 'passed' ? 'PASSED' : status === 'no-bid' ? 'NO BID' : isWinner ? 'WINNING BID' : topThree ? `TOP ${rank}` : 'SEALED BID';
              return <article
                className={`sealed-reveal-bid-card ${topThree ? 'top-three' : ''} ${isWinner ? 'winner' : ''} ${status !== 'bid' ? `is-${status}` : ''} ${rank ? `rank-${Math.min(rank, 3)}` : 'rank-none'}`}
                key={teamId}
                aria-label={status === 'bid' ? `${rank}${rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th'} place, ${team.name}, ${cr(amount!)}` : `${team.name}, ${statusLabel.toLowerCase()}`}
                style={{ '--franchise': team.color, '--rank-tone': rankTone, '--reveal-delay': `${topThree ? ((rank ?? 1) - 1) * 140 : 0}ms` } as React.CSSProperties}
              >
                <span className="sealed-reveal-rank">{rank === undefined ? '—' : String(rank).padStart(2, '0')}</span>
                <Crest name={team.name} color={team.color} size={topThree ? 34 : status === 'bid' ? 29 : 24} />
                <span className="sealed-reveal-team-copy"><b>{team.name}</b><small>{statusLabel}</small></span>
                <strong className={status !== 'bid' ? 'sealed-reveal-no-amount' : ''}>{status === 'bid' ? cr(amount!) : '—'}</strong>
              </article>;
            })}
          </div>}
        {!opening && winner && winnerAmount !== undefined && <div className="sealed-reveal-winner-banner" style={{ '--winner-color': winner.color } as React.CSSProperties}>
          <span className="sealed-reveal-winner-crown" aria-hidden="true">♛</span>
          <div className="sealed-reveal-winner-team"><small>LOT WINNER · SOLD TO</small><strong><Crest name={winner.name} color={winner.color} size={25} /> {winner.name}</strong></div>
          <div className="sealed-reveal-winner-amount"><small>WINNING BID</small><b>{cr(winnerAmount)}</b></div>
        </div>}
      </section>
    </div>

    <footer className="sealed-reveal-footer">
      <span><i /> {opening ? 'SEALED FLOOR · REVEALING' : 'SEALED FLOOR · RESULT LOCKED'}</span>
      <b>{state.teams.length} TEAMS <em>·</em> {bids.length} SUBMITTED BIDS</b>
    </footer>
  </main>;
}
