import type { Player, Role } from '../types';

export type SquadFilter = 'all' | 'bat' | 'bowl' | 'ar' | 'wk';

export const SQUAD_FILTERS: { id: SquadFilter; label: string; name: string; role?: Role }[] = [
  { id: 'all', label: 'ALL', name: 'All players' },
  { id: 'bat', label: 'BAT', name: 'Batters', role: 'Batter' },
  { id: 'bowl', label: 'BOWL', name: 'Bowlers', role: 'Bowler' },
  { id: 'ar', label: 'AR', name: 'All-rounders', role: 'All-rounder' },
  { id: 'wk', label: 'WK', name: 'Wicketkeepers', role: 'Wicketkeeper' },
];

/** Primary auction roles are mutually exclusive; all-rounders have their own tab. */
export function filterSquad(players: Player[], filter: SquadFilter): Player[] {
  const role = SQUAD_FILTERS.find((item) => item.id === filter)?.role;
  return role ? players.filter((player) => player.role === role) : players;
}
