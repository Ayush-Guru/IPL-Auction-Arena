import { useState } from 'react';
import { playerById } from '../lib/players';
import type { Player } from '../types';
import { BattingOrder } from './BattingOrder';

/** Compact preview by default; the accessible drag editor is optional. */
export function LineupPlan({ order, onChange, resolvePlayer = playerById }: { order: string[]; onChange: (order: string[]) => void; resolvePlayer?: (id: string) => Player }) {
  const [editing, setEditing] = useState(false);
  const groups = [{ name: 'TOP ORDER', from: 0, to: 4 }, { name: 'MIDDLE ORDER', from: 4, to: 8 }, { name: 'TAIL', from: 8, to: 11 }];
  const score = (player: Player, plan: 'intent' | 'finish' | 'allround') => plan === 'intent'
    ? player.batting * .58 + player.t20 * .28 + player.fielding * .14
    : plan === 'finish' ? player.batting * .48 + player.t20 * .46 + player.fielding * .06
      : player.batting * .43 + player.bowling * .43 + player.t20 * .14;
  const shape = (plan: 'intent' | 'finish' | 'allround') => {
    const players = order.map(resolvePlayer);
    const ranked = [...players].sort((a, b) => score(b, plan) - score(a, plan));
    if (ranked.length > 4) {
      const top = ranked.splice(0, 4);
      const stableTail = players.filter(p => !top.some(t => t.id === p.id));
      return [...top, ...stableTail].map(p => p.id);
    }
    return ranked.map(p => p.id);
  };
  const balanced = () => [...order.map(resolvePlayer)].sort((a, b) => {
    const tier = (p: Player) => p.role === 'Bowler' ? 2 : p.role === 'All-rounder' ? 1 : 0;
    return tier(a) - tier(b) || (b.batting + b.t20 * .35) - (a.batting + a.t20 * .35) || a.name.localeCompare(b.name);
  }).map(p => p.id);
  return <section className="lineup-plan" aria-label="Batting lineup preview">
    <div className="lineup-plan-head"><div><span>◈ &nbsp; YOUR GAME PLAN</span><h3>Batting order</h3><p>Suggested order is automatic. Change it if you want.</p></div><span className="lineup-plan-count">{order.length} / 11</span></div>
    {!editing && <div className="lineup-plan-groups">{groups.map((group) => <div className="lineup-plan-group" key={group.name}><h4>{group.name}</h4>{order.slice(group.from, group.to).map((id, i) => <div className="lineup-plan-player" key={id}><span>{String(group.from + i + 1).padStart(2, '0')}</span><b>{resolvePlayer(id).name}</b></div>)}{order.length <= group.from && <small>—</small>}</div>)}</div>}
    <div className="xi-tactics"><span>CAPTAIN’S BATTING PLAN</span><div role="group" aria-label="Batting order preset"><button type="button" onClick={() => onChange(shape('intent'))}>Strong start</button><button type="button" onClick={() => onChange(balanced())}>Balanced</button><button type="button" onClick={() => onChange(shape('finish'))}>Strong finish</button><button type="button" onClick={() => onChange(shape('allround'))}>All-round depth</button></div></div>
    <div className="lineup-plan-actions"><button type="button" onClick={() => onChange(balanced())}>✦ Auto arrange</button><button type="button" aria-expanded={editing} onClick={() => setEditing((value) => !value)}>{editing ? 'Close editor ↑' : 'Edit order ↗'}</button></div>
    {editing && <BattingOrder order={order} onChange={onChange} resolvePlayer={resolvePlayer} />}
  </section>;
}
