import type { GameState } from '../types';

/** Freeze host-authoritative game clocks while the room transport is unavailable. */
export function pauseRoomForOutage(state: GameState, now = Date.now()): GameState {
  return state.roomPausedAt !== undefined ? state : { ...state, roomPausedAt: now };
}

/** Restore exactly the time that remained when the outage began. */
export function resumeRoomAfterOutage(state: GameState, now = Date.now()): GameState {
  if (state.roomPausedAt === undefined) return state;
  const elapsed = Math.max(0, now - state.roomPausedAt);
  const { roomPausedAt: _paused, ...rest } = state;
  const clock = state.openClock;
  const prep = state.season?.finalPrep;
  return {
    ...rest,
    passUndoUntil: state.passUndoUntil ? Object.fromEntries(Object.entries(state.passUndoUntil).map(([id, deadline]) => [id, deadline + elapsed])) : undefined,
    openClock: clock && clock.deadlineMs !== null ? { ...clock, deadlineMs: clock.deadlineMs + elapsed } : clock,
    sealedClock: state.sealedClock && state.sealedClock.deadlineMs !== null ? { ...state.sealedClock, deadlineMs: state.sealedClock.deadlineMs + elapsed } : state.sealedClock,
    duelDeadlineMs: state.duelDeadlineMs === undefined ? undefined : state.duelDeadlineMs + elapsed,
    duelNextMs: state.duelNextMs === undefined ? undefined : state.duelNextMs + elapsed,
    draftDeadlineMs: state.draftDeadlineMs === undefined ? undefined : state.draftDeadlineMs + elapsed,
    rouletteRound: state.rouletteRound ? { ...state.rouletteRound, deadlineMs: state.rouletteRound.deadlineMs + elapsed } : undefined,
    season: prep && state.season ? { ...state.season, finalPrep: { ...prep, deadlineMs: prep.deadlineMs + elapsed } } : state.season,
  };
}
