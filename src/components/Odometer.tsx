import { useState } from 'react';

/** A visual transition only: assistive technology gets the current value once. */
export function Odometer({ value }: { value: string }) {
  const [transition, setTransition] = useState({ current: value, previous: '' });
  // Preserve the outgoing value through unrelated parent renders (for example
  // the auction clock); otherwise the animation is cut short on every tick.
  if (transition.current !== value) {
    setTransition({ current: value, previous: transition.current });
  }
  return <span className="odometer">
    <span className="sr-only">{value}</span>
    {transition.previous !== '' && <span key={`old-${transition.previous}`} className="odometer-old" aria-hidden="true" onAnimationEnd={() => setTransition(current => current.current === value ? { ...current, previous: '' } : current)}>{transition.previous}</span>}
    <span key={value} className="odometer-new" aria-hidden="true">{value}</span>
  </span>;
}
