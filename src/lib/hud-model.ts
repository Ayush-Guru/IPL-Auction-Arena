import type { Delivery } from '../types';
import type { OverSnap } from './overs';
import { deliveryBallLabel, deliveryOutcome } from './match-events';

/** Derived only from the revealed snapshots supplied by the caller. */
export function hudModel(shown: OverSnap[]) {
  const current = shown[shown.length - 1];
  if (!current) return { current: null, dots: [], extras: 0, commentary: null, milestone: null };
  const innings = shown.filter(over => over.innings === current.innings);
  const balls = innings.flatMap(over => over.deliveries ?? []);
  const currentBalls = current.deliveries ?? [];
  const latest: Delivery | undefined = currentBalls[currentBalls.length - 1];
  const dots = currentBalls.map((ball, index) => ({ label: deliveryBallLabel(current, index), outcome: deliveryOutcome(ball), value: ball.wicket ? 'W' : ball.extra ? 'WD' : String(ball.runs), extra: Boolean(ball.extra), wicket: ball.wicket }));
  let milestone: { playerId: string; label: string } | null = null;
  if (latest && !latest.extra && !latest.wicket) {
    const total = balls.filter(ball => ball.batterId === latest.batterId && !ball.extra).reduce((sum, ball) => sum + ball.runs, 0);
    for (const threshold of [50, 100]) if (total >= threshold && total - latest.runs < threshold) milestone = { playerId: latest.batterId, label: `reaches ${threshold} runs` };
  }
  if (latest?.wicket) {
    const wickets = balls.filter(ball => ball.wicket && ball.bowlerId === latest.bowlerId).length;
    if (wickets === 5) milestone = { playerId: latest.bowlerId, label: 'takes five wickets' };
  }
  return { current, dots, extras: balls.filter(ball => ball.extra).reduce((n, ball) => n + ball.runs, 0), commentary: latest ? { ball: latest, label: deliveryBallLabel(current, currentBalls.length - 1), outcome: deliveryOutcome(latest) } : null, milestone };
}
