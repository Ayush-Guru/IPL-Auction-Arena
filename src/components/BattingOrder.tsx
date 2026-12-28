import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Player } from '../types';
import { playerById } from '../lib/players';
import { moveOrderItem } from '../lib/batting-order';
import { PlayerFace } from './PlayerFace';

type Drag = { id: string; pointerId: number; startX: number; startY: number; x: number; y: number; active: boolean; target: string | null };

/** Pointer dragging works from the handle on both touch and mouse; tap and keyboard have alternatives. */
export function BattingOrder({ order, onChange, resolvePlayer = playerById }: { order: string[]; onChange: (order: string[]) => void; resolvePlayer?: (id: string) => Player }) {
  const listRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const scrollFrame = useRef<number | null>(null);
  const ignoreClick = useRef(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const stopScroll = () => {
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  };
  useEffect(() => () => stopScroll(), []);

  const targetAt = (x: number, y: number) => {
    const item = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-batting-player]');
    return item && listRef.current?.contains(item) ? item.dataset.battingPlayer ?? null : null;
  };
  const updateTarget = () => {
    const current = drag.current;
    if (!current) return;
    current.target = targetAt(current.x, current.y);
    setTarget(current.target);
  };
  const autoScroll = () => {
    const current = drag.current;
    if (!current?.active) { scrollFrame.current = null; return; }
    const edge = 80;
    const delta = current.y < edge ? -Math.ceil((edge - current.y) / 6) : current.y > window.innerHeight - edge ? Math.ceil((current.y - (window.innerHeight - edge)) / 6) : 0;
    if (delta) { window.scrollBy(0, delta); updateTarget(); }
    scrollFrame.current = requestAnimationFrame(autoScroll);
  };
  const move = (id: string, destination: number) => {
    const source = order.indexOf(id);
    const updated = moveOrderItem(order, source, destination);
    if (updated === order) return;
    onChange(updated);
    setAnnouncement(`${playerById(id).name} moved to batting position ${destination + 1}.`);
  };
  const pointerDown = (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag.current = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false, target: id };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.x = event.clientX; current.y = event.clientY;
    if (!current.active && Math.hypot(current.x - current.startX, current.y - current.startY) >= 6) {
      current.active = true;
      setMenu(null);
      setDragging(current.id);
      scrollFrame.current = requestAnimationFrame(autoScroll);
    }
    if (current.active) { event.preventDefault(); updateTarget(); }
  };
  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (current.active) {
      ignoreClick.current = true;
      window.setTimeout(() => { ignoreClick.current = false; }, 0);
      const targetId = targetAt(event.clientX, event.clientY);
      if (!cancelled && targetId) move(current.id, order.indexOf(targetId));
    }
    drag.current = null;
    stopScroll(); setDragging(null); setTarget(null);
  };
  const keyMove = (event: ReactKeyboardEvent<HTMLButtonElement>, id: string, index: number) => {
    const next = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? order.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    move(id, next);
  };

  return <section className="batting-order" aria-label="Batting order">
    <div className="batting-order-head"><div><span className="order-eyebrow">YOUR GAME PLAN</span><h3>Set your batting order</h3></div><span className="order-count">{order.length} PLAYERS</span></div>
    <p className="order-instructions" id="batting-order-help">Drag the handle to reorder. Tap it for move options, or use arrow keys. The top two open.</p>
    <div className="batting-order-list" ref={listRef}>
      {order.map((id, index) => {
        const player = resolvePlayer(id);
        return <div key={id} data-batting-player={id} className={`batting-order-slot ${dragging === id ? 'is-dragging' : ''} ${target === id && dragging !== id ? 'is-target' : ''}`}>
          <div className="batting-order-row">
            <span className="batting-position">{String(index + 1).padStart(2, '0')}</span>
            <PlayerFace player={player} size={40} />
            <span className="batting-player"><b>{player.name}</b><small>{index < 2 ? 'OPENER' : player.role.toUpperCase()}</small></span>
            <button type="button" className="order-handle" aria-label={`Reorder ${player.name}`} aria-describedby="batting-order-help" aria-expanded={menu === id} aria-keyshortcuts="ArrowUp ArrowDown Home End" onPointerDown={(e) => pointerDown(e, id)} onPointerMove={pointerMove} onPointerUp={(e) => finishDrag(e)} onPointerCancel={(e) => finishDrag(e, true)} onLostPointerCapture={(e) => finishDrag(e, true)} onKeyDown={(e) => keyMove(e, id, index)} onClick={() => { if (!ignoreClick.current) setMenu(menu === id ? null : id); }}>
              <svg viewBox="0 0 18 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="5" r="1.7"/><circle cx="12" cy="5" r="1.7"/><circle cx="6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="6" cy="19" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>
            </button>
          </div>
          {menu === id && <div className="order-move-options" role="group" aria-label={`Move ${player.name}`}><button type="button" disabled={index === 0} onClick={() => move(id, index - 1)}>↑ Move up</button><button type="button" disabled={index === order.length - 1} onClick={() => move(id, index + 1)}>↓ Move down</button></div>}
        </div>;
      })}
    </div>
    <div className="order-announcement" role="status" aria-live="polite">{announcement}</div>
    {order.length === 0 && <p className="order-empty">Select your XI above to build the batting order.</p>}
  </section>;
}
