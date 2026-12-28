import type { AuctionRivalry, Match, SeasonTeam } from '../types';
import { playerById } from './players';
import { isSpinner } from './sets';
import { isBowlingOption } from './squad';

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Small, transparent bonuses for complementary XI composition. */
export function teamChemistry(ids: string[]) {
  const players = ids.map(playerById);
  const batters = players.filter(p => p.role === 'Batter' || p.role === 'Wicketkeeper' || p.role === 'All-rounder');
  const bowling = players.filter(isBowlingOption);
  const left = batters.filter(p => p.battingHand === 'Left').length;
  const spin = bowling.filter(isSpinner).length;
  const pace = bowling.length - spin;
  const battingBalance = batters.length >= 4 && left > 0 && left < batters.length;
  const bowlingBalance = spin > 0 && pace > 0;
  const score = clamp(40 + Math.min(batters.length, 6) * 4 + Math.min(bowling.length, 5) * 4
    + Number(battingBalance) * 8 + Number(bowlingBalance) * 8, 0, 100);
  return {
    score,
    batting: battingBalance ? 1.015 : 1,
    bowling: bowlingBalance ? 1.015 : 1,
    notes: [
      battingBalance ? 'Left–right batting mix' : 'Consider a left–right batting mix',
      bowlingBalance ? 'Pace and spin covered' : 'Consider both pace and spin',
    ],
  };
}

/** Form uses the last three completed matches for the player’s own team. */
export function seasonForm(team: SeasonTeam, matches: Match[]): Record<string, number> {
  const recent = matches.filter(m => m.home === team.id || m.away === team.id).slice(-3).reverse();
  const own = new Set([...team.xi, ...(team.impact ? [team.impact] : [])]);
  const totals = new Map<string, { sum: number; weight: number }>();
  recent.forEach((match, index) => {
    const weight = 3 - index;
    const add = (id: string, value: number) => {
      if (!own.has(id)) return;
      const old = totals.get(id) ?? { sum: 0, weight: 0 };
      totals.set(id, { sum: old.sum + clamp(value, -1, 1) * weight, weight: old.weight + weight });
    };
    match.innings.forEach(inn => {
      inn.batting.forEach(row => { if (row.balls >= 5) add(row.playerId, (row.runs / row.balls - 1.2) / 1.5); });
      inn.bowling.forEach(row => { if (row.balls >= 6) add(row.playerId, (row.wickets * 5 - row.runs / 6 + 1) / 6); });
    });
  });
  return Object.fromEntries([...totals].map(([id, value]) => [id, Math.round(10000 * 0.025 * value.sum / (value.weight + 3)) / 10000]));
}

export function skillMultiplier(team: SeasonTeam, playerId: string, discipline: 'batting' | 'bowling', xi = team.xi): number {
  const chemistry = teamChemistry(xi)[discipline];
  return chemistry * (1 + clamp(team.form?.[playerId] ?? 0, -0.025, 0.025));
}

/** Count each pair at most once per auction lot. */
export function addContest(previous: AuctionRivalry[] | undefined, a: number, b: number, lot: number): AuctionRivalry[] {
  const low = Math.min(a, b), high = Math.max(a, b);
  if (low === high) return previous ?? [];
  const list = previous ?? [];
  const found = list.find(r => r.a === low && r.b === high);
  if (found?.lastLot === lot) return list;
  return found ? list.map(r => r === found ? { ...r, contests: r.contests + 1, lastLot: lot } : r)
    : [...list, { a: low, b: high, contests: 1, lastLot: lot }];
}
