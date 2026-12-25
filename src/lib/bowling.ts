import type { Player } from '../types';

/** Available bowlers who can complete the innings without consecutive overs or exceeding their quota. */
export function eligibleBowlers(attack: Player[], usedBalls: (id: string) => number, balls: number, lastBowler: string, totalOvers = 20): Player[] {
  const quotaBalls = Math.ceil(totalOvers / 5) * 6;
  const inningsBalls = totalOvers * 6;
  const eligible = attack.filter((p) => p.id !== lastBowler && usedBalls(p.id) <= quotaBalls - 6);
  const remainingOvers = Math.max(0, Math.ceil((inningsBalls - balls) / 6) - 1);
  const safe = eligible.filter((choice) => {
    const possible = attack.reduce((sum, p) => {
      const overs = Math.max(0, Math.floor((quotaBalls - usedBalls(p.id)) / 6) - (p.id === choice.id ? 1 : 0));
      const alternatingLimit = p.id === choice.id ? Math.floor(remainingOvers / 2) : Math.ceil(remainingOvers / 2);
      return sum + Math.min(overs, alternatingLimit);
    }, 0);
    return possible >= remainingOvers;
  });
  // Incomplete old squads may not have five bowlers; continue as far as possible.
  return safe.length ? safe : eligible;
}
