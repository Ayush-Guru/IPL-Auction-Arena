/* The launch page shown when the host presses Start Auction.
   It names every seat, shows which ones become bots, and says out loud how many
   seats are still empty — the auction then starts on its own, no second button. */

export type LaunchFill = 'all' | 'some' | 'none';

export interface LaunchSeatInput {
  teams: { name: string; color: string }[];
  lobbyTeams?: { name: string; color: string; player: string | null }[] | null;
  hostSeat: number;
  hostName: string;
  fill: LaunchFill;
  botSeat: (seat: number) => boolean;
  /** The franchise each empty seat will be given at start, so the reveal can show it. */
  planned?: (seat: number) => { name: string; color: string } | undefined;
}

export interface LaunchSeat {
  id: number;
  team: string;
  color: string;
  name: string;
  isHostSeat: boolean;
  bot: boolean;
}

export function launchSeats({ teams, lobbyTeams, hostSeat, hostName, fill, botSeat, planned }: LaunchSeatInput): LaunchSeat[] {
  return teams.map((team, index) => {
    const seat = lobbyTeams?.[index];
    const player = seat?.player ?? null;
    const isHostSeat = index === hostSeat;
    const bot = !player && !isHostSeat && (fill === 'all' || (fill === 'some' && botSeat(index)));
    const plan = planned?.(index);
    const named = seat?.name || team.name;
    return {
      id: index,
      team: named || plan?.name || 'Open seat',
      color: named ? (seat?.name ? seat.color : team.color) : (plan?.color || seat?.color || team.color || '#718096'),
      name: player ?? (isHostSeat ? hostName : ''),
      isHostSeat,
      bot,
    };
  });
}

/** Hand the unused franchises to the empty seats, exactly once, before the reveal. */
export function assignPresets(selected: number[], pool: number[], random: () => number = Math.random): number[] {
  const out = [...selected];
  const spare = [...pool];
  for (let i = spare.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [spare[i], spare[j]] = [spare[j], spare[i]];
  }
  let cursor = 0;
  for (let slot = 0; slot < out.length; slot++) {
    if (out[slot] >= 0) continue;
    out[slot] = cursor < spare.length ? spare[cursor++] : -1;
  }
  return out;
}

export interface LaunchTally {
  joined: number;
  bots: number;
  open: number;
  capacity: number;
  note: string;
}

export function launchTally(seats: LaunchSeat[]): LaunchTally {
  const joined = seats.filter((seat) => seat.name && !seat.bot).length;
  const bots = seats.filter((seat) => seat.bot).length;
  const open = seats.filter((seat) => !seat.name && !seat.bot).length;
  const capacity = seats.length;
  const note = bots
    ? `${joined} of ${capacity} joined · remaining ${bots} seat${bots === 1 ? '' : 's'} will be filled by bots`
    : open
      ? `${joined} of ${capacity} joined · ${open} open seat${open === 1 ? '' : 's'} stay${open === 1 ? 's' : ''} with you`
      : `All ${capacity} managers ready`;
  return { joined, bots, open, capacity, note };
}
