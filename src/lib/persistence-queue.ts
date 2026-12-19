import type { GameState, MatchPlayback } from '../types';

/** Only automatic, sequential playback ticks may be coalesced; every other change saves immediately. */
export function routinePlaybackTick(previous: GameState | null, next: GameState | null): boolean {
  if (!previous || !next || previous.phase !== 'season' || next.phase !== 'season') return false;
  const a = previous.matchPlayback, b = next.matchPlayback;
  if (!a || !b || !a.auto || !b.auto || b.step !== a.step + 1) return false;
  const playbackKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
  if ([...playbackKeys].some(key => key !== 'step' && a[key as keyof MatchPlayback] !== b[key as keyof MatchPlayback])) return false;
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].every(key => key === 'matchPlayback' || previous[key as keyof GameState] === next[key as keyof GameState]);
}

/** Throttle routine ticks without losing explicit changes, and flush on page hide. */
export function createPersistenceQueue<T>(save: (value: T) => void, delay = 250) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: T | undefined;
  const clear = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; pending = undefined; };
  const flush = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (pending !== undefined) { const latest = pending; pending = undefined; save(latest); }
  };
  return {
    submit(value: T, defer: boolean) {
      if (!defer) { clear(); save(value); return; }
      pending = value;
      if (timer === undefined) timer = setTimeout(flush, delay);
    },
    flush,
    clear,
  };
}
