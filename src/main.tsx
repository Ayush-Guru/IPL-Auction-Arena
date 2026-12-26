import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/barlow-condensed/latin-700.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './styles/arena-redesign.css';
import './styles/setup-mock.css';
import './styles/landscape-phone.css';
import './styles/design-system.css';
import './styles/lobby-v3.css';
import './styles/responsive-fit.css';

createRoot(document.getElementById('root')!).render(<App />);

// CSS ambient effects pause with canvas animation when the tab is backgrounded.
const syncVisibility = () => document.documentElement.classList.toggle('page-hidden', document.hidden);
document.addEventListener('visibilitychange', syncVisibility);
syncVisibility();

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
