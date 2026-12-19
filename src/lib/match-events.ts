import type { Delivery } from '../types';
import type { OverSnap } from './overs';

export function deliveryOutcome(ball: Delivery): string {
  return ball.wicket ? 'WICKET!' : ball.extra ? 'Wide ball' : ball.runs === 6 ? 'SIX!' : ball.runs === 4 ? 'FOUR!' : ball.runs === 0 ? 'Dot ball' : `${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
}

/** Ball label within the recorded over. Wides do not increment the legal count. */
export function deliveryBallLabel(over: OverSnap, index: number): string {
  const deliveries = over.deliveries ?? [];
  const legal = deliveries.slice(0, index + 1).filter(ball => !ball.extra).length;
  return `${Math.max(0, over.over - 1)}.${legal}${deliveries[index]?.extra ? ' wd' : ''}`;
}

/** Only call with already revealed overs; future innings are never consulted. */
export function recentMatchEvents(shown: OverSnap[]) {
  return shown.slice(-4).flatMap<{ label: string; outcome: string; detail: Delivery | null; wicket: boolean }>((over) => {
    const innings = over.innings ? '2nd' : '1st';
    if (!over.deliveries) return [{ label: `${innings} · ${over.over} ov`, outcome: `${over.inOver} runs${over.wktsInOver ? ` · ${over.wktsInOver} wicket${over.wktsInOver === 1 ? '' : 's'}` : ''}`, detail: null, wicket: over.wktsInOver > 0 }];
    return over.deliveries.map((ball, index) => ({ label: `${innings} · ${deliveryBallLabel(over, index)}`, outcome: deliveryOutcome(ball), detail: ball, wicket: ball.wicket }));
  }).slice(-8).reverse();
}

/** Key moments are derived strictly from the overs already revealed, newest first. */
export function turningPoints(shown: OverSnap[], limit = 4) {
  if (limit <= 0) return [];
  return shown.flatMap((over) => (over.deliveries ?? []).flatMap((ball, index) => {
    if (!ball.wicket && (ball.extra || (ball.runs !== 4 && ball.runs !== 6))) return [];
    return [{ innings: over.innings, label: deliveryBallLabel(over, index), ball }];
  })).slice(-Math.max(0, limit)).reverse();
}
