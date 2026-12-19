import type { Match } from '../types';
import { matchFlow, type OverSnap } from './overs';

/** Expand recorded overs into one authoritative step per delivery. Old saves keep one step per estimated over. */
export function matchTimeline(match: Match): OverSnap[] {
  const timeline: OverSnap[] = [];
  const previous: (OverSnap | undefined)[] = [];
  for (const over of matchFlow(match)) {
    const before = previous[over.innings];
    if (!over.deliveries?.length) {
      timeline.push(over);
    } else {
      let runs = before?.runs ?? 0, wickets = before?.wickets ?? 0, balls = before?.balls ?? 0;
      let inOver = 0, wktsInOver = 0;
      over.deliveries.forEach((ball, index) => {
        runs += ball.runs; inOver += ball.runs;
        if (ball.wicket) { wickets++; wktsInOver++; }
        if (!ball.extra) balls++;
        timeline.push({ ...over, runs, wickets, balls, inOver, wktsInOver, last: over.last && index === over.deliveries!.length - 1, deliveries: over.deliveries!.slice(0, index + 1) });
      });
    }
    previous[over.innings] = over;
  }
  return timeline;
}

/** Collapse partial snapshots so the HUD sees each over exactly once, without future deliveries. */
export function revealedTimeline(timeline: OverSnap[], step: number): OverSnap[] {
  const overs: OverSnap[] = [];
  for (const snap of timeline.slice(0, Math.max(0, Math.min(timeline.length, Math.floor(step))))) {
    const last = overs[overs.length - 1];
    if (last && last.innings === snap.innings && last.over === snap.over) overs[overs.length - 1] = snap;
    else overs.push(snap);
  }
  return overs;
}

/** Translate legacy over-based saved playback positions to delivery steps. */
export function oldOverStep(match: Match, step: number): number {
  const overs = matchFlow(match);
  const count = overs.slice(0, Math.max(0, Math.floor(step))).reduce((total, over) => total + (over.deliveries?.length || 1), 0);
  return step >= overs.length && overs.length > 0 ? count + 1 : count;
}
