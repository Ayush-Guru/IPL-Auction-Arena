import { restoreInnings } from './delivery-archive';
import type { Delivery, Innings, Match } from '../types';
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
  /** Actual deliveries, absent for older saved matches. */
  deliveries?: Delivery[];
}

/**
 * Use actual simulated deliveries. Older saved games have totals only, so they
 * fall back to a stable approximate timeline that ends on the correct score.
 */
export function inningsFlow(matchId: string, inningsIndex: 0 | 1, inn: Innings): OverSnap[] {
  inn = restoreInnings(inn, matchId, inningsIndex);
  if (inn.deliveries?.length) {
    const out: OverSnap[] = [];
    let runs = 0, wickets = 0, balls = 0, overRuns = 0, overWickets = 0;
    let deliveries: Delivery[] = [];
    inn.deliveries.forEach((delivery, i) => {
      deliveries.push(delivery);
      runs += delivery.runs;
      overRuns += delivery.runs;
      if (delivery.wicket) { wickets++; overWickets++; }
      if (!delivery.extra) balls++;
      const last = i === inn.deliveries!.length - 1;
      if ((!delivery.extra && balls % 6 === 0) || last) {
        out.push({ innings: inningsIndex, teamId: inn.teamId, over: Math.max(1, Math.ceil((balls + (delivery.extra ? 1 : 0)) / 6)), runs, wickets, balls, inOver: overRuns, wktsInOver: overWickets, last, deliveries });
        deliveries = [];
        overRuns = 0;
        overWickets = 0;
      }
    });
    return out;
  }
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
