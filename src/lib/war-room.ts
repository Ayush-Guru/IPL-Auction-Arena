import type { GameState, Player } from '../types';
import { MIN_BOWLING_OPTIONS, MIN_INDIAN_SQUAD, MIN_SQUAD, maxOverseasFor } from './constants';
import { isBowlingOption, isOverseas, squadStats } from './squad';

/** Uses only the public roster and the locally selected card, never another team's hidden bids. */
export function warRoom(state: GameState, team: number, player?: Player | null) {
  const roster = state.squads[team];
  if (!roster || !state.teams[team]) return null;
  const stats = squadStats(roster);
  const missing = {
    players: Math.max(0, MIN_SQUAD - stats.size),
    keepers: Math.max(0, 1 - stats.keepers),
    bowling: Math.max(0, MIN_BOWLING_OPTIONS - stats.bowling),
    indian: Math.max(0, MIN_INDIAN_SQUAD - stats.indian),
  };
  const fit: string[] = [];
  if (player) {
    if (missing.keepers && player.role === 'Wicketkeeper') fit.push('Fills keeper need');
    if (missing.bowling && isBowlingOption(player)) fit.push('Adds a bowling option');
    if (missing.indian && !isOverseas(player)) fit.push('Adds an Indian player');
    if (isOverseas(player)) fit.push(`${Math.max(0, maxOverseasFor(state.maxSquad) - stats.overseas)} overseas slot${maxOverseasFor(state.maxSquad) - stats.overseas === 1 ? '' : 's'} left`);
    if (!fit.length) fit.push('Adds squad depth');
  }
  return { stats, missing, fit, overseasLimit: maxOverseasFor(state.maxSquad) };
}
