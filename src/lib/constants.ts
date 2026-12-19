export const MIN_SQUAD = 12;
export const MAX_SQUAD = 15;
export const DEFAULT_PURSE = 120;
export const RESERVE = 0.5;
export const INCREMENTS = [0.25, 0.5, 1, 2, 5] as const;
export const STORAGE_KEY = 'ipl-auction-arena-v1';
export const LOT_COUNT = 150;

/** IPL rule: at most four overseas players on the field. */
export const MAX_OVERSEAS_XI = 4;
/** This game caps overseas players in the squad at six. */
export const MAX_OVERSEAS_SQUAD = 6;
/** Every squad needs at least eight Indian players. */
export const MIN_INDIAN_SQUAD = 8;

/**
 * The overseas limit for one squad size. Eight Indian players must always fit,
 * so a 12-player squad allows 4 overseas, 13 allows 5, and 14 or 15 allow 6.
 */
export function maxOverseasFor(maxSquad: number): number {
  return Math.max(0, Math.min(MAX_OVERSEAS_SQUAD, maxSquad - MIN_INDIAN_SQUAD));
}
/** An XI needs at least seven Indian players so the four-overseas rule can work. */
export const MIN_INDIAN_XI = MIN_SQUAD - MAX_OVERSEAS_XI - 1;
/** A playing XI needs five bowlers or all-rounders and one wicketkeeper. */
export const MIN_BOWLING_OPTIONS = 5;
/** Time to pick the XI and the impact player after the auction. */
export const PICK_SECONDS = 120;

/** Seconds before sealed bids open on their own, so a quiet room never stops. */
export const SEALED_REVEAL_SECONDS = 15;

/** Seconds allowed after each bid before the lot closes. */
export const BID_TIMERS = [5, 10, 15] as const;
export const DEFAULT_BID_TIMER = 10;
/** Delay between revealed matches when auto-play is on. */
export const MATCH_REVEAL_MS = 1600;
/** How fast the overs of a match run when its card appears. */
export const OVER_REVEAL_MS = 45;

/** Bot strength. Value is a multiplier on a bot's price, pass is its chance to sit out. */
export const BOT_LEVELS = [
  { id: 'easy', name: 'Easy', note: 'Bots pay less and pass more. Good for a first game.' },
  { id: 'normal', name: 'Normal', note: 'Bots pay near the true price.' },
  { id: 'hard', name: 'Hard', note: 'Bots pay over the odds and rarely pass. They fight for every star.' },
] as const;
