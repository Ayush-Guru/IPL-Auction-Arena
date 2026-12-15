import type { Delivery, Innings } from '../types';

export interface LiveBatter {
  playerId: string;
  runs: number;
  balls: number;
  onStrike: boolean;
}

export interface LiveBowler {
  playerId: string;
  balls: number;
  runs: number;
  wickets: number;
}

/** Reconstruct only what has actually happened so far, never the final scorecard. */
export function currentPlayers(innings: Innings, deliveries: Delivery[]): { batters: LiveBatter[]; bowler: LiveBowler | null } {
  const order = innings.batting.map((row) => row.playerId);
  let striker: string | undefined = order[0];
  let nonStriker: string | undefined = order[1];
  let next = 2;
  let legalBalls = 0;
  const batting = new Map<string, { runs: number; balls: number }>();
  const bowling = new Map<string, LiveBowler>();
  for (const ball of deliveries) {
    const bat = batting.get(ball.batterId) ?? { runs: 0, balls: 0 };
    const bowl = bowling.get(ball.bowlerId) ?? { playerId: ball.bowlerId, balls: 0, runs: 0, wickets: 0 };
    bowl.runs += ball.runs;
    if (!ball.extra) {
      legalBalls++;
      bowl.balls++;
      bat.balls++;
      bat.runs += ball.runs;
      if (ball.wicket) {
        bowl.wickets++;
        striker = order[next++];
      } else if (ball.runs % 2 === 1) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
    batting.set(ball.batterId, bat);
    bowling.set(ball.bowlerId, bowl);
    if (!ball.extra && legalBalls % 6 === 0) [striker, nonStriker] = [nonStriker, striker];
  }
  const allOut = deliveries.filter((ball) => ball.wicket).length >= 10;
  const batters = allOut ? [] : [{ id: striker, onStrike: true }, { id: nonStriker, onStrike: false }]
    .filter((entry): entry is { id: string; onStrike: boolean } => Boolean(entry.id))
    .map(({ id, onStrike }) => ({ playerId: id, ...(batting.get(id) ?? { runs: 0, balls: 0 }), onStrike }));
  const last = deliveries[deliveries.length - 1];
  return { batters, bowler: last ? bowling.get(last.bowlerId) ?? null : null };
}

/** A running partnership and boundary count from revealed deliveries only. */
export function liveInsights(deliveries: Delivery[]) {
  let partnershipRuns = 0, partnershipBalls = 0, fours = 0, sixes = 0, dots = 0;
  for (const ball of deliveries) {
    if (!ball.extra && !ball.wicket) {
      if (ball.runs === 4) fours++;
      if (ball.runs === 6) sixes++;
      if (ball.runs === 0) dots++;
    }
    if (ball.wicket) {
      partnershipRuns = 0;
      partnershipBalls = 0;
    } else {
      partnershipRuns += ball.runs;
      if (!ball.extra) partnershipBalls++;
    }
  }
  return { partnershipRuns, partnershipBalls, fours, sixes, dots };
}

/** Recent momentum uses only over snapshots already shown to the viewer. */
export function recentMomentum(overs: { inOver: number; wktsInOver: number }[]) {
  const recent = overs.slice(-3);
  const runs = recent.reduce((n, over) => n + over.inOver, 0);
  const wickets = recent.reduce((n, over) => n + over.wktsInOver, 0);
  const label = wickets >= 2 ? 'WICKETS TUMBLING' : runs >= recent.length * 10 ? 'BOUNDARY SURGE' : runs <= recent.length * 5 ? 'BOWLING PRESSURE' : 'MATCH IN THE BALANCE';
  return { runs, wickets, overs: recent.length, label };
}
