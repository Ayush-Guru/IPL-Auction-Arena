import { useEffect, useRef, useState } from 'react';
import { REACTIONS, REACTION_ICONS, type ReactionKind, type RoomReaction } from '../lib/reactions';

export function RoomReactions({ reaction, names, onSend, disabled }: {
  reaction: RoomReaction | null; names: string[]; onSend: (kind: ReactionKind) => void; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState<RoomReaction | null>(null);
  const lastSent = useRef(0);
  useEffect(() => {
    if (!reaction) return;
    setVisible(reaction);
    const timer = window.setTimeout(() => setVisible(null), 2600);
    return () => window.clearTimeout(timer);
  }, [reaction]);
  const send = (kind: ReactionKind) => {
    if (Date.now() - lastSent.current < 1300) return;
    lastSent.current = Date.now();
    onSend(kind);
    setOpen(false);
  };
  return <div className="room-reactions">
    {visible && <div className="reaction-toast" role="status"><b>{REACTION_ICONS[visible.kind]}</b> {names[visible.team] ?? 'Manager'} · {visible.kind}</div>}
    {open && <div className="reaction-options" aria-label="Choose a reaction">
      {REACTIONS.map(kind => <button type="button" key={kind} disabled={disabled} onClick={() => send(kind)} aria-label={kind}>{REACTION_ICONS[kind]} <small>{kind}</small></button>)}
    </div>}
    <button className="reaction-toggle" type="button" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>✦ React</button>
  </div>;
}
