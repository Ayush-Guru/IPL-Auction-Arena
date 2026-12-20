import { useEffect, useState } from 'react';

export function CountUp({ value, pad = 0 }: { value: number; pad?: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { setShown(value); return; }
    let frame = 0, start = 0;
    const tick = (time: number) => {
      if (document.hidden) { setShown(value); return; }
      if (!start) start = time;
      const t = Math.min(1, (time - start) / 700);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span><span className="sr-only">{String(value).padStart(pad, '0')}</span><span aria-hidden="true">{String(shown).padStart(pad, '0')}</span></span>;
}
