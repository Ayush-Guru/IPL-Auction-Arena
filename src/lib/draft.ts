import type { AuctionSet, GameState, Player } from '../types';
import { duelLots } from './duel';

/** 12 matched pairs, with enough bowling, a keeper, and balanced nationality for both teams. */
export function draftLots(pool: Player[], rng: () => number): { lots: string[]; sets: AuctionSet[] } {
  const { lots } = duelLots(pool, 2, rng);
  return { lots, sets: [{ name: 'GOATED IPL draft', from: 0, to: lots.length }] };
}
export function draftTurn(s: GameState): number {
  return s.order[Math.floor(s.lotIndex / 2) % 2];
}
export function draftCards(s: GameState): string[] { return s.lots.slice(s.lotIndex, s.lotIndex + 2); }
/** The current team keeps the selected card; the opponent receives the other. */
export function draftChoose(s: GameState, teamId: number, playerId: string): GameState {
  if (s.roomPausedAt !== undefined) return s;
  if (s.mode !== 'draft' || s.phase !== 'auction' || s.teams.length !== 2 || teamId !== draftTurn(s)) return s;
  const cards = draftCards(s);
  if (cards.length !== 2 || !cards.includes(playerId) || s.squads.some(roster => roster.length >= 12)) return s;
  const n = structuredClone(s);
  const otherTeam = teamId === 0 ? 1 : 0;
  const other = cards.find(id => id !== playerId)!;
  n.squads[teamId].push(playerId);
  n.squads[otherTeam].push(other);
  const round = Math.floor(s.lotIndex / 2) + 1;
  n.history.push({ playerId, teamId, price: 0, round }, { playerId: other, teamId: otherTeam, price: 0, round });
  n.log.push(`Draft round ${round}: ${n.teams[teamId].name} picked ${playerId}; ${n.teams[otherTeam].name} received ${other}.`);
  n.lotIndex += 2;
  delete n.draftChoice;
  if (n.lotIndex >= n.lots.length) {
    n.phase = 'squads';
    delete n.draftDeadlineMs;
    n.notices = ['Draft complete: each team selected six times and received 12 players.'];
  } else {
    n.draftDeadlineMs = Date.now() + (n.draftPickSeconds ?? 30) * 1000;
  }
  return n;
}
