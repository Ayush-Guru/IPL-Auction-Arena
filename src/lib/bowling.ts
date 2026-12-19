import type { Player } from '../types';

const MAX_BALLS = 24;
const INNINGS_BALLS = 120;

/** Available bowlers who can finish all 20 overs without consecutive overs or exceeding four. */
export function eligibleBowlers(attack: Player[], usedBalls: (id: string) => number, balls: number, lastBowler: string): Player[] {
  const eligible = attack.filter((p) => p.id !== lastBowler && usedBalls(p.id) <= MAX_BALLS - 6);
  const remainingOvers = Math.max(0, Math.ceil((INNINGS_BALLS - balls) / 6) - 1);
  const safe = eligible.filter((choice) => {
    const possible = attack.reduce((sum, p) => {
      const overs = Math.max(0, Math.floor((MAX_BALLS - usedBalls(p.id)) / 6) - (p.id === choice.id ? 1 : 0));
      const alternatingLimit = p.id === choice.id ? Math.floor(remainingOvers / 2) : Math.ceil(remainingOvers / 2);
      return sum + Math.min(overs, alternatingLimit);
    }, 0);
    return possible >= remainingOvers;
  });
  // Incomplete old squads may not have five bowlers; continue as far as possible.
  return safe.length ? safe : eligible;
}
