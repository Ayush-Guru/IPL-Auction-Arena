import type { Innings, Match } from '../types';
import { hashSeed, mulberry32 } from './rng';

/** One step of a match: the state of an innings after a given over. */
export interface OverSnap {
  innings: 0 | 1;
  teamId: number;
  over: number;
  runs: number;
  wickets: number;
  balls: number;
  /** Runs scored in this over. */
  inOver: number;
  /** Wickets lost in this over. */
  wktsInOver: number;
  /** True when this over finished the innings. */
  last: boolean;
}

/**
 * Rebuild a per-over timeline from the innings total.
 * The run and wicket spread is stable for a given match, and the last over
 * always lands on the exact score, so the card never shows a wrong total.
 */
export function inningsFlow(matchId: string, inningsIndex: 0 | 1, inn: Innings): OverSnap[] {
  const balls = inn.balls;
  const overs = Math.max(1, Math.ceil(balls / 6));
  const rng = mulberry32(hashSeed(`${matchId}:overs:${inningsIndex}:${inn.teamId}`));

  const weights = Array.from({ length: overs }, () => 0.65 + rng() * 0.7);
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const runsByOver: number[] = [];
  let made = 0;
  weights.forEach((w, i) => {
    const left = inn.runs - made;
    const share = i === overs - 1 ? left : Math.min(left, Math.round((inn.runs * w) / weightSum));
    runsByOver.push(share);
    made += share;
  });

  const wktsByOver = new Array<number>(overs).fill(0);
  let wicketsLeft = inn.wickets;
  let guard = 0;
  while (wicketsLeft > 0 && guard++ < 400) {
    const at = Math.floor(rng() * overs);
    if (wktsByOver[at] >= 3) continue;
    wktsByOver[at]++;
    wicketsLeft--;
  }

  const out: OverSnap[] = [];
  let runs = 0;
  let wkts = 0;
  for (let i = 0; i < overs; i++) {
    runs += runsByOver[i];
    wkts = Math.min(inn.wickets, wkts + wktsByOver[i]);
    const isLast = i === overs - 1;
    out.push({
      innings: inningsIndex,
      teamId: inn.teamId,
      over: i + 1,
      runs,
      wickets: wkts,
      balls: isLast ? balls : (i + 1) * 6,
      inOver: runsByOver[i],
      wktsInOver: wktsByOver[i],
      last: isLast,
    });
  }
  return out;
}

/** The full over-by-over run of a match: first innings, then the chase. */
export function matchFlow(match: Match): OverSnap[] {
  return [
    ...inningsFlow(match.id, 0, match.innings[0]),
    ...inningsFlow(match.id, 1, match.innings[1]),
  ];
}
