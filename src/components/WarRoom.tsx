import type { GameState, Player } from '../types';
import { warRoom } from '../lib/war-room';

/** A quick roster checklist, not a promise that the final XI is legal. */
export function WarRoom({ state, team, player }: { state: GameState; team: number; player?: Player | null }) {
  const plan = warRoom(state, team, player);
  if (!plan) return null;
  const items = [
    { label: 'SQUAD', value: `${plan.stats.size}/${state.maxSquad}`, note: plan.missing.players ? `${plan.missing.players} to minimum` : 'Minimum reached', ready: !plan.missing.players },
    { label: 'KEEPER', value: `${plan.stats.keepers}`, note: plan.missing.keepers ? 'Need 1' : 'Covered', ready: !plan.missing.keepers },
    { label: 'BOWLING', value: `${plan.stats.bowling}/5`, note: plan.missing.bowling ? `${plan.missing.bowling} more needed` : 'Options covered', ready: !plan.missing.bowling },
    { label: 'INDIAN', value: `${plan.stats.indian}/8`, note: plan.missing.indian ? `${plan.missing.indian} more needed` : 'Minimum reached', ready: !plan.missing.indian },
    { label: 'OVERSEAS', value: `${plan.stats.overseas}/${plan.overseasLimit}`, note: 'Squad limit', ready: true },
  ];
  return <section className="war-room" aria-label={`${state.teams[team].name} squad planner`}>
    <div className="war-room-head"><div><span>◈ YOUR WAR ROOM</span><strong>{state.teams[team].name}</strong></div><small>LIVE SQUAD CHECK</small></div>
    <div className="war-room-grid">{items.map(item => <div className={`war-room-stat ${item.ready ? 'ready' : ''}`} key={item.label}><span>{item.label}</span><b>{item.value}</b><small>{item.note}</small></div>)}</div>
    {player && <div className="war-room-fit"><span>PLAYER FIT</span><strong>{player.name}</strong><p>{plan.fit.join(' · ')}</p></div>}
    <div className="war-room-note">Squad guide only · your final XI must also satisfy playing rules.</div>
  </section>;
}
