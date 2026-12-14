import type { Player } from '../types';
import { cr } from '../lib/format';
import { PlayerFace } from './PlayerFace';
import { kitColor } from './PlayerSketch';

function Rating({ label, value, gold }: { label: string; value: number; gold?: boolean }) {
  return (
    <div className="rating">
      <span>{label}</span>
      <div className={gold ? 'bar gold' : 'bar'}>
        <span style={{ width: `${Math.max(4, Math.min(100, value))}%` }} />
      </div>
      <span className="num">{value}</span>
    </div>
  );
}

export function PlayerCard({ player, showRatings }: { player: Player; showRatings: boolean }) {
  const kit = kitColor(player.country);

  return (
    <div className="card player-card" style={{ ['--kit' as string]: kit }}>
      <span className="pc-beam" aria-hidden="true" />
      <span className="pc-serial">Lot card · {player.country}</span>

      <div className="card-top">
        <div className="pc-avatar">
          <PlayerFace player={player} size={122} />
          <span className="pc-country">{player.country}</span>
        </div>
        <div className="card-id">
          <span className="pc-role">{player.role}</span>
          <div className="player-name">{player.name}</div>
          <div className="meta">
            {player.battingHand}-hand bat · {player.bowlingStyle}
          </div>
          <div className="pc-chips">
            <span className="pc-chip">T20 {player.t20}</span>
            <span className="pc-chip">ODI {player.odi}</span>
          </div>
          <div className="base-price">
            Base price <b>{cr(player.basePrice)}</b>
          </div>
        </div>
      </div>

      {showRatings ? (
        <div className="ratings">
          <Rating label="Batting" value={player.batting} />
          <Rating label="Bowling" value={player.bowling} />
          <Rating label="Fielding" value={player.fielding} />
          <div className="formats">
            <div className="fmt active">T20 {player.t20}</div>
            <div className="fmt">ODI {player.odi}</div>
            <div className="fmt">TEST {player.test}</div>
          </div>
        </div>
      ) : (
        <div className="hidden-note">Blind mode — ratings are hidden until the auction ends.</div>
      )}
    </div>
  );
}
