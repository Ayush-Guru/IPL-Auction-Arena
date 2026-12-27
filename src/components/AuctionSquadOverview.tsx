import type { GameState } from '../types';
import { playerById } from '../lib/players';
import { cr } from '../lib/format';
import { PlayerFace } from './PlayerFace';
import { SQUAD_GROUPS, squadGroup } from '../lib/squad-groups';

/** Live auction roster by primary role; this is not the selected XI. */
export function AuctionSquadOverview({ state, teamId, onOpen, compact = false }: { state: GameState; teamId: number; onOpen: () => void; compact?: boolean }) {
  const team = state.teams[teamId];
  if (!team) return null;
  const ids = state.squads[teamId];
  if (compact) return <aside className="command-squad" aria-label="My squad summary">
    <div><small>MY SQUAD</small><strong>{ids.length}/{state.maxSquad} players</strong><span>{cr(state.purses[teamId])} left</span></div>
    <button type="button" className="command-drawer-trigger" onClick={onOpen}>View squad ↗</button>
  </aside>;
  const buys = [...state.history].filter((h) => h.teamId !== null).sort((a, b) => b.price - a.price).slice(0, 5);
  return <aside className="matchroom-squad" aria-label={`${team.name} live squad`}>
    <div className="live-squad-title"><div><h3>My squad</h3><span>{ids.length}/{state.maxSquad} players · {team.name}</span></div><b>{cr(state.purses[teamId])} left</b></div>
    <div className="live-squad-field live-roster-groups" aria-label="Squad grouped by cricket role">
      <div className="live-squad-field-title">SQUAD BY ROLE <span>· NOT YOUR FINAL XI</span></div>
      {SQUAD_GROUPS.map((group) => {
        const members = ids.map(playerById).filter((player) => squadGroup(player) === group.id);
        return <section className="live-role-group" aria-label={group.title} key={group.id}>
          <div className="live-role-heading"><span>{group.label}</span><small>{group.title.toUpperCase()}</small><b>{members.length}</b></div>
          {members.length ? <div className="live-role-players">{members.map((player) => <div className="live-squad-slot filled" key={player.id} title={`${player.name} · ${group.title}`}>
            <span className="live-squad-avatar"><PlayerFace player={player} size={50} /></span><span>{player.name}</span>
          </div>)}</div> : <div className="live-role-empty">No players yet</div>}
        </section>;
      })}
    </div>
    <div className="live-squad-summary"><span>{Math.max(0, 11 - ids.length)} more for 11</span><button type="button" onClick={onOpen}>View full squad ↗</button></div>
    <div className="live-purchases"><div className="live-purchases-title">TOP PURCHASES <span>ALL TEAMS</span></div>{buys.length ? buys.map((h) => <div className="live-purchase" key={`${h.round}-${h.playerId}`}><span><b>{playerById(h.playerId).name}</b><small>{state.teams[h.teamId!].name}</small></span><strong>{cr(h.price)}</strong></div>) : <p>No purchases yet</p>}</div>
  </aside>;
}
