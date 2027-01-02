import { useState } from 'react';
import { createPortal } from 'react-dom';
import { stagePortalTarget } from '../lib/stage-portal';
import type { GameState } from '../types';
import { cr } from '../lib/format';
import { playerById } from '../lib/players';
import { isOverseas, squadNeeds } from '../lib/squad';
import { Crest } from './Crest';
import { PlayerFace } from './PlayerFace';
import { useModalFocus } from './useModalFocus';
import { SquadFilters } from './SquadFilters';
import { filterSquad, SQUAD_FILTERS, type SquadFilter } from '../lib/squad-filter';

/** The full squad of any team. It opens when a team is tapped in the auction. */
export function TeamSquad({
  state,
  teamId,
  drawer = false,
  onClose,
}: {
  state: GameState;
  teamId: number;
  drawer?: boolean;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<SquadFilter>('all');
  const team = state.teams[teamId];
  const squad = state.squads[teamId].map(playerById);
  const prices = new Map<string, number>();
  state.history.forEach((h) => {
    if (h.teamId === teamId) prices.set(h.playerId, h.price);
  });
  const shown = filterSquad(squad, filter);
  const filterName = SQUAD_FILTERS.find((item) => item.id === filter)?.name ?? 'Players';
  const overseas = squad.filter(isOverseas).length;
  const needs = squadNeeds(state.squads[teamId]);

  const dialog = useModalFocus(onClose);

  return createPortal(
    <div
      ref={dialog}
      tabIndex={-1}
      className={`sheet-backdrop ${drawer ? 'auction-squad-backdrop' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${team.name} squad`}
      onClick={onClose}
    >
      <div className={`player-sheet team-squad-sheet ${drawer ? 'auction-squad-drawer' : ''}`} onClick={(e) => e.stopPropagation()}>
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
              {state.mode !== 'draft' && <><b>{cr(state.purses[teamId])}</b> left · </>}{squad.length}/{state.maxSquad} players
            </div>
          </div>
        </div>

        <div className="tq-flags">
          <span className={`flag ${squad.length - overseas >= 8 ? 'ok' : ''}`}>{squad.length - overseas} Indian</span>
          <span className="flag">{overseas} overseas</span>
          <span className="flag">{squad.length} {state.mode === 'draft' ? 'drafted' : 'bought'}</span>
        </div>

        <div className={`tq-needs ${needs.length ? '' : 'ok'}`}>
          {needs.length ? `Still needed: ${needs.join(' · ')}` : 'Squad ready for a legal XI'}
        </div>

        <div className="squad-browser-heading"><span>ROSTER <b>//</b> {filterName.toUpperCase()}</span><small>{shown.length} / {squad.length} PLAYERS</small></div>
        <SquadFilters players={squad} value={filter} onChange={setFilter} />
        {shown.length === 0 ? (
          <p className="squad-filter-empty">{squad.length === 0 ? 'This team has no players yet.' : `No ${filterName.toLowerCase()} in this squad yet.`}</p>
        ) : (
          <div className="tq-list">
            {shown.map((p, i) => (
              <div className="tq-row" key={p.id}>
                <span className="tq-rk">{i + 1}</span>
                <PlayerFace player={p} size={38} />
                <span className="tq-info">
                  <span className="tq-name">{p.name}</span>
                  <span className="tiny muted">
                    {p.role} · {isOverseas(p) ? p.country : 'India'}{state.showRatings ? ` · OVR ${p.t20}` : ''}
                  </span>
                </span>
                <span className="tq-price">{state.mode === 'draft' ? 'DRAFT' : cr(prices.get(p.id) ?? p.basePrice)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
