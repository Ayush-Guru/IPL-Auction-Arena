import { useEffect, useRef, useState } from 'react';
import { LaunchPresentation } from './LaunchPresentation';

export function LaunchCountdown({ onComplete, onCancel, muted }: {
  onComplete: () => void; onCancel: () => void; muted: boolean;
}) {
  const [count, setCount] = useState(3);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (count === 1) complete.current();
      else setCount(value => value - 1);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [count]);
  return <LaunchPresentation count={count} muted={muted} onCancel={onCancel} />;
}
