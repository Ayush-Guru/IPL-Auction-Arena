import type { GameState } from '../types';

/** Host timestamps are translated to the guest's clock on receipt. */
export function newOpenClock(seconds: number, now = Date.now(), paused = false) {
  const remainingMs = seconds * 1000;
  return { deadlineMs: paused ? null : now + remainingMs, remainingMs };
}

export function openClockRemaining(state: GameState, now = Date.now()): number {
  const clock = state.openClock;
  if (!clock) return state.bidTimer * 1000; // old saves get a fresh clock at mount
  const time = state.roomPausedAt === undefined ? now : Math.min(now, state.roomPausedAt);
  return Math.max(0, clock.deadlineMs === null ? clock.remainingMs : clock.deadlineMs - time);
}

export function openClockExpired(state: GameState, now = Date.now()): boolean {
  return Boolean(state.roomPausedAt === undefined && state.mode === 'open' && state.openClock && state.openClock.deadlineMs !== null && openClockRemaining(state, now) <= 0);
}

export function resetOpenClock(state: GameState, now = Date.now()): void {
  if (state.mode === 'open' && state.phase === 'auction') state.openClock = newOpenClock(state.bidTimer, now, state.openClock?.deadlineMs === null);
}

export function setOpenClockPaused(state: GameState, pause: boolean, now = Date.now()): GameState {
  if (state.mode !== 'open' || state.phase !== 'auction') return state;
  const remainingMs = openClockRemaining(state, now);
  if (remainingMs <= 0 || (state.openClock?.deadlineMs === null) === pause) return state;
  return { ...state, openClock: { deadlineMs: pause ? null : now + remainingMs, remainingMs } };
}

export function guestClockSnapshot(state: GameState, hostNow: number, receivedAt = Date.now()): GameState {
  if (!Number.isFinite(hostNow)) return state;
  const offset = receivedAt - hostNow;
  const clock = state.openClock;
  const prep = state.season?.finalPrep;
  return {
    ...state,
    passUndoUntil: state.passUndoUntil ? Object.fromEntries(Object.entries(state.passUndoUntil).map(([id, deadline]) => [id, deadline + offset])) : undefined,
    roomPausedAt: state.roomPausedAt === undefined ? undefined : state.roomPausedAt + offset,
    sealedClock: state.sealedClock ? { ...state.sealedClock, deadlineMs: state.sealedClock.deadlineMs + offset } : undefined,
    duelDeadlineMs: state.duelDeadlineMs !== undefined ? state.duelDeadlineMs + offset : undefined,
    duelNextMs: state.duelNextMs !== undefined ? state.duelNextMs + offset : undefined,
    openClock: clock && clock.deadlineMs !== null ? { ...clock, deadlineMs: clock.deadlineMs + offset } : clock,
    season: prep && state.season ? { ...state.season, finalPrep: { ...prep, deadlineMs: prep.deadlineMs + offset } } : state.season,
  };
}
