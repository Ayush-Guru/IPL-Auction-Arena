import type { GameState, Team } from '../types';
import { STORAGE_KEY } from './constants';
import type { GameOptions } from './auction';
import { teamPreset } from '../data/teams';

const ROOM_KEY = 'ipl-auction-room-v1';
const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** What the host needs to reopen the same room after a reload or a lost tab. */
export interface RoomSession {
  savedAt?: number;
  code: string;
  inviteToken?: string;
  team: number;
  name: string;
  opts: GameOptions;
  state: GameState | null;
  seats: { team: number; name: string }[];
  lobbyFill?: 'all' | 'some' | 'none';
  lobbyBots?: Record<number, boolean>;
}

function fixTeams(teams: Team[]): Team[] {
  return teams.map((t, i) => {
    const preset = teamPreset(i);
    return {
      name: t.name ?? preset.name,
      owner: t.owner ?? '',
      city: t.city ?? preset.city,
      venue: t.venue ?? preset.venue,
      pitch: t.pitch ?? preset.pitch,
      color: t.color ?? preset.color,
      bot: Boolean(t.bot),
    };
  });
}

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw) as GameState;
    if (state.v !== 1 || !Array.isArray(state.teams) || state.teams.length < 2) return null;
    if (!state.pool) state.pool = 'mixed';
    if (typeof state.bidTimer !== 'number') state.bidTimer = 10;
    if (typeof state.playedCount !== 'number') state.playedCount = 0;
    if (!state.botLevel) state.botLevel = 'hard';
    state.teams = fixTeams(state.teams);
    if (!Array.isArray(state.sets) || state.sets.length === 0) {
      state.sets = [{ name: 'All players', from: 0, to: state.lots.length }];
    }
    if (!Array.isArray(state.lineups)) state.lineups = state.teams.map(() => null);
    if (typeof state.selecting !== 'number') state.selecting = 0;
    // Seasons saved before live matches have no fixture list. Start the season again.
    if (state.season && (!Array.isArray(state.season.fixtures) || !Array.isArray(state.season.teams))) {
      state.season = null;
      state.phase = 'squads';
      state.playedCount = 0;
    }
    state.season?.matches.forEach((m) => {
      if (!m.venue) m.venue = '';
      if (!m.city) m.city = '';
      if (!m.pitch) m.pitch = 'Balanced';
    });
    return state;
  } catch {
    return null;
  }
}

export function saveGame(state: GameState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked */
  }
}

export function clearGame() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function saveRoomSession(session: RoomSession) {
  try {
    if (session.state?.phase === 'results') { localStorage.removeItem(ROOM_KEY); return; }
    localStorage.setItem(ROOM_KEY, JSON.stringify({ ...session, savedAt: Date.now() }));
  } catch {
    /* storage full or blocked */
  }
}

export function loadRoomSession(): RoomSession | null {
  try {
    const raw = localStorage.getItem(ROOM_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as RoomSession;
    if (!s || typeof s.savedAt !== 'number' || !Number.isFinite(s.savedAt) || s.savedAt > Date.now() + 60_000 || Date.now() - s.savedAt > ROOM_TTL_MS || s.state?.phase === 'results') { localStorage.removeItem(ROOM_KEY); return null; }
    if (!s || typeof s.code !== 'string' || !(/^(?:\d{8}|\d{6}|[A-Z0-9]{4})$/i.test(s.code)) || typeof s.team !== 'number') return null;
    if (!s.opts || !Array.isArray(s.opts.teams)) return null;
    return s;
  } catch {
    return null;
  }
}

export function clearRoomSession() {
  try {
    localStorage.removeItem(ROOM_KEY);
  } catch {
    /* ignore */
  }
}
