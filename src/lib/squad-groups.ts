import type { Player } from '../types';
import { isSpinner } from './sets';

export const SQUAD_GROUPS = [
  { id: 'bat', label: 'BAT', title: 'Batters' },
  { id: 'wk', label: 'WK', title: 'Wicketkeepers' },
  { id: 'all', label: 'ALL', title: 'All-rounders' },
  { id: 'pace', label: 'PACE', title: 'Pacers' },
  { id: 'spin', label: 'SPIN', title: 'Spinners' },
] as const;
export type SquadGroup = typeof SQUAD_GROUPS[number]['id'];

/** Each player appears once: all-rounders stay in ALL, regardless of bowling style. */
export function squadGroup(player: Player): SquadGroup {
  if (player.role === 'Batter') return 'bat';
  if (player.role === 'Wicketkeeper') return 'wk';
  if (player.role === 'All-rounder') return 'all';
  return isSpinner(player) ? 'spin' : 'pace';
}
