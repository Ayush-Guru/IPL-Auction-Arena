import type { AuctionMode, GameState } from '../types';
import { careerEntry } from './career';
import { playerById } from './players';

export interface CampaignRecord {
  id: string; date: string; mode: AuctionMode; team: string; manager: string;
  wins: number; matches: number; champion: boolean; awards: string[]; squad: string[];
  spend: number; biggestSigning?: string; games: MatchHistoryRecord[];
}
export interface MatchHistoryRecord {
  id: string; date: string; mode: AuctionMode; team: string; opponent: string;
  result: 'win' | 'loss' | 'tie'; scores: string; outcome: string; potm: string;
}
export interface ManagerProfile {
  name: string; favouriteTeam: string; avatar: string;
  records: CampaignRecord[]; gameHistory: MatchHistoryRecord[]; seen: string[];
  totals: { campaigns: number; matches: number; wins: number; trophies: number; streak: number; bestStreak: number };
  modes: Partial<Record<AuctionMode, { played: number; won: number }>>;
}

export const emptyProfile = (): ManagerProfile => ({ name: '', favouriteTeam: 'CSK', avatar: 'crown', records: [], gameHistory: [], seen: [],
  totals: { campaigns: 0, matches: 0, wins: 0, trophies: 0, streak: 0, bestStreak: 0 }, modes: {} });

export function campaignRecord(state: GameState, teamId: number): CampaignRecord | null {
  const career = careerEntry(state, teamId);
  const team = state.teams[teamId];
  if (!career || !state.season || !team) return null;
  const squad = state.squads[teamId] ?? [];
  const date = new Date().toISOString();
  const games = state.season.matches.filter(match => match.home === teamId || match.away === teamId).map(match => {
    const side = match.home === teamId ? match.away : match.home;
    const ownScore = match.innings.find(inn => inn.teamId === teamId);
    const otherScore = match.innings.find(inn => inn.teamId === side);
    return { id: `${state.season!.seed}:${match.id}:${teamId}`, date, mode: state.mode, team: team.name,
      opponent: state.teams[side]?.name ?? 'Opponent', result: match.winner === null ? 'tie' as const : match.winner === teamId ? 'win' as const : 'loss' as const,
      scores: `${ownScore?.runs ?? 0}/${ownScore?.wickets ?? 0} · ${otherScore?.runs ?? 0}/${otherScore?.wickets ?? 0}`,
      outcome: match.result, potm: playerById(match.potm).name };
  });
  return { ...career, date: new Date().toISOString(), mode: state.mode, squad: [...squad],
    spend: state.history.filter(lot => lot.teamId === teamId).reduce((sum, lot) => sum + lot.price, 0), games };
}

export function addCampaign(profile: ManagerProfile, record: CampaignRecord): ManagerProfile {
  if (profile.seen.includes(record.id)) return profile;
  const previousGames = profile.gameHistory ?? [];
  const gameIds = new Set(previousGames.map(game => game.id));
  const games = [...record.games.filter(game => !gameIds.has(game.id)), ...previousGames].slice(0, 100);
  const t = profile.totals, streak = record.champion ? t.streak + 1 : 0;
  const mode = profile.modes[record.mode] ?? { played: 0, won: 0 };
  return { ...profile, records: [record, ...profile.records].slice(0, 20), gameHistory: games, seen: [record.id, ...profile.seen].slice(0, 500),
    totals: { campaigns: t.campaigns + 1, matches: t.matches + record.matches, wins: t.wins + record.wins,
      trophies: t.trophies + Number(record.champion), streak, bestStreak: Math.max(t.bestStreak, streak) },
    modes: { ...profile.modes, [record.mode]: { played: mode.played + 1, won: mode.won + Number(record.champion) } } };
}

const GUEST_KEY = 'guru-manager-profile-v1';
export function readGuestProfile(): ManagerProfile {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_KEY) ?? 'null');
    return value?.totals && Array.isArray(value.records) && Array.isArray(value.seen)
      ? { ...emptyProfile(), ...value, totals: { ...emptyProfile().totals, ...value.totals }, gameHistory: Array.isArray(value.gameHistory) ? value.gameHistory : [], modes: value.modes ?? {} }
      : emptyProfile();
  }
  catch { return emptyProfile(); }
}
export function writeGuestProfile(profile: ManagerProfile) {
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(profile)); } catch { /* storage may be unavailable */ }
}
