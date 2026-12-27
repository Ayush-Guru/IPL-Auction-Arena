import roulettePool from '../../data/roulette-pool.json';
import { PLAYERS } from './players';
import { slug } from './format';
import type { GameState, Lineup, Player, Role } from '../types';
import { hashSeed, mulberry32 } from './rng';

export const ROULETTE_PICK_MS = 10_000;

type RouletteCard = { team: string; name: string; role: Role; rating: number };
export const ROULETTE_CARDS = roulettePool as RouletteCard[];
const playerByName = new Map(PLAYERS.map((player) => [player.name, player]));
const cardById = new Map(ROULETTE_CARDS.map((card) => [slug(card.name), card]));
export const ROULETTE_PLAYER_IDS = ROULETTE_CARDS.map((card) => slug(card.name));
export const ROULETTE_FIXED_ORDER: Role[] = ['Batter', 'Batter', 'Batter', 'Batter', 'Batter', 'Bowler', 'Bowler', 'Bowler', 'Bowler', 'Bowler', 'All-rounder', 'All-rounder', 'All-rounder', 'Wicketkeeper', 'Wicketkeeper'];

export function rouletteFixedRole(state: GameState, teamId: number): Role | null {
  const picked = state.squads[teamId]?.length ?? 15;
  return ROULETTE_FIXED_ORDER[picked] ?? null;
}

/** Select the strongest legal XI with exactly 4 batters, 4 bowlers, 2 all-rounders and 1 keeper. */
export function pickRouletteLineup(ids: string[]): Lineup {
  const needs: { role: Role; count: number }[] = [
    { role: 'Batter', count: 4 }, { role: 'Bowler', count: 4 },
    { role: 'All-rounder', count: 2 }, { role: 'Wicketkeeper', count: 1 },
  ];
  const choose = (items: Player[], count: number): Player[][] => {
    const found: Player[][] = [];
    const walk = (start: number, chosen: Player[]) => {
      if (chosen.length === count) { found.push(chosen); return; }
      for (let i = start; i <= items.length - (count - chosen.length); i++) walk(i + 1, [...chosen, items[i]]);
    };
    walk(0, []);
    return found;
  };
  let options: { players: Player[]; overseas: number; score: number }[] = [{ players: [], overseas: 0, score: 0 }];
  for (const need of needs) {
    const candidates = ids.map(roulettePlayer).filter((player) => player.role === need.role).sort((a, b) => b.t20 - a.t20);
    const groups = choose(candidates, need.count);
    options = options.flatMap((option) => groups.map((group) => ({
      players: [...option.players, ...group],
      overseas: option.overseas + group.filter((player) => player.country !== 'India').length,
      score: option.score + group.reduce((sum, player) => sum + player.t20, 0),
    })).filter((next) => next.overseas <= 4));
  }
  const best = options.sort((a, b) => b.score - a.score)[0];
  const xi = (best?.players ?? ids.map(roulettePlayer).slice(0, 11)).map((player) => player.id);
  return { xi, impact: null };
}

export function roulettePlayer(id: string): Player {
  const card = cardById.get(id);
  const base = card && playerByName.get(card.name);
  if (!card || !base) throw new Error(`Missing Roulette player ${id}`);
  return { ...base, role: card.role, t20: card.rating };
}

export function rouletteRemaining(state: GameState): string[] {
  const taken = new Set(state.squads.flat());
  return (state.rouletteAvailableIds ?? state.lots).filter((id) => !taken.has(id));
}

export function rouletteFranchises(state: GameState): string[] {
  const remaining = rouletteRemaining(state);
  return [...new Set(ROULETTE_CARDS.filter((card) => remaining.includes(slug(card.name))).map((card) => card.team))];
}

export function rouletteRoles(state: GameState, franchise: string): Role[] {
  const remaining = new Set(rouletteRemaining(state));
  return ROULETTE_CARDS.filter((card) => card.team === franchise && remaining.has(slug(card.name))).map((card) => card.role);
}

export function rouletteOpenRoles(state: GameState, teamId: number, franchise: string): Role[] {
  const squad = state.squads[teamId] ?? [];
  const counts = new Map<Role, number>();
  squad.forEach((id) => { const role = roulettePlayer(id).role; counts.set(role, (counts.get(role) ?? 0) + 1); });
  return ROULETTE_FIXED_ORDER.filter((role) => (counts.get(role) ?? 0) < ROULETTE_FIXED_ORDER.filter((slot) => slot === role).length && rouletteCandidates(state, franchise, role, teamId).length > 0);
}

