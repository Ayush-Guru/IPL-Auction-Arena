import type { Delivery } from '../types';
import { hashSeed } from './rng';

export interface Point { x: number; y: number }
/** Normalised field coordinates, including bowler and wicketkeeper. */
export const FIELDERS: readonly Point[] = [
  {x:.5,y:.31}, {x:.5,y:.64}, {x:.28,y:.37}, {x:.72,y:.37}, {x:.19,y:.51},
  {x:.81,y:.51}, {x:.26,y:.69}, {x:.74,y:.69}, {x:.37,y:.23}, {x:.63,y:.23}, {x:.50,y:.80},
];
export const STRIKER = { x: .5, y: .55 };
export const NON_STRIKER = { x: .46, y: .34 };

/** Illustrative, stable shot target; does not represent real tracking data. */
export function shotTarget(ball: Delivery, key: string): Point {
  if (ball.wicket) return { x: .5, y: .57 };
  if (ball.extra) return { x: .56, y: .61 };
  if (ball.runs === 0) return { x: .49, y: .61 };
  const angle = (Number.isFinite(ball.shotAngleDeg) ? ((ball.shotAngleDeg! % 360) + 360) % 360 : hashSeed(key) % 360) * Math.PI / 180;
  const radius = ball.runs >= 6 ? 1.05 : ball.runs >= 4 ? .97 : Number.isFinite(ball.shotLength) ? Math.max(0, Math.min(1, ball.shotLength!)) : .48;
  return { x: .5 + Math.cos(angle) * .43 * radius, y: .5 + Math.sin(angle) * .34 * radius };
}

/** A delivery travels to the striker first, then follows its illustrative outcome. */
export function ballPosition(ball: Delivery, key: string, progress: number): Point {
  const p = Math.max(0, Math.min(1, progress));
  const bowler = FIELDERS[0], target = shotTarget(ball, key);
  if (p < .4) { const t = p / .4; return { x: bowler.x + (STRIKER.x - bowler.x) * t, y: bowler.y + (STRIKER.y - bowler.y) * t }; }
  const t = (p - .4) / .6;
  return { x: STRIKER.x + (target.x - STRIKER.x) * t, y: STRIKER.y + (target.y - STRIKER.y) * t - (ball.runs === 6 && !ball.extra && !ball.wicket ? Math.sin(Math.PI * t) * .12 : 0) };
}
