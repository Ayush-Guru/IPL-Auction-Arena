import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { GameState } from '../types';
import { cr } from '../lib/format';
import { playerById } from '../lib/players';
import { isOverseas, squadNeeds } from '../lib/squad';
import { Crest } from './Crest';
import { PlayerSketch } from './PlayerSketch';

/** The full squad of any team. It opens when a team is tapped in the auction. */
export function TeamSquad({
  state,
  teamId,
  onClose,
}: {
  state: GameState;
  teamId: number;
  onClose: () => void;
}) {
  const team = state.teams[teamId];
  const squad = state.squads[teamId].map(playerById);
  const prices = new Map<string, number>();
  state.history.forEach((h) => {
    if (h.teamId === teamId) prices.set(h.playerId, h.price);
  });
  const overseas = squad.filter(isOverseas).length;
  const needs = squadNeeds(state.squads[teamId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${team.name} squad`}
      onClick={onClose}
    >
      <div className="player-sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Close squad">
          ×
        </button>
        <div className="ps-head" style={{ ['--kit' as string]: team.color }}>
          <Crest name={team.name} color={team.color} size={54} />
          <div>
            <span className="pc-role">Squad</span>
            <h3>{team.name}</h3>
            <div className="tiny muted">
              {team.owner ? `Owner: ${team.owner}` : team.bot ? 'Bot team' : 'No owner set'} · {team.city}
            </div>
            <div className="ps-price">
              <b>{cr(state.purses[teamId])}</b> left · {squad.length}/{state.maxSquad} players
            </div>
          </div>
        </div>

        <div className="tq-flags">
          <span className={`flag ${squad.length - overseas >= 8 ? 'ok' : ''}`}>{squad.length - overseas} Indian</span>
          <span className="flag">{overseas} overseas</span>
          <span className="flag">{squad.length} bought</span>
        </div>

        <div className={`tq-needs ${needs.length ? '' : 'ok'}`}>
          {needs.length ? `Still needed: ${needs.join(' · ')}` : 'Squad ready for a legal XI'}
        </div>

        {squad.length === 0 ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            This team has no players yet.
          </p>
        ) : (
          <div className="tq-list">
            {squad.map((p, i) => (
              <div className="tq-row" key={p.id}>
                <span className="tq-rk">{i + 1}</span>
                <PlayerSketch player={p} size={34} />
                <span className="tq-info">
                  <span className="tq-name">{p.name}</span>
                  <span className="tiny muted">
                    {p.role} · {isOverseas(p) ? p.country : 'India'} · T20 {p.t20}
                  </span>
                </span>
                <span className="tq-price">{cr(prices.get(p.id) ?? p.basePrice)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
