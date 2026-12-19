import type { Match } from '../types';
import { matchFlow } from './overs';
import { shotTarget } from './stadium-geometry';

/** Analysis is for completed matches only. Legacy overs are clearly marked estimated. */
export function matchAnalysis(match: Match) {
  const overs = matchFlow(match);
  const shots = overs.flatMap(over => (over.deliveries ?? []).flatMap((ball, index) => {
    if (ball.extra || ball.wicket || ball.runs <= 0) return [];
    const position = shotTarget(ball, `${over.innings}-${over.over}-${index}`);
    return [{ innings: over.innings, batterId: ball.batterId, runs: ball.runs, ...position }];
  }));
  const sectors = ([0, 1] as const).flatMap(innings => Array.from({ length: 8 }, (_, sector) => {
    const matching = shots.filter(shot => {
      const degrees = Math.atan2((shot.y - .5) / .34, (shot.x - .5) / .43) * 180 / Math.PI;
      const bucket = Math.floor(((degrees + 360 + 22.5) % 360) / 45);
      return shot.innings === innings && bucket === sector;
    });
    return { innings, sector, shots: matching.length, runs: matching.reduce((sum, shot) => sum + shot.runs, 0) };
  }));
  return {
    legacy: overs.some(over => !over.deliveries?.length),
    overs: overs.map(over => ({ innings: over.innings, teamId: over.teamId, over: over.over, runs: over.inOver, wickets: over.wktsInOver, cumulative: over.runs })),
    shots,
    sectors,
  };
}
