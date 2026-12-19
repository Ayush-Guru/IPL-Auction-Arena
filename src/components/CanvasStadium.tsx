import { useEffect, useRef } from 'react';
import type { Delivery } from '../types';
import { ballPosition, FIELDERS, NON_STRIKER, STRIKER, shotTarget } from '../lib/stadium-geometry';

type Props = { ball?: Delivery; ballKey: string; battingColor: string; fieldingColor: string; paused: boolean; duration: number; night?: boolean };

/** The ground is a cached canvas; only the actors and ball animate over it. */
export function CanvasStadium({ ball, ballKey, battingColor, fieldingColor, paused, duration, night = true }: Props) {
  const background = useRef<HTMLCanvasElement>(null);
  const foreground = useRef<HTMLCanvasElement>(null);
  const size = useRef({ width: 0, height: 0 });
  const drawActors = useRef<() => void>(() => {});
  const progress = useRef(0);
  const previousKey = useRef(ballKey);

  // Static layer and backing-store sizes change only on resize or lighting change.
  useEffect(() => {
    const bg = background.current, fg = foreground.current;
    if (!bg || !fg) return;
    const b = bg.getContext('2d'), c = fg.getContext('2d');
    if (!b || !c) return;
    const resize = () => {
      const bounds = bg.getBoundingClientRect();
      const width = bounds.width, height = bounds.height;
      if (width <= 0 || height <= 0) return;
      size.current = { width, height };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      [bg, fg].forEach(canvas => { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); });
      b.setTransform(dpr, 0, 0, dpr, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.fillStyle = night ? '#091922' : '#8ec7d0'; b.fillRect(0, 0, width, height);
      b.fillStyle = night ? '#357d4b' : '#65a857'; b.beginPath(); b.ellipse(width * .5, height * .5, width * .45, height * .36, 0, 0, Math.PI * 2); b.fill();
      b.strokeStyle = '#b5d6a4'; b.lineWidth = 2; b.stroke();
      b.strokeStyle = '#ffffff70'; b.lineWidth = 1; b.beginPath(); b.ellipse(width * .5, height * .5, width * .27, height * .22, 0, 0, Math.PI * 2); b.stroke();
      b.fillStyle = '#c1a66e'; b.fillRect(width * .48, height * .33, width * .04, height * .25);
      b.strokeStyle = '#fff'; b.lineWidth = 2; [0.36, 0.56].forEach(y => { b.beginPath(); b.moveTo(width * .47, height * y); b.lineTo(width * .53, height * y); b.stroke(); });
      drawActors.current();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (observer) observer.observe(bg); else window.addEventListener('resize', resize);
    resize();
    return () => { observer?.disconnect(); if (!observer) window.removeEventListener('resize', resize); };
  }, [night]);

  useEffect(() => {
    const c = foreground.current?.getContext('2d');
    if (!c) return;
    if (previousKey.current !== ballKey) { previousKey.current = ballKey; progress.current = 0; }
    let frame = 0, last = 0, painted = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const actor = (x: number, y: number, color: string, bat = false) => {
      const { width, height } = size.current;
      c.fillStyle = '#101820'; c.beginPath(); c.ellipse(x * width, y * height + 5, 7, 3, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = color; c.beginPath(); c.arc(x * width, y * height, 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f1c69d'; c.beginPath(); c.arc(x * width, y * height - 6, 3, 0, Math.PI * 2); c.fill();
      if (bat) { c.strokeStyle = '#e9cc8c'; c.lineWidth = 2; c.beginPath(); c.moveTo(x * width + 5, y * height); c.lineTo(x * width + 10, y * height + 6); c.stroke(); }
    };
    const draw = () => {
      const { width, height } = size.current;
      if (!width || !height) return;
      c.clearRect(0, 0, width, height);
      const target = ball ? shotTarget(ball, ballKey) : STRIKER;
      let closest = 2;
      for (let i = 3; i < FIELDERS.length; i++) if (Math.hypot(FIELDERS[i].x - target.x, FIELDERS[i].y - target.y) < Math.hypot(FIELDERS[closest].x - target.x, FIELDERS[closest].y - target.y)) closest = i;
      FIELDERS.forEach((p, i) => {
        const move = ball && !ball.wicket && i === closest ? Math.max(0, (progress.current - .45) / .55) * .35 : 0;
        const celebrate = ball?.wicket && i < 5 && progress.current > .6 ? Math.sin(progress.current * Math.PI * 6) * .012 : 0;
        actor(p.x + (target.x - p.x) * move, p.y + (target.y - p.y) * move + celebrate, fieldingColor);
      });
      const running = ball && !ball.extra && !ball.wicket && ball.runs > 0 && ball.runs < 4 ? Math.max(0, (progress.current - .45) / .55) : 0;
      actor(STRIKER.x + (NON_STRIKER.x - STRIKER.x) * running, STRIKER.y + (NON_STRIKER.y - STRIKER.y) * running, battingColor, true);
      actor(NON_STRIKER.x + (STRIKER.x - NON_STRIKER.x) * running, NON_STRIKER.y + (STRIKER.y - NON_STRIKER.y) * running, battingColor, true);
      if (ball) {
        const p = ballPosition(ball, ballKey, progress.current);
        c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x * width, p.y * height, 3.5, 0, Math.PI * 2); c.fill();
        if (progress.current > .7 && (ball.wicket || (!ball.extra && ball.runs >= 4))) {
          c.fillStyle = ball.wicket ? '#ff9494' : '#ffe299'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center';
          c.fillText(ball.wicket ? 'WICKET!' : ball.runs === 6 ? 'SIX!' : 'FOUR!', width * .5, height * .1);
        }
      }
    };
    drawActors.current = draw;
    const tick = (time: number) => {
      frame = 0;
      if (!last) last = time;
      const elapsed = Math.min(100, time - last); last = time;
      progress.current = Math.min(1, progress.current + elapsed / Math.max(1, duration));
      if (time - painted >= 33 || progress.current === 1) { draw(); painted = time; }
      if (!paused && !reduced.matches && !document.hidden && progress.current < 1) frame = requestAnimationFrame(tick);
    };
    const syncAnimation = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0; last = 0;
      if (reduced.matches) progress.current = 1;
      draw();
      if (!paused && !reduced.matches && !document.hidden && progress.current < 1) frame = requestAnimationFrame(tick);
    };
    reduced.addEventListener('change', syncAnimation);
    document.addEventListener('visibilitychange', syncAnimation);
    syncAnimation();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      reduced.removeEventListener('change', syncAnimation);
      document.removeEventListener('visibilitychange', syncAnimation);
      if (drawActors.current === draw) drawActors.current = () => {};
    };
  }, [ball, ballKey, battingColor, fieldingColor, paused, duration]);

  return <div className="stadium-art canvas-stadium" role="img" aria-label="Illustrative cricket field with eleven fielders and two batters. Animation is not real player tracking."><canvas ref={background} data-layer="ground" aria-hidden="true" /><canvas ref={foreground} data-layer="actors" aria-hidden="true" /></div>;
}
