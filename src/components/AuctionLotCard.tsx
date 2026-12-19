import type { CSSProperties } from 'react';
import type { Player } from '../types';
import { cr } from '../lib/format';
import { PlayerFace } from './PlayerFace';
import { kitColor } from './PlayerSketch';
import { iplCareer } from '../lib/ratings';

/** The on-the-block collectible card, shared by open and sealed auctions. */
export function AuctionLotCard({ player, lotNumber, showRatings, onOpen }: {
  player: Player;
  lotNumber: number;
  showRatings: boolean;
  onOpen: () => void;
}) {
  const career = showRatings ? iplCareer(player.name) : undefined;
  const role = player.role === 'Wicketkeeper' ? 'WK' : player.role === 'All-rounder' ? 'ALL' : player.role === 'Bowler' ? 'BOWL' : 'BAT';
  const attributes = [ ['BAT', player.batting], ['BOWL', player.bowling], ['FIELD', player.fielding] ] as const;
  return <button type="button" className="matchroom-player lot-card" onClick={onOpen} aria-label={`Open full profile for ${player.name}`} style={{ '--lot-kit': kitColor(player.country) } as CSSProperties}>
    <span className="lot-card-shine" aria-hidden="true" />
    <span className="lot-card-header"><span><i /> PLAYER ON THE BLOCK</span><span>LOT {String(lotNumber).padStart(2, '0')} <b>✦</b></span></span>
    <span className="lot-card-main">
      <span className="lot-card-portrait">
        <span className="lot-card-halo" aria-hidden="true" />
        <PlayerFace key={player.id} player={player} size={240} />
        <span className="lot-card-role">{role}</span>
        {showRatings && <span className="lot-card-rating matchroom-rating"><b>{player.t20}</b><small>OVR</small></span>}
      </span>
      <span className="lot-card-details">
        <span className="lot-card-kicker">◈ &nbsp; AUCTION SPOTLIGHT</span>
        <strong className="lot-card-name">{player.name}</strong>
        <span className="lot-card-meta">{player.role} <i /> {player.country}</span>
        <span className="lot-card-traits"><span>{player.battingHand.toUpperCase()}-HAND BAT</span><span>{player.bowlingStyle}</span></span>
        <span className="lot-card-divider" />
        <span className="lot-card-base"><small>BASE PRICE</small><b>{cr(player.basePrice)}</b></span>
        <span className="lot-card-profile">VIEW PROFILE <b>↗</b></span>
      </span>
    </span>
    {showRatings ? <span className="lot-card-stats" aria-label="Overall game rating estimates">
      {attributes.map(([label, value]) => <span className="lot-card-stat" key={label}><span><small>{label}</small><b>{value}</b></span><i><i style={{ width: `${Math.max(4, Math.min(100, value))}%` }} /></i></span>)}
    </span> : <span className="lot-card-hidden">◈ &nbsp; BLIND MODE <span>Ratings hidden</span></span>}
    {career && <span className="lot-card-career"><span>IPL CAREER <small>THRU MAY 2026</small></span><b>{career.runs.toLocaleString('en-IN')} <small>RUNS</small></b><b>{career.wickets} <small>WICKETS</small></b></span>}
    <span className="lot-card-foot"><span>IPL AUCTION ARENA</span><span>{showRatings ? 'IPL-FOCUSED GAME ESTIMATES' : 'PLAYER CARD'} &nbsp; ✧</span></span>
  </button>;
}
