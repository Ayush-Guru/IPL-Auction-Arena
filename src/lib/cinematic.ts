import type { Delivery } from '../types';
import type { OverSnap } from './overs';
import { hashSeed } from './rng';

export const HIGHLIGHT_DURATION_MS = 2200;

/** Only genuine recorded wickets, fours and sixes get an animation. */
export function overHighlights(over?: OverSnap | null): { ball: Delivery; index: number }[] {
  return (over?.deliveries ?? []).flatMap((ball, index) =>
    ball.wicket || (!ball.extra && (ball.runs === 4 || ball.runs === 6)) ? [{ ball, index }] : [],
  );
}

/** Keep the over on screen long enough to show every recorded highlight. */
export function cinemaOverDuration(over?: OverSnap | null): number {
  if (!over) return 1100;
  return Math.max(1600, overHighlights(over).length * HIGHLIGHT_DURATION_MS + 400);
}

/** Illustrative shot direction, deterministic for the same delivery and varied between balls. */
export function shotDirection(over: OverSnap, _ball: Delivery, index: number): { x: number; y: number } {
  const directions = [{ x: 6, y: 43 }, { x: 15, y: 19 }, { x: 37, y: 7 }, { x: 65, y: 7 }, { x: 86, y: 19 }, { x: 94, y: 45 }, { x: 84, y: 78 }, { x: 18, y: 78 }];
  const base = hashSeed(`${over.innings}:${over.over}:${over.teamId}`) % directions.length;
  const ordinal = overHighlights(over).findIndex((highlight) => highlight.index === index);
  const at = (base + (ordinal >= 0 ? ordinal : index) * 3) % directions.length;
  return directions[at];
}
