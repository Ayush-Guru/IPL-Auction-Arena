import { useEffect, useRef, useState } from 'react';
import { playSetupCue } from '../lib/setup-audio';
import { useModalFocus } from './useModalFocus';

export function LaunchCountdown({ onComplete, onCancel, muted }: {
  onComplete: () => void; onCancel: () => void; muted: boolean;
}) {
  const [count, setCount] = useState(3);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const dialog = useModalFocus(onCancel);
  useEffect(() => {
    if (!muted) playSetupCue(count === 1 ? 'lock' : 'countdown');
    const timer = window.setTimeout(() => {
      if (count === 1) complete.current();
      else setCount(value => value - 1);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [count, muted]);
  return <div className="launch-countdown" role="dialog" aria-modal="true" aria-label="Auction countdown" ref={dialog} tabIndex={-1}>
    <div className="countdown-tunnel" aria-hidden="true"><i/><i/><i/></div>
    <div className="countdown-content"><small>IPL AUCTION ARENA</small>{count === 1 && <img className="countdown-trophy" src="/images/start-trophy.png" alt="" />}<strong key={count} aria-live="polite">{count}</strong><span>AUCTION STARTING</span></div>
    <button type="button" onClick={onCancel}>Cancel countdown</button>
  </div>;
}
