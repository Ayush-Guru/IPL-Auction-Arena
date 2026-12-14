import type { Player } from '../types';

export type SetName = 'Marquee' | 'Batters' | 'Wicketkeepers' | 'All-rounders' | 'Fast bowlers' | 'Spinners';

export const SET_ORDER: SetName[] = [
  'Marquee',
  'Batters',
  'Wicketkeepers',
  'All-rounders',
  'Fast bowlers',
  'Spinners',
];

export function isSpinner(p: Player): boolean {
  const style = p.bowlingStyle.toLowerCase();
  return style.includes('break') || style.includes('spin') || style.includes('orthodox') || style.includes('wrist');
}

export function playerSet(p: Player): SetName {
  if (p.role === 'Wicketkeeper') return 'Wicketkeepers';
  if (p.role === 'All-rounder') return 'All-rounders';
  if (p.role === 'Bowler') return isSpinner(p) ? 'Spinners' : 'Fast bowlers';
  return 'Batters';
}
