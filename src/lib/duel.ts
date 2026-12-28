import type { AuctionSet, GameState, Player } from '../types';
import { MIN_SQUAD, RESERVE } from './constants';
import { round2 } from './format';
import { shuffle } from './rng';
import { isOverseas } from './squad';
import { addContest } from './team-development';

/** Each batch shares nationality and role, so even fallback assignments build legal squads. */
export function duelLots(pool: Player[], count: number, rng: () => number): { lots: string[]; sets: AuctionSet[] } {
  const available = shuffle(pool, rng);
  const lots: string[] = [];
  const take = (role: (p: Player) => boolean, overseas: boolean) => {
    const picked = available.filter(p => isOverseas(p) === overseas && role(p)).slice(0, count);
    if (picked.length !== count) throw new Error('Not enough players to create a balanced Duel draft.');
    picked.forEach(p => { lots.push(p.id); available.splice(available.indexOf(p), 1); });
  };
  const bowl = (p: Player) => p.role === 'Bowler';
  const ar = (p: Player) => p.role === 'All-rounder';
  const bat = (p: Player) => p.role === 'Batter';
  // Four bowling rounds, two all-rounder rounds, keeper, then five batter rounds.
  // Every round has one nationality, guaranteeing 8 Indian and 4 overseas players.
  for (let i = 0; i < 2; i++) take(bowl, false);
  for (let i = 0; i < 2; i++) take(bowl, true);
  for (let i = 0; i < 2; i++) take(ar, false);
  take(p => p.role === 'Wicketkeeper', false);
  for (let i = 0; i < 3; i++) take(bat, false);
  for (let i = 0; i < 2; i++) take(bat, true);
  return { lots, sets: [{ name: 'Duel draft', from: 0, to: lots.length }] };
}

export function duelCards(s: GameState): string[] {
  return s.lots.slice(s.lotIndex, s.lotIndex + s.teams.length);
}
export function duelMax(s: GameState, team: number): number {
  if (!s.squads[team] || !Number.isFinite(s.purses[team])) return 0;
  return Math.max(0, round2(s.purses[team] - RESERVE * Math.max(0, MIN_SQUAD - s.squads[team].length - 1)));
}
export const DUEL_RESULT_MS = 12000;
export function duelBid(s: GameState, team: number, playerId: string, amount: number, now = Date.now()): GameState {
  if (s.roomPausedAt !== undefined || s.mode !== 'duel' || s.phase !== 'auction' || s.duelResults || (s.duelDeadlineMs !== undefined && now >= s.duelDeadlineMs) || !s.teams[team] || !duelCards(s).includes(playerId)) return s;
  if (!Number.isFinite(amount) || amount < RESERVE || amount > duelMax(s, team) || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7) return s;
  return { ...s, duelBids: { ...s.duelBids, [team]: { playerId, amount: round2(amount) } } };
}
export function duelReady(s: GameState): boolean {
  return s.mode === 'duel' && s.teams.every((_, i) => Boolean(s.duelBids?.[i]));
}
/** Direct winners first; remaining teams, in bid/rotating-priority order, receive remaining cards in display order. */
export function revealDuel(s: GameState, now = Date.now()): GameState {
  if (s.phase !== 'auction' || s.duelResults || !duelReady(s)) return s;
  const cards = duelCards(s);
  if (cards.length !== s.teams.length) return s;
  const priority = s.order.slice((s.lotIndex / s.teams.length) % s.teams.length).concat(s.order.slice(0, (s.lotIndex / s.teams.length) % s.teams.length));
  const order = s.teams.map((_, i) => i).sort((a, b) => Number(Boolean(s.duelBids![a]!.auto)) - Number(Boolean(s.duelBids![b]!.auto)) || s.duelBids![b]!.amount - s.duelBids![a]!.amount || priority.indexOf(a) - priority.indexOf(b));
  const used = new Set<string>();
  const assigned = new Map<number, string>();
  for (const team of order) { const pick = s.duelBids![team]!.playerId; if (!s.duelBids![team]!.auto && !used.has(pick)) { used.add(pick); assigned.set(team, pick); } }
  for (const team of order) if (!assigned.has(team)) { const card = cards.find(id => !used.has(id))!; used.add(card); assigned.set(team, card); }
  const n = structuredClone(s);
  for (let a = 0; a < s.teams.length; a++) for (let b = a + 1; b < s.teams.length; b++) {
    const first = s.duelBids?.[a], second = s.duelBids?.[b];
    if (first && second && !first.auto && !second.auto && first.playerId === second.playerId)
      n.rivalries = addContest(n.rivalries, a, b, s.lotIndex);
  }
  n.duelNextMs = now + DUEL_RESULT_MS;
  delete n.duelDeadlineMs;
  n.duelResults = s.teams.map((_, teamId) => {
    const bid = s.duelBids![teamId]!;
    const playerId = assigned.get(teamId)!;
    n.squads[teamId].push(playerId);
    n.purses[teamId] = round2(n.purses[teamId] - bid.amount);
    n.history.push({ playerId, teamId, price: bid.amount, round: s.lotIndex / s.teams.length + 1 });
    return { teamId, playerId, selectedId: bid.auto ? playerId : bid.playerId, amount: bid.amount, fallback: !bid.auto && playerId !== bid.playerId, auto: bid.auto || undefined };
  });
  return n;
}
/** Settle missing seats at the reserve after all real bids, so a timeout never displaces a real bidder. */
export function expireDuel(s: GameState, now = Date.now()): GameState {
  if (s.mode !== 'duel' || s.phase !== 'auction' || s.duelResults || s.duelDeadlineMs === undefined || now < s.duelDeadlineMs) return s;
  const cards = duelCards(s);
  if (cards.length !== s.teams.length) return s;
  const bids = { ...s.duelBids };
  s.teams.forEach((_, i) => { if (!bids[i]) bids[i] = { playerId: cards[0], amount: RESERVE, auto: true }; });
  return revealDuel({ ...s, duelBids: bids }, now);
}
export function setDuelSeconds(s: GameState, seconds: number, now = Date.now()): GameState {
  if (s.mode !== 'duel' || s.phase !== 'auction' || ![10, 20, 30].includes(seconds)) return s;
  const duelSeconds = seconds as 10 | 20 | 30;
  return { ...s, duelSeconds, ...(!s.duelResults ? { duelDeadlineMs: now + seconds * 1000 } : {}) };
}
export function nextDuel(s: GameState, now = Date.now()): GameState {
  if (s.mode !== 'duel' || !s.duelResults || s.phase !== 'auction') return s;
  const n = structuredClone(s);
  n.lotIndex += n.teams.length;
  n.duelBids = {};
  delete n.duelResults;
  delete n.duelNextMs;
  n.duelDeadlineMs = now + (n.duelSeconds ?? 30) * 1000;
  if (n.lotIndex >= n.lots.length) { n.phase = 'squads'; delete n.duelDeadlineMs; n.notices = ['Duel complete: each team received one player per round at its own bid.']; }
  return n;
}
