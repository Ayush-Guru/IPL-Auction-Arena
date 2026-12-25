/* Seat arithmetic for the multiplayer lobby.
   Pure helpers only: the room itself stays the source of truth, these just derive the
   counts and per-seat state the lobby renders (joined, open, bot-reserved, locked). */

export type SeatKind = 'host' | 'joined' | 'waiting' | 'bot' | 'locked';

export interface LobbyCounts {
  capacity: number;
  maxSeats: number;
  /** Seats with a human in them, always counting the host seat. */
  joined: number;
  /** Open seats a bot will control when the auction starts. */
  bots: number;
  /** Seats nobody has claimed yet (bot-reserved seats can still be claimed). */
  open: number;
  /** Seats above the current capacity. */
  locked: number;
  /** Joined guests that pressed ready (the host is always ready). */
  ready: number;
}

export function seatKind(seat: { active: boolean; joined: boolean; isHost: boolean; botReserved: boolean }): SeatKind {
  if (!seat.active) return 'locked';
  if (seat.joined) return seat.isHost ? 'host' : 'joined';
  return seat.botReserved ? 'bot' : 'waiting';
}

export function lobbyCounts(args: {
  capacity: number;
  maxSeats: number;
  hostSeatId: number;
  hostHasPlayer: boolean;
  joinedIds: number[];
  botIds: number[];
  readyIds: number[];
}): LobbyCounts {
  const capacity = Math.max(0, args.capacity);
  const maxSeats = Math.max(capacity, args.maxSeats);
  const claimed = new Set(args.joinedIds.filter((id) => id >= 0 && id < capacity));
  // The host owns a seat before the room reports a player name for it, so it always counts.
  let joined = claimed.size + (args.hostHasPlayer ? 0 : 1);
  joined = Math.min(capacity, Math.max(0, joined));
  const bots = new Set(args.botIds.filter((id) => id >= 0 && id < capacity && id !== args.hostSeatId && !claimed.has(id))).size;
  const ready = new Set(args.readyIds.filter((id) => id >= 0 && id < capacity && id !== args.hostSeatId && claimed.has(id))).size;
  return {
    capacity,
    maxSeats,
    joined,
    bots,
    open: Math.max(0, capacity - joined),
    locked: Math.max(0, maxSeats - capacity),
    ready,
  };
}

export function seatStatusNote(kind: SeatKind, botsEnabled?: boolean): string {
  if (kind === 'bot') return 'Bot reserved · joins at start';
  if (kind !== 'waiting') return '';
  if (botsEnabled === undefined) return 'Open slot';
  return botsEnabled ? 'Open slot · bot if unclaimed' : 'Open slot · no bots';
}
