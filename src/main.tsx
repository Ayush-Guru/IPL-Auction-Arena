import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/barlow-condensed/latin-700.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ManagerAccountProvider } from './components/ManagerAccount';
import './index.css';
import './styles/arena-redesign.css';
import './styles/setup-mock.css';
import './styles/landscape-phone.css';
import './styles/design-system.css';
import './styles/lobby-v3.css';
import './styles/stage.css';
import './styles/stage-start.css';
import './styles/setup-align.css';
import './styles/setup-fixes.css';
import './styles/ui-system.css';
import './styles/motion.css';
import './styles/screen-refinements.css';
import './styles/mode-visuals.css';
import './styles/setup-cinematics.css';
import './styles/feedback-refinements.css';
import './styles/auction-launch.css';
import './styles/mode-arena.css';
import './styles/command-deck.css';
import './styles/premium-arena.css';
import './styles/accessible-pages.css';
import './styles/gameplay-upgrades.css';
import './styles/premium-next.css';
import './styles/phase-polish.css';
import './styles/mode-signatures.css';
import './styles/action-feedback.css';
import './styles/next-gameplay.css';
import './styles/header-polish.css';
import './styles/launch-polish.css';
import './styles/broadcast-arena.css';
import './styles/live-auction-cinematic.css';
import './styles/host-room-actions.css';

createRoot(document.getElementById('root')!).render(<ManagerAccountProvider><App /></ManagerAccountProvider>);

// CSS ambient effects pause with canvas animation when the tab is backgrounded.
const syncVisibility = () => document.documentElement.classList.toggle('page-hidden', document.hidden);
document.addEventListener('visibilitychange', syncVisibility);
syncVisibility();

// Layout debug overlay: D key (ya ?debug=1) - viewport, stage scale aur rem value.
{
  const params = new URLSearchParams(window.location.search);
  const enabled = import.meta.env.DEV || params.has('debug');
  if (enabled) {
    const box = document.createElement('pre');
    box.id = 'layout-debug';
    box.style.cssText = 'position:fixed;top:8px;left:8px;z-index:99999;max-width:92vw;margin:0;padding:8px 10px;'
      + 'border:1px solid #00ff8866;border-radius:8px;background:#000000d9;color:#5cff9d;'
      + 'font:11px/1.45 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none;display:none';
    const supports = (value: string) => (typeof CSS !== 'undefined' && CSS.supports ? CSS.supports(value) : 'n/a');
    const rect = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return '-';
      const r = el.getBoundingClientRect();
      return `${Math.round(r.width)}x${Math.round(r.height)} @${Math.round(r.left)},${Math.round(r.top)}`;
    };
    const listRects = (selector: string, max = 6) => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(selector)).slice(0, max);
      if (!els.length) return '-';
      // offset* = layout box, transform (hover/scale animations) ignore karta hai.
      return els.map((el) => `${el.offsetWidth}x${el.offsetHeight}@${el.offsetLeft}`).join(' ');
    };
    const overlap = (selector: string) => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
      const bad: number[] = [];
      for (let k = 1; k < els.length; k += 1) {
        const a = els[k - 1];
        const b = els[k];
        if (b.offsetLeft < a.offsetLeft + a.offsetWidth - 1) bad.push(k);
      }
      return els.length ? (bad.length ? `OVERLAP idx ${bad.join(',')}` : 'no overlap') : '-';
    };
    const computed = (selector: string, prop: string) => {
      const el = document.querySelector(selector);
      return el ? getComputedStyle(el).getPropertyValue(prop) || '-' : '-';
    };
    const paint = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const stage = document.querySelector('.game-stage');
      const stageBox = stage ? stage.getBoundingClientRect() : null;
      const stageScale = stageBox ? stageBox.width / 1280 : 0;
      box.textContent = [
        `viewport  ${window.innerWidth}x${window.innerHeight}  dpr ${window.devicePixelRatio}`,
        `rem       ${rem.toFixed(2)}px   stage ${stageBox ? `${Math.round(stageBox.width)}x${Math.round(stageBox.height)}` : 'none'}   scale ${stageScale ? stageScale.toFixed(3) : '-'}`,
        `:has ${supports('selector(:has(*))')}  dvh ${supports('height: 100dvh')}  svh ${supports('height: 100svh')}`,
        '.app      ' + rect('.app') + `  maxw ${computed('.app', 'max-width')}`,
        'lobby     ' + rect('.lobby.host-lobby-layout') + '  ' + rect('.host-lobby-card'),
        'grid      ' + rect('.host-lobby-grid'),
        'slots     ' + rect('.host-manager-slots') + '  ' + overlap('.manager-slot'),
        'slotrects ' + listRects('.manager-slot', 6),
        'moderow   ' + rect('.lobby-mode-row') + '  ' + overlap('.lobby-mode-card'),
        'cards     ' + listRects('.lobby-mode-card', 6),
      ].join('\n');
    };
    let visible = params.has('debug');
    const sync = () => { box.style.display = visible ? 'block' : 'none'; if (visible) paint(); };
    const mount = () => {
      document.body.appendChild(box);
      sync();
      window.setInterval(() => { if (visible) paint(); }, 1200);
      window.addEventListener('resize', paint);
      window.addEventListener('keydown', (event) => {
        if (event.key === 'd' || event.key === 'D') {
          if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
          visible = !visible;
          sync();
        }
      });
    };
    if (document.body) mount(); else window.addEventListener('DOMContentLoaded', mount);
  }
}

// Service workers run only in production and require HTTPS (or localhost).
// Do rules: naya build aate hi check karo, aur ek naya worker takeover kare to
// ek hi baar page reload — warna purani CSS + naya HTML mil ke layout tod deta hai.
const SW_KEEP = 'ipl-sw-reloaded';
async function clearOfflineShell() {
  try {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map((name) => caches.delete(name)));
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((reg) => reg.unregister()));
  } catch { /* Nothing cached, nothing to clear. */ }
}

if ('serviceWorker' in navigator && !import.meta.env.PROD) {
  // Dev server par purana worker chup-chaap purani build serve karta rehta hai.
  void clearOfflineShell();
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    if (sessionStorage.getItem(SW_KEEP)) return;
    sessionStorage.setItem(SW_KEEP, '1');
    window.location.reload();
  });

  const params = new URLSearchParams(window.location.search);
  if (params.has('reset')) {
    // Broken/stale install ke liye rescue: /?reset=1 se cache + worker saaf.
    void clearOfflineShell().then(() => {
      params.delete('reset');
      const clean = `${window.location.pathname}${params.toString() ? `?${params}` : ''}${window.location.hash}`;
      window.location.replace(clean);
    });
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        reg.update().catch(() => { /* Offline; next load par phir try hoga. */ });
      }).catch(() => { /* The game remains usable online. */ });
    });
  }
}
