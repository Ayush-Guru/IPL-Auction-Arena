import { useEffect, useRef } from 'react';

/** Lightweight 2D ambient particles only; stadium artwork remains a static photo. */
export function StartScreenEffects() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !context) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0, height = 0, raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.35);
    const flakes = Array.from({ length: window.innerWidth < 650 ? 42 : 76 }, () => ({
      x: Math.random(), y: Math.random(), size: .7 + Math.random() * 2.1,
      speed: .000035 + Math.random() * .00009, drift: (Math.random() - .5) * .00008,
      phase: Math.random() * Math.PI * 2,
    }));
    const fireworks = Array.from({ length: 3 }, (_, i) => ({
      x: .22 + i * .28, y: .18 + Math.random() * .12, start: i * 2.8,
      hue: [43, 34, 48][i],
    }));
    let last = performance.now();
    const resize = () => {
      width = window.innerWidth; height = window.innerHeight;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = (now: number) => {
      const dt = Math.min(40, now - last); last = now;
      context.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speed * dt; flake.x += flake.drift * dt + Math.sin(now * .0006 + flake.phase) * .000008 * dt;
        if (flake.y > 1.02) { flake.y = -.02; flake.x = Math.random(); }
        if (flake.x < -.02) flake.x = 1.02; if (flake.x > 1.02) flake.x = -.02;
        const twinkle = .35 + (Math.sin(now * .0013 + flake.phase) + 1) * .28;
        context.beginPath(); context.fillStyle = `rgba(255,211,120,${twinkle})`;
        context.shadowColor = '#ffd36f'; context.shadowBlur = flake.size * 4;
        context.ellipse(flake.x * width, flake.y * height, flake.size * .62, flake.size, Math.sin(now * .0008 + flake.phase), 0, Math.PI * 2); context.fill();
      }
      context.shadowBlur = 0;
      const seconds = now / 1000;
      for (const firework of fireworks) {
        const age = ((seconds + firework.start) % 8.5);
        if (age < .6 || age > 3.5) continue;
        const life = age - .6; const radius = 8 + life * 24; const fade = Math.max(0, 1 - life / 2.9);
        for (let i = 0; i < 22; i++) {
          const angle = (i / 22) * Math.PI * 2 + firework.start;
          const wobble = 1 + Math.sin(i * 17 + seconds) * .08;
          const x = firework.x * width + Math.cos(angle) * radius * wobble;
          const y = firework.y * height + Math.sin(angle) * radius * wobble + life * life * 4;
          context.beginPath(); context.fillStyle = `hsla(${firework.hue},92%,72%,${fade * (.4 + (i % 3) * .2)})`;
          context.shadowColor = `hsl(${firework.hue},100%,70%)`; context.shadowBlur = 8;
          context.arc(x, y, i % 5 === 0 ? 1.8 : 1.15, 0, Math.PI * 2); context.fill();
        }
      }
      context.shadowBlur = 0;
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    resize(); window.addEventListener('resize', resize, { passive: true });
    if (reduced) draw(performance.now()); else raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} className="start-confetti-canvas" aria-hidden="true" />;
}
