import { useState } from 'react';
import { playerById } from '../lib/players';
import { autoBattingOrder } from '../lib/squad';
import { BattingOrder } from './BattingOrder';

/** Compact preview by default; the accessible drag editor is optional. */
export function LineupPlan({ order, onChange }: { order: string[]; onChange: (order: string[]) => void }) {
  const [editing, setEditing] = useState(false);
  const groups = [{ name: 'TOP ORDER', from: 0, to: 4 }, { name: 'MIDDLE ORDER', from: 4, to: 8 }, { name: 'TAIL', from: 8, to: 11 }];
  return <section className="lineup-plan" aria-label="Batting lineup preview">
    <div className="lineup-plan-head"><div><span>◈ &nbsp; YOUR GAME PLAN</span><h3>Batting order</h3><p>Suggested order is automatic. Change it if you want.</p></div><span className="lineup-plan-count">{order.length} / 11</span></div>
    {!editing && <div className="lineup-plan-groups">{groups.map((group) => <div className="lineup-plan-group" key={group.name}><h4>{group.name}</h4>{order.slice(group.from, group.to).map((id, i) => <div className="lineup-plan-player" key={id}><span>{String(group.from + i + 1).padStart(2, '0')}</span><b>{playerById(id).name}</b></div>)}{order.length <= group.from && <small>—</small>}</div>)}</div>}
    <div className="lineup-plan-actions"><button type="button" onClick={() => onChange(autoBattingOrder(order))}>✦ Auto arrange</button><button type="button" aria-expanded={editing} onClick={() => setEditing((value) => !value)}>{editing ? 'Close editor ↑' : 'Edit order ↗'}</button></div>
    {editing && <BattingOrder order={order} onChange={onChange} />}
  </section>;
}
