import { useEffect, useRef } from 'react';
import type { Delivery } from '../types';
import { ballPosition, FIELDERS, NON_STRIKER, STRIKER, shotTarget } from '../lib/stadium-geometry';
import { canvasFrameObserved, createFramePacer, publishCanvasFrame } from '../lib/frame-pacer';

type Props = { ball?: Delivery; ballKey: string; battingColor: string; fieldingColor: string; paused: boolean; duration: number; night?: boolean };

/** The ground is a cached canvas; only the actors and ball animate over it. */
export function CanvasStadium({ ball, ballKey, battingColor, fieldingColor, paused, duration, night = true }: Props) {
  const background = useRef<HTMLCanvasElement>(null);
  const foreground = useRef<HTMLCanvasElement>(null);
  const size = useRef({ width: 0, height: 0 });
  const drawActors = useRef<() => void>(() => {});
  const progress = useRef(0);
  const previousKey = useRef(ballKey);
  const cameraKey = useRef('');

  // Static layer and backing-store sizes change only on resize or lighting change.
  useEffect(() => {
    const bg = background.current, fg = foreground.current;
    if (!bg || !fg) return;
    const b = bg.getContext('2d'), c = fg.getContext('2d');
    if (!b || !c) return;
    const image = new Image();
    let disposed = false;
    const resize = () => {
      const bounds = bg.getBoundingClientRect();
      const width = bounds.width, height = bounds.height;
      if (width <= 0 || height <= 0) return;
      size.current = { width, height };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      [bg, fg].forEach(canvas => { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); });
      b.setTransform(dpr, 0, 0, dpr, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.fillStyle = night ? '#081727' : '#83b8cf'; b.fillRect(0, 0, width, height);
      if (image.complete && image.naturalWidth) {
        const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
        const iw = image.naturalWidth * scale, ih = image.naturalHeight * scale;
        b.drawImage(image, (width - iw) / 2, (height - ih) / 2, iw, ih);
      }
      // All of this scenery is cached on the ground layer, never per frame.
      b.fillStyle = night ? '#06121c66' : '#102c281c'; b.fillRect(0, 0, width, height);
      if (night) {
        for (const x of [.08, .31, .69, .92]) {
          const light = b.createLinearGradient(x * width, 0, x * width, height * .52);
          light.addColorStop(0, '#fff7cf66'); light.addColorStop(1, '#fff7cf00');
          b.fillStyle = light; b.beginPath(); b.moveTo(x * width, 0); b.lineTo((x - .12) * width, height * .52); b.lineTo((x + .12) * width, height * .52); b.closePath(); b.fill();
        }
      }
      b.fillStyle = night ? '#174d38' : '#458a4a'; b.beginPath(); b.ellipse(width * .5, height * .56, width * .46, height * .35, 0, 0, Math.PI * 2); b.fill();
      b.save(); b.beginPath(); b.ellipse(width * .5, height * .56, width * .46, height * .35, 0, 0, Math.PI * 2); b.clip();
      b.fillStyle = night ? '#9bde9b10' : '#d2f4b818';
      for (let x = -width; x < width * 2; x += width * .12) { b.beginPath(); b.moveTo(x, height); b.lineTo(x + width * .18, 0); b.lineTo(x + width * .24, 0); b.lineTo(x + width * .06, height); b.closePath(); b.fill(); }
      b.restore();
      b.strokeStyle = '#e9f8db'; b.lineWidth = 2; b.beginPath(); b.ellipse(width * .5, height * .56, width * .45, height * .34, 0, 0, Math.PI * 2); b.stroke();
      b.strokeStyle = '#ffffffb0'; b.lineWidth = 1; b.beginPath(); b.ellipse(width * .5, height * .51, width * .27, height * .22, 0, 0, Math.PI * 2); b.stroke();
      b.fillStyle = '#b9a37a'; b.fillRect(width * .48, height * .33, width * .04, height * .25);
      b.fillStyle = '#765d3e55'; for (let i = 0; i < 7; i++) b.fillRect(width * (.484 + (i % 3) * .01), height * (.35 + i * .03), width * .004, height * .012);
      b.strokeStyle = '#fff'; b.lineWidth = 2; [0.36, 0.56].forEach(y => { b.beginPath(); b.moveTo(width * .47, height * y); b.lineTo(width * .53, height * y); b.stroke(); });
      b.fillStyle = night ? '#e2bf68' : '#f8e3a6'; b.font = 'bold 8px sans-serif'; b.textAlign = 'center'; b.fillText('AUCTION ARENA', width * .5, height * .95);
      drawActors.current();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (observer) observer.observe(bg); else window.addEventListener('resize', resize);
    image.onload = () => { if (!disposed) resize(); };
    image.src = night ? '/images/match-stadium-night.jpg' : '/images/match-stadium-day.jpg';
    resize();
    return () => { disposed = true; image.onload = null; observer?.disconnect(); if (!observer) window.removeEventListener('resize', resize); };
  }, [night]);

  useEffect(() => {
    const c = foreground.current?.getContext('2d');
    if (!c) return;
    if (previousKey.current !== ballKey) { previousKey.current = ballKey; progress.current = 0; }
    let frame = 0, last = 0, painted = 0, drawMs = 0;
    const pacer = createFramePacer();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const actor = (x: number, y: number, color: string, bat = false) => {
      const { width, height } = size.current;
      const px = x * width, py = y * height;
      c.fillStyle = '#06110eb3'; c.beginPath(); c.ellipse(px, py + 7, 7, 3, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#142b32'; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath();
      c.moveTo(px, py + 3); c.lineTo(px - 4, py + 9); c.moveTo(px, py + 3); c.lineTo(px + 4, py + 9); c.stroke();
      c.strokeStyle = color; c.lineWidth = 4.5; c.beginPath(); c.moveTo(px, py - 4); c.lineTo(px, py + 3); c.stroke();
      c.lineWidth = 2.5; c.beginPath(); c.moveTo(px, py - 3); c.lineTo(px - 5, py + 1); c.moveTo(px, py - 3); c.lineTo(px + 5, py + (bat ? -1 : 1)); c.stroke();
      c.fillStyle = '#f1c69d'; c.beginPath(); c.arc(px, py - 7, 3, 0, Math.PI * 2); c.fill();
      if (bat) { c.strokeStyle = '#e9cc8c'; c.lineWidth = 2; c.beginPath(); c.moveTo(px + 5, py - 1); c.lineTo(px + 10, py + 6); c.stroke(); }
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
        if (progress.current > .08 && progress.current < 1) {
          c.strokeStyle = ball.wicket ? '#ff8c82aa' : '#fff4c3aa'; c.lineWidth = ball.runs === 6 ? 2.5 : 1.5; c.beginPath();
          for (let i = 4; i >= 0; i--) { const trail = ballPosition(ball, ballKey, Math.max(0, progress.current - i * .025)); if (i === 4) c.moveTo(trail.x * width, trail.y * height); else c.lineTo(trail.x * width, trail.y * height); }
          c.stroke();
        }
        c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x * width, p.y * height, 3.5, 0, Math.PI * 2); c.fill();
        if (!ball.wicket && !ball.extra && ball.runs === 4 && progress.current > .84) {
          c.strokeStyle = '#ffe090bb'; c.lineWidth = 3; c.beginPath(); c.ellipse(width * .5, height * .56, width * .45, height * .34, 0, 0, Math.PI * 2); c.stroke();
        }
        if (ball.wicket && progress.current > .65) { c.strokeStyle = '#ff7b7bbb'; c.lineWidth = 2; c.beginPath(); c.arc(STRIKER.x * width, STRIKER.y * height, 10 + progress.current * 8, 0, Math.PI * 2); c.stroke(); }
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
      if (time - painted >= pacer.interval || progress.current === 1) {
        const start = performance.now(); draw(); drawMs = performance.now() - start; painted = time;
        if (canvasFrameObserved()) publishCanvasFrame({ at: time, drawMs, ceiling: pacer.fps });
      }
      if (elapsed > 0) pacer.observe(elapsed, drawMs);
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

  // A one-shot transform on the container; never affects layout or a Lite view.
  useEffect(() => {
    const element = background.current?.parentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || typeof element.animate !== 'function' || !ball || paused || document.hidden || motion.matches || cameraKey.current === ballKey || (!ball.wicket && (ball.extra || ball.runs !== 6))) return;
    cameraKey.current = ballKey;
    const frames = ball.wicket
      ? [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }]
      : [{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }];
    const animation = element.animate(frames, { duration: ball.wicket ? 240 : 500, easing: 'ease-out' });
    const cancel = () => { if (document.hidden || motion.matches) animation.cancel(); };
    document.addEventListener('visibilitychange', cancel); motion.addEventListener('change', cancel);
    return () => { animation.cancel(); document.removeEventListener('visibilitychange', cancel); motion.removeEventListener('change', cancel); };
  }, [ball, ballKey, paused]);

  return <div className="stadium-art canvas-stadium" role="img" aria-label="Illustrative cricket field with eleven fielders and two batters. Animation is not real player tracking."><canvas ref={background} data-layer="ground" aria-hidden="true" /><canvas ref={foreground} data-layer="actors" aria-hidden="true" /></div>;
}
