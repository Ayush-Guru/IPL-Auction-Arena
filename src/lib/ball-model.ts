import type { Player } from '../types';

/** Shared baseline for simulated and interactive deliveries. Modes apply their own tactics. */
export function ballSkills(batter: Player, bowler: Player, battingAtHome: boolean, bowlingAtHome: boolean, battingModifier = 1, bowlingModifier = 1) {
  return {
    batting: Math.min(1, ((batter.batting * 0.55 + batter.t20 * 0.45) / 100) * (battingAtHome ? 1.02 : 1) * battingModifier),
    bowling: Math.min(1, ((bowler.bowling * 0.72 + bowler.t20 * 0.2 + bowler.fielding * 0.08) / 100) * (bowlingAtHome ? 1.02 : 1) * bowlingModifier),
  };
}

export function wicketProbability(wicketPitch: number, style: number, batting: number, bowling: number, catching: number, risk: number, maximum: number): number {
  return Math.max(0.012, Math.min(maximum, 0.042 * wicketPitch * Math.pow(style, 0.9) * (0.55 + 0.9 * bowling) * (1.4 - 0.75 * batting) * catching * risk));
}

/** Base weights for 0, 1, 2, 3, 4 and 6 before tactics are applied. */
export function baseRunWeights(batting: number, bowling: number, pitchRuns: number): number[] {
  const dot = Math.max(0.04, (0.46 - 0.2 * batting + 0.08 * bowling) / pitchRuns);
  const boundary = Math.pow(pitchRuns, 1.3);
  return [dot, 0.3, 0.1, 0.012, (0.06 + 0.06 * batting) * boundary, (0.03 + 0.05 * batting) * boundary];
}

/** One weighted choice, using exactly one random draw in either engine. */
export function sampleRuns(weights: number[], random: () => number): number {
  const values = [0, 1, 2, 3, 4, 6];
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  let index = 0;
  while (index < weights.length - 1 && roll > weights[index]) roll -= weights[index++];
  return values[index];
}

/** Shared wide-ball rule and chase run accounting. */
export function isWide(extras: number, random: () => number): boolean {
  return extras < 12 && random() < 0.027;
}
export function runsTowardTarget(runs: number, current: number, target: number | null): number {
  return target !== null && runs < 4 ? Math.max(0, Math.min(runs, target - current)) : runs;
}
