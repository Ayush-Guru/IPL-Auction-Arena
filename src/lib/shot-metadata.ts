import type { Innings } from '../types';
import { hashSeed } from './rng';

/** Synthetic geometry is stable and never consumes gameplay RNG or claims real tracking. */
export function addShotMetadata(inn: Innings, inningsIndex: 0 | 1, matchId = ''): Innings {
  if (!inn.deliveries?.length) return inn;
  let legal = 0, indexInOver = 0;
  const deliveries = inn.deliveries.map(ball => {
    const key = `${inningsIndex}-${Math.floor(legal / 6) + 1}-${indexInOver}`;
    const shot = !ball.extra && !ball.wicket && ball.runs > 0
      ? { ...ball, shotAngleDeg: hashSeed(`${matchId}:${key}`) % 360, shotLength: ball.runs >= 6 ? 1 : ball.runs >= 4 ? .97 : .48 }
      : ball;
    if (!ball.extra) legal++;
    indexInOver = !ball.extra && legal % 6 === 0 ? 0 : indexInOver + 1;
    return shot;
  });
  return { ...inn, deliveries };
}
