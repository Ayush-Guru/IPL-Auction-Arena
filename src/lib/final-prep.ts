import type { GameState, Season } from '../types';
import { nextFixture } from './season';
import { playerById } from './players';
import { isOverseas, squadStats } from './squad';
import { MAX_OVERSEAS_XI } from './constants';

export const FINAL_PREP_MS = 60_000;

/** Start only once and only when the final is the next scheduled match. */
export function startFinalPrep(season: Season, now = Date.now()): Season {
  const next = nextFixture(season);
  if (!next || next.stage !== 'final' || season.finalPrep?.fixtureId === next.id) return season;
  return { ...season, finalPrep: { fixtureId: next.id, deadlineMs: now + FINAL_PREP_MS } };
}

export function finalCanStart(season: Season, now = Date.now()): boolean {
  const next = nextFixture(season);
  if (!next || next.stage !== 'final') return true;
  return season.finalPrep?.fixtureId === next.id && now >= season.finalPrep.deadlineMs;
}

/** Only a permutation of the existing finalist XI may be submitted before the deadline. */
export function applyFinalOrder(state: GameState, teamId: number, order: unknown, now = Date.now()): GameState {
  const season = state.season;
  if (state.roomPausedAt !== undefined || state.phase !== 'season' || !season || !Array.isArray(order) || !order.every((id) => typeof id === 'string')) return state;
  const final = nextFixture(season);
  if (!final || final.stage !== 'final' || (teamId !== final.home && teamId !== final.away)) return state;
  if (!season.finalPrep || season.finalPrep.fixtureId !== final.id || now >= season.finalPrep.deadlineMs) return state;
  const index = season.teams.findIndex((team) => team.id === teamId);
  if (index < 0) return state;
  const old = season.teams[index].xi;
  if (old.length !== 11 || order.length !== 11 || new Set(order).size !== 11 || order.some((id) => !old.includes(id))) return state;
  if (order.every((id, i) => id === old[i])) return state;
  const teams = season.teams.map((team, i) => i === index ? { ...team, xi: [...order] as string[] } : team);
  const lineups = state.lineups.map((lineup, i) => i === teamId && lineup ? { ...lineup, xi: [...order] as string[] } : lineup);
  return { ...state, lineups, season: { ...season, teams } };
}

/** Change only the controlled finalist's impact substitute during final preparation. */
export function applyFinalImpact(state: GameState, teamId: number, impact: unknown, now = Date.now()): GameState {
  const season = state.season;
  if (state.roomPausedAt !== undefined || state.phase !== 'season' || !season || typeof impact !== 'string') return state;
  const final = nextFixture(season);
  if (!final || final.stage !== 'final' || (teamId !== final.home && teamId !== final.away)) return state;
  if (!season.finalPrep || season.finalPrep.fixtureId !== final.id || now >= season.finalPrep.deadlineMs) return state;
  const index = season.teams.findIndex((team) => team.id === teamId);
  if (index < 0) return state;
  const team = season.teams[index];
  if (!state.squads[teamId]?.includes(impact) || team.xi.includes(impact) || impact === team.impact) return state;
  if (isOverseas(playerById(impact)) && squadStats(team.xi).overseas >= MAX_OVERSEAS_XI) return state;
  const teams = season.teams.map((t, i) => i === index ? { ...t, impact } : t);
  const lineups = state.lineups.map((lineup, i) => i === teamId && lineup ? { ...lineup, impact } : lineup);
  return { ...state, lineups, season: { ...season, teams } };
}
