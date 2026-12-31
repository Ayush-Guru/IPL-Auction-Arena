import { useEffect, useState } from 'react';
import { playerById } from '../lib/players';
import type { Delivery } from '../types';

/** The graphic is short-lived even when playback is paused on a boundary. */
export function BroadcastMoment({ ball }: { ball: Delivery }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 850);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  const kind = ball.wicket ? 'wicket' : ball.runs === 6 ? 'six' : 'four';
  return <button type="button" className={`broadcast-event-overlay is-${kind}`} onClick={() => setVisible(false)} aria-label={`Dismiss ${kind} graphic`}>
    <span>{kind === 'wicket' ? 'WICKET' : kind === 'six' ? 'SIX!' : 'FOUR!'}</span>
    <small>{playerById(ball.batterId).name}</small>
  </button>;
}
