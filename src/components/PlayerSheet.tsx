import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Player } from '../types';
import { cr } from '../lib/format';
import { PlayerFace } from './PlayerFace';
import { kitColor } from './PlayerSketch';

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
export function PlayerSheet({ player, onClose }: { player: Player; onClose: () => void }) {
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

        <div className="ps-stats">
          <Stat label="Batting" value={player.batting} />
          <Stat label="Bowling" value={player.bowling} />
          <Stat label="Fielding" value={player.fielding} />
        </div>

        <div className="ps-formats">
          <div>
            <span>T20</span>
            <b>{player.t20}</b>
          </div>
          <div>
            <span>ODI</span>
            <b>{player.odi}</b>
          </div>
          <div>
            <span>Test</span>
            <b>{player.test}</b>
          </div>
        </div>

        <p className="tiny muted ps-note">
          The photo comes from Wikipedia. If a player has no photo, the card draws an ink caricature from the name.
        </p>
      </div>
    </div>,
    document.body,
  );
}
