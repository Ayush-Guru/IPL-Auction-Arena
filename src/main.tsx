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

createRoot(document.getElementById('root')!).render(<App />);

// CSS ambient effects pause with canvas animation when the tab is backgrounded.
const syncVisibility = () => document.documentElement.classList.toggle('page-hidden', document.hidden);
document.addEventListener('visibilitychange', syncVisibility);
syncVisibility();

// Service workers run only in production and require HTTPS (or localhost).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* The game remains usable online. */ });
  });
}
