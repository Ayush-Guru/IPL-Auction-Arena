/* Host hand-over for the lobby.
   If the host disappears the room must not die with them: every seated guest
   keeps trying to reach the host, and after a grace period one of them claims
   the same room code and carries on. Seat order settles who moves first, so two
   guests never both own the room. Only the pre-auction lobby can move: guests
   never receive the sealed bids, so a mid-auction takeover could leak or lose
   information — there the room simply waits for the host to come back. */
import type { Lobby } from './room';
import type { RoomSettings } from './room-settings';

/** How long the host may stay silent before anyone may claim the room. */
export const HOST_GRACE_MS = 9000;
/** Extra wait per seat, so the lowest active seat claims first. */
export const TAKEOVER_STEP_MS = 1200;

export interface TakeoverSeat {
  code: string;
  hostTeam: number;
  hostName: string;
  teams: { name: string; color: string; preset?: number }[];
  seats: { team: number; name: string }[];
  settings?: RoomSettings;
}

/** Seat order decides the claim order: seat 0 waits least, seat 9 waits longest. */
export function takeoverDelay(seat: number, grace = HOST_GRACE_MS, step = TAKEOVER_STEP_MS): number {
  const safe = Number.isFinite(seat) && seat >= 0 ? Math.floor(seat) : 0;
  return grace + safe * step;
}

/** Only a seated guest that is still in the lobby can carry the room. */
export function canTakeOver(role: string | null | undefined, seat: number | null | undefined, lobby: Lobby | null | undefined, hasState: boolean): boolean {
  if (role !== 'guest') return false;
  if (hasState) return false;
  if (!lobby || seat === null || seat === undefined || seat < 0) return false;
  return true;
}

/** Everything the new host needs, read straight from the last lobby snapshot. */
export function takeoverSeat(lobby: Lobby, code: string, seat: number, name: string): TakeoverSeat {
  const teams = lobby.teams.map((team) => ({
    name: Number.isInteger(team.preset) ? team.name : '',
    color: team.color,
    preset: Number.isInteger(team.preset) ? team.preset : undefined,
  }));
  const seats = lobby.teams
    .filter((team) => Boolean(team.player) && team.id !== seat)
    .map((team) => ({ team: team.id, name: team.player as string }));
  return {
    code: code.trim().toUpperCase(),
    hostTeam: seat,
    hostName: name || 'Host',
    teams,
    seats,
    settings: lobby.settings,
  };
}

/** A one-line status for the takeover banner. */
export function takeoverNote(mode: 'idle' | 'waiting' | 'claiming' | 'failed'): string {
  switch (mode) {
    case 'waiting':
      return 'Host offline. The room stays open — the next active manager takes over.';
    case 'claiming':
      return 'Taking over the room as host…';
    case 'failed':
      return 'Another manager already took over, or the room is still busy. Reconnecting…';
    default:
      return '';
  }
}
