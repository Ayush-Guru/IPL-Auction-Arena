import type { Player } from '../types';
import { cr } from '../lib/format';
import { iplCareer } from '../lib/ratings';
import { PlayerFace } from './PlayerFace';
import { kitColor } from './PlayerSketch';

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="spotlight-stat">
      <div className="spotlight-stat-top"><span>{label}</span><strong>{value}</strong></div>
      <div className="spotlight-stat-track"><span style={{ width: `${Math.max(4, Math.min(100, value))}%` }} /></div>
    </div>
  );
}

/** One responsive spotlight template for every player, including photo fallback and blind mode. */
export function PlayerCard({ player, showRatings, lotNumber }: { player: Player; showRatings: boolean; lotNumber: number }) {
  const roleAccent: Record<Player['role'], string> = { Batter: '#63f5ed', Bowler: '#fb8bd9', 'All-rounder': '#b4a0ff', Wicketkeeper: '#ffd277' };
  const roleCode: Record<Player['role'], string> = { Batter: 'BAT', Bowler: 'BOWL', 'All-rounder': 'AR', Wicketkeeper: 'WK' };
  const career = iplCareer(player.name);
  const record = career && (player.role === 'Bowler' ? career.wickets > 0 : career.runs > 0)
    ? player.role === 'Bowler' ? `${career.wickets} IPL wickets` : `${career.runs.toLocaleString('en-IN')} IPL runs`
    : 'T20 player profile';

  return (
    <div className="player-card spotlight-card" style={{ ['--kit' as string]: kitColor(player.country), ['--role-accent' as string]: roleAccent[player.role] }}>
      <div className="spotlight-glow" aria-hidden="true" />
      <div className="spotlight-tech" aria-hidden="true"><i /><i /><i /></div>
      <div className="spotlight-orbit orbit-one" aria-hidden="true" /><div className="spotlight-orbit orbit-two" aria-hidden="true" />
      <div className="spotlight-ghost" aria-hidden="true">{roleCode[player.role]}</div>
      <div className="spotlight-header">
        <span className="spotlight-label"><i /> THE PLAYER SPOTLIGHT</span>
        <span className="spotlight-lot">LOT <b>{String(lotNumber).padStart(2, '0')}</b></span>
      </div>

      <div className="spotlight-main">
        <div className="spotlight-portrait-wrap">
          <div className="spotlight-portrait">
            <PlayerFace player={player} size={320} />
            <span className="portrait-light" aria-hidden="true" /><span className="portrait-reticle" aria-hidden="true" />
            <span className="portrait-code" aria-hidden="true">{roleCode[player.role]} <b>//</b> {String(lotNumber).padStart(2, '0')}</span>
          </div>
          <span className="spotlight-country">{player.country}</span>
        </div>
        <div className="spotlight-info">
          <div className="spotlight-info-top">
            <div className="spotlight-role">{player.role}</div>
            {showRatings && <div className="spotlight-rating"><b>{player.t20}</b><span>T20 / IPL</span></div>}
          </div>
          <div className="spotlight-intro">PLAYER ON THE BLOCK <span> / / </span></div>
          <div className="player-name">{player.name}</div>
          <div className="spotlight-detail">{player.battingHand}-hand bat <span>•</span> {player.bowlingStyle}</div>
          {showRatings && <div className="spotlight-record"><span>↗</span> {record}</div>}
          <div className="spotlight-price"><span>BASE PRICE</span><b>{cr(player.basePrice)}</b></div>
        </div>
      </div>

      {showRatings ? (
        <div className="spotlight-stats" aria-label="Player ratings">
          <StatTile label="BATTING" value={player.batting} />
          <StatTile label="BOWLING" value={player.bowling} />
          <StatTile label="FIELDING" value={player.fielding} />
        </div>
      ) : (
        <div className="spotlight-blind">◈ &nbsp; BLIND MODE <span>Player ratings are hidden</span></div>
      )}
      <div className="spotlight-footer"><span>IPL AUCTION ARENA <b> / </b> 2026</span><span>VIEW PLAYER PROFILE <b>↗</b></span></div>
    </div>
  );
}