export function rouletteCandidates(state: GameState, franchise: string, role: Role, teamId?: number): string[] {
  const remaining = new Set(rouletteRemaining(state));
  const overseas = teamId === undefined ? 0 : (state.squads[teamId] ?? []).filter((id) => roulettePlayer(id).country !== 'India').length;
  return ROULETTE_CARDS.filter((card) => card.team === franchise && card.role === role && remaining.has(slug(card.name)) && (teamId === undefined || overseas < 6 || roulettePlayer(slug(card.name)).country === 'India')).map((card) => slug(card.name));
}

/** The wheels display the same seeded result on every device. */
export function rouletteDraw(state: GameState, turn: number): { franchise: string; role: Role } | null {
  const franchises = rouletteFranchises(state).filter(name => state.rouletteStyle === 'fixed-order'
    ? Boolean(rouletteFixedRole(state, turn) && rouletteCandidates(state, name, rouletteFixedRole(state, turn)!, turn).length)
    : rouletteOpenRoles(state, turn, name).length > 0);
  if (!franchises.length) return null;
  const franchise = franchises[Math.floor(mulberry32(hashSeed(`${state.seed}:franchise:${state.history.length}:${turn}`))() * franchises.length)];
  const roles = rouletteOpenRoles(state, turn, franchise);
  const role = state.rouletteStyle === 'fixed-order' ? rouletteFixedRole(state, turn)
    : roles[Math.floor(mulberry32(hashSeed(`${state.seed}:role:${state.history.length}:${turn}:${franchise}`))() * roles.length)];
  return role && rouletteCandidates(state, franchise, role, turn).length ? { franchise, role } : null;
}

export function startRouletteRound(state: GameState, turn: number, now = Date.now()): GameState {
  if (state.mode !== 'roulette' || state.phase !== 'auction' || state.roomPausedAt !== undefined || state.rouletteTurn !== turn || state.rouletteRound) return state;
  const draw = rouletteDraw(state, turn);
  if (!draw) return state;
  return { ...state, rouletteRound: { teamId: turn, ...draw, deadlineMs: now + ROULETTE_PICK_MS }, rouletteStart: undefined };
}

/** The timeout uses the same available cards shown to the player. */
export function finishRouletteRound(state: GameState, playerId?: string, now = Date.now()): GameState {
  const round = state.rouletteRound;
  if (!round || state.roomPausedAt !== undefined || round.teamId !== state.rouletteTurn) return state;
  const candidates = rouletteCandidates(state, round.franchise, round.role, round.teamId);
  if (!candidates.length) return state;
  if (playerId !== undefined && (now >= round.deadlineMs || !candidates.includes(playerId))) return state;
  if (playerId === undefined && now < round.deadlineMs) return state;
  const rng = mulberry32(hashSeed(`${state.seed}:roulette-timeout:${state.history.length}:${round.teamId}`));
  return rouletteAddPick(state, round.teamId, playerId ?? candidates[Math.floor(rng() * candidates.length)]);
}

export function rouletteAddPick(state: GameState, teamId: number, playerId: string): GameState {
  if (state.mode !== 'roulette' || state.phase !== 'auction' || state.roomPausedAt !== undefined || teamId !== state.rouletteTurn || !rouletteRemaining(state).includes(playerId)) return state;
  if ((state.squads[teamId]?.length ?? 15) >= 15) return state;
  const card = cardById.get(playerId);
  if (!card || !rouletteOpenRoles(state, teamId, card.team).includes(card.role)) return state;
  const next = structuredClone(state);
  delete next.rouletteRound;
  delete next.rouletteStart;
  delete next.rouletteChoice;
  next.squads[teamId].push(playerId);
  next.history.push({ playerId, teamId, price: 0, round: next.squads[teamId].length });
  next.log.push(`${next.teams[teamId].name} picked ${roulettePlayer(playerId).name} (${roulettePlayer(playerId).role}).`);
  const position = next.order.indexOf(teamId);
  next.rouletteTurn = next.order[(position + 1) % next.order.length];
  if (next.squads.every((squad) => squad.length >= 15)) {
    next.phase = 'squads';
    next.notices = ['Roulette complete: each team drafted 15 options. Select an XI of 4 batters, 4 bowlers, 2 all-rounders and 1 wicketkeeper. No impact player.'];
  }
  return next;
}
