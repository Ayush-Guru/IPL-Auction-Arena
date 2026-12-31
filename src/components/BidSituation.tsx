import type { GameState } from '../types';
import { cr, round2 } from '../lib/format';

export function BidSituation({ state, team, proposed, showLeader = true }: { state: GameState; team: number; proposed?: number; showLeader?: boolean }) {
  const purse = state.purses[team] ?? 0;
  const slots = Math.max(0, state.maxSquad - (state.squads[team]?.length ?? 0));
  const after = proposed !== undefined && Number.isFinite(proposed) && proposed >= 0 && proposed <= purse && slots > 0 ? round2(purse - proposed) : null;
  const leader = showLeader && state.mode === 'open' && state.bidder !== null ? state.teams[state.bidder]?.name : null;
  return <div className="bid-situation" aria-label="Your bid status">
    <span><small>PURSE LEFT</small><b>{cr(purse)}</b></span>
    <span><small>SLOTS LEFT</small><b>{slots} <i>/ {state.maxSquad}</i></b></span>
    {after !== null && <span><small>IF YOU WIN</small><b>{cr(after)}</b></span>}
    {leader && <span className="bid-situation-leader"><small>LEADER</small><b>{leader}</b></span>}
  </div>;
}
