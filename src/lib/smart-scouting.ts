import type { GameState, Player } from '../types';
import { playerById } from './players';
import { isBowlingOption, isOverseas } from './squad';
import { warRoom } from './war-room';
import { MIN_INDIAN_SQUAD } from './constants';

/** Rank upcoming public cards by squad needs and affordable base price. */
export function smartScouting(state: GameState, team: number) {
  const plan = warRoom(state, team);
  if (!plan || plan.maxSpend === null) return [];
  const fit = (player: Player) => {
    const reasons: string[] = [];
    if (plan.missing.keepers && player.role === 'Wicketkeeper') reasons.push('Keeper needed');
    if (plan.missing.bowling && isBowlingOption(player)) reasons.push('Bowling needed');
    if (plan.missing.indian && !isOverseas(player)) reasons.push('Indian squad depth');
    const slots = state.maxSquad - plan.stats.size;
    const overseasAllowed = !isOverseas(player) || (plan.stats.overseas < plan.overseasLimit && slots > Math.max(0, MIN_INDIAN_SQUAD - plan.stats.indian));
    const affordable = slots > 0 && overseasAllowed && player.basePrice <= plan.maxSpend!;
    return { player, reasons, affordable, score: (affordable ? 100 : 0) + reasons.length * 10 + (state.showRatings ? player.t20 / 100 : 0) };
  };
  return state.lots.slice(state.lotIndex + 1).map(id => fit(playerById(id)))
    .filter(item => item.affordable && item.reasons.length > 0)
    .sort((a, b) => b.score - a.score || a.player.basePrice - b.player.basePrice)
    .slice(0, 3);
}
