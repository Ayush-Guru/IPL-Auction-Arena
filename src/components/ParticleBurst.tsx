import { useEffect, useRef } from 'react';

/** Small, deterministic one-shot coin burst; never mounted inside the two-layer stadium. */
export function ParticleBurst() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current, ctx = node?.getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!node || !ctx || motion.matches) return;
    let frame = 0, start = 0, last = 0;
    const tick = (now: number) => {
      if (document.hidden || motion.matches) { ctx.clearRect(0, 0, node.width, node.height); return; }
      if (!start) start = now;
      const progress = Math.min(1, (now - start) / 750);
      if (now - last >= 33 || progress === 1) {
        last = now; ctx.clearRect(0, 0, node.width, node.height);
        ctx.globalAlpha = 1 - progress;
        for (let i = 0; i < 8; i++) {
          const x = 120 + (i - 3.5) * 21 * progress;
          const y = 100 - (45 + (i % 3) * 15) * progress + 24 * progress * progress;
          ctx.fillStyle = i % 2 ? '#ffdb78' : '#f5b83f';
          ctx.beginPath(); ctx.arc(x, y, 3 + (i % 2), 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={canvas} className="coin-burst" width={240} height={130} aria-hidden="true" />;
}
