import type { Player } from '../types';
import { cr } from '../lib/format';

/** Compact broadcast caption for the player on the auction block. */
export function AuctionPlayerBio({ player }: { player: Player }) {
  const roleIcon = player.role === 'Bowler' ? '🎯' : player.role === 'Wicketkeeper' ? '🧤' : player.role === 'All-rounder' ? '⚡' : '🏏';
  const styleIcon = player.role === 'Bowler' ? '🌀' : player.battingHand === 'Left' ? '⬅️' : '➡️';
  return <section className="auction-player-bio" aria-label={`${player.name} player bio`}>
    <header>PLAYER BIO</header>
    <div><span><i aria-hidden="true">{roleIcon}</i><small>ROLE</small><b>{player.role}</b></span>
      <span><i aria-hidden="true">{styleIcon}</i><small>STYLE</small><b>{player.role === 'Bowler' ? player.bowlingStyle : `${player.battingHand}-hand bat`}</b></span>
      <span><i aria-hidden="true">💰</i><small>BASE</small><b>{cr(player.basePrice)}</b></span></div>
  </section>;
}
