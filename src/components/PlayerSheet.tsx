import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Player } from '../types';
import { cr } from '../lib/format';
import { PlayerFace } from './PlayerFace';
import { kitColor } from './PlayerSketch';
import { iplCareer } from '../lib/ratings';

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="ps-stat">
      <span>{label}</span>
      <div className="ps-track">
        <span style={{ width: `${Math.max(4, Math.min(100, value))}%` }} />
      </div>
      <b>{value}</b>
    </div>
  );
}

/** Full player profile. Opens from a lot card so the small card stays tidy. */
export function PlayerSheet({ player, onClose, showRatings = true }: { player: Player; onClose: () => void; showRatings?: boolean }) {
  const career = iplCareer(player.name);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={`${player.name} profile`} onClick={onClose}>
      <div className="player-sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Close profile">
          ×
        </button>
        <div className="ps-head" style={{ ['--kit' as string]: kitColor(player.country) }}>
          <PlayerFace player={player} size={132} />
          <div>
            <span className="pc-role">{player.role}</span>
            <h3>{player.name}</h3>
            <div className="tiny muted">
              {player.country} · {player.battingHand}-hand bat
            </div>
            <div className="tiny muted">{player.bowlingStyle}</div>
            <div className="ps-price">
              Base price <b>{cr(player.basePrice)}</b>
            </div>
          </div>
        </div>

        {showRatings ? <>
          <div className="ps-stats">
            <Stat label="Batting" value={player.batting} />
            <Stat label="Bowling" value={player.bowling} />
            <Stat label="Fielding" value={player.fielding} />
          </div>
          <div className="rating-evidence">
            <div><span>T20 / IPL GAME RATING</span><strong>{player.t20}</strong></div>
            <p>{career ? `IPL career: ${career.runs} runs off ${career.batBalls} balls · ${career.wickets} wickets in ${Math.floor(career.bowlBalls / 6)}.${career.bowlBalls % 6} overs (2008–2026).` : 'No confidently matched IPL record; T20 game estimate used.'}</p>
            <p>Game estimates combine a T20 baseline with IPL batting and bowling performance. Fielding is an estimate, not an official rating.</p>
          </div>
        </> : <p className="tiny muted">Blind mode is on. Player ratings are hidden until the auction ends.</p>}

        <p className="tiny muted ps-note">
          The photo comes from Wikipedia. If a player has no photo, the card draws an ink caricature from the name.
        </p>
      </div>
    </div>,
    document.body,
  );
}
