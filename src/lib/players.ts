import raw from '../data/players.json';
import { IPL_LEGEND_NAMES, LEGEND_NAMES } from '../data/eras';
import type { Player, PlayerBase, PlayerPool } from '../types';
import { slug } from './format';
import { t20Ratings } from './ratings';
import { GOATED_IPL_RATINGS, GOATED_RATINGS } from '../data/goated';

// User-facing OVRs reflect IPL careers, not Test/ODI stature. The curated
// shortlist anchors household names; other players use sample-weighted IPL stats.
export const PLAYERS: Player[] = (raw as PlayerBase[]).map((p) => {
  const rated = t20Ratings(p);
  return { ...rated, t20: GOATED_IPL_RATINGS[p.name] ?? rated.t20, id: slug(p.name) };
});

// IPL variants have stable distinct IDs and retired cards remain resolvable.
export const GOATED_IPL_PLAYERS: Player[] = (raw as PlayerBase[]).filter(p => Object.prototype.hasOwnProperty.call(GOATED_IPL_RATINGS, p.name)).map(p => {
  const base = t20Ratings(p);
  const rating = GOATED_IPL_RATINGS[p.name];
  return { ...base, t20: rating, id: `${slug(p.name)}-ipl` };
});
// Keep retired IPL-card IDs resolvable for games saved before the pool refresh.
const retiredIplRatings: Record<string, number> = { 'Kumar Sangakkara': 87, 'Ricky Ponting': 86, 'Jacques Kallis': 91, 'Glenn McGrath': 86 };
const retiredIplCards: Player[] = (raw as PlayerBase[]).filter(p => p.name in retiredIplRatings).map(p => ({ ...t20Ratings(p), t20: retiredIplRatings[p.name], id: `${slug(p.name)}-ipl` }));
const byId = new Map<string, Player>([...PLAYERS, ...GOATED_IPL_PLAYERS, ...retiredIplCards].map((p) => [p.id, p]));
export function legacyGoatedPlayers(): Player[] { return PLAYERS.filter(p => Object.prototype.hasOwnProperty.call(GOATED_RATINGS, p.name)); }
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
  if (pool === 'goated') return GOATED_IPL_PLAYERS;
  if (pool === 'legends') return PLAYERS.filter(isLegend);
  if (pool === 'current') return PLAYERS.filter((p) => !isRetired(p));
  return PLAYERS;
}

export const POOL_NAMES: Record<PlayerPool, string> = {
  mixed: 'All players',
  current: 'Current stars',
  legends: 'IPL legends',
  goated: 'GOATED IPL 60',
};
