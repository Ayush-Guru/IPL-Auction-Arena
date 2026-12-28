import type { GameState } from '../types';
import { hashSeed } from './rng';
import { playerById } from './players';

const KEY = 'ipl-manager-career-v1';
export interface CareerEntry {
  id: string;
  manager: string;
  team: string;
  wins: number;
  matches: number;
  champion: boolean;
  awards: string[];
  biggestSigning?: string;
}

export function careerEntry(state: GameState, teamId: number): CareerEntry | null {
  const season = state.season, team = state.teams[teamId];
  if (!season || !team || season.champion < 0 || team.bot) return null;
  const matches = season.matches.filter(m => m.home === teamId || m.away === teamId);
  const wins = matches.filter(m => m.winner === teamId).length;
  const champion = season.champion === teamId;
  const signing = state.history.filter(h => h.teamId === teamId && h.price > 0).sort((a, b) => b.price - a.price)[0];
  const awards = [
    ...(champion ? ['Champion'] : []),
    ...(matches.length > 0 && wins === matches.length ? ['Perfect campaign'] : []),
    ...(wins >= 3 ? ['Three wins'] : []),
    ...(signing && signing.price >= 10 ? ['Marquee signing'] : []),
  ];
  const fingerprint = JSON.stringify([season.seed, team.name, team.owner, season.teams.find(t => t.id === teamId)?.xi]);
  return { id: String(hashSeed(fingerprint)), manager: team.owner || 'Manager', team: team.name, wins, matches: matches.length,
    champion, awards, ...(signing ? { biggestSigning: playerById(signing.playerId).name } : {}) };
}

export function loadCareer(): CareerEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((e): e is CareerEntry => !!e && typeof e.id === 'string' && Array.isArray(e.awards)) : [];
  } catch { return []; }
}

export function recordCareer(entry: CareerEntry): void {
  try {
    const previous = loadCareer();
    if (previous.some(e => e.id === entry.id)) return;
    localStorage.setItem(KEY, JSON.stringify([entry, ...previous].slice(0, 100)));
  } catch { /* Career storage is optional in private browsing. */ }
}
