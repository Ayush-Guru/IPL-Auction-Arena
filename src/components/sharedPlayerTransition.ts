import { flushSync } from 'react-dom';

/** Native shared view transition when supported, with immediate accessible fallback. */
export function sharedPlayerTransition(change: () => void) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  document.documentElement.classList.add('player-transitioning');
  try {
    const transition = document.startViewTransition(() => flushSync(change));
    void transition.finished.then(() => document.documentElement.classList.remove('player-transitioning'), () => document.documentElement.classList.remove('player-transitioning')); 
  } catch {
    document.documentElement.classList.remove('player-transitioning'); change();
  }
}
