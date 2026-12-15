import raw from '../data/players.json';
import { IPL_LEGEND_NAMES, LEGEND_NAMES } from '../data/eras';
import type { Player, PlayerBase, PlayerPool } from '../types';
import { slug } from './format';
import { t20Ratings } from './ratings';

export const PLAYERS: Player[] = (raw as PlayerBase[]).map((p) => ({ ...t20Ratings(p), id: slug(p.name) }));

const byId = new Map<string, Player>(PLAYERS.map((p) => [p.id, p]));
/** Players who have left the IPL. They are not in the "current stars" pool. */
const retiredIds = new Set(LEGEND_NAMES.map((name) => slug(name)));
/** The legends pool: retired greats and the greats who still play in the IPL. */
const legendIds = new Set(IPL_LEGEND_NAMES.map((name) => slug(name)));

export function playerById(id: string): Player {
  const p = byId.get(id);
  if (!p) throw new Error(`Unknown player ${id}`);
  return p;
}

export function isLegend(player: Player): boolean {
  return legendIds.has(player.id);
}

export function isRetired(player: Player): boolean {
  return retiredIds.has(player.id);
}

export function playersForPool(pool: PlayerPool): Player[] {
  if (pool === 'legends') return PLAYERS.filter(isLegend);
  if (pool === 'current') return PLAYERS.filter((p) => !isRetired(p));
  return PLAYERS;
}

export const POOL_NAMES: Record<PlayerPool, string> = {
  mixed: 'All players',
  current: 'Current stars',
  legends: 'IPL legends',
};
