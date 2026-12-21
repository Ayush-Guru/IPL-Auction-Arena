import type { PlayerBase } from '../types';
import { iplCareer } from './ratings';

export interface SkillBreakdown {
  batting: { technique: number; power: number; consistency: number };
  bowling: { pace: number; spin: number; variation: number };
  fielding: { catching: number; throwing: number; agility: number };
}

const rating = (value: number) => Math.round(Math.max(0, Math.min(100, value)));

/**
 * Display-only fantasy proxies, never measurements. Their inputs are already
 * public in the game's ratings/career data. No new match simulation skills or
 * player data are persisted. IPL variants therefore share the same values.
 */
export function skillBreakdown(player: PlayerBase): SkillBreakdown {
  const career = iplCareer(player.name);
  const batting = rating(player.batting), bowling = rating(player.bowling), fielding = rating(player.fielding);
  // SR and average nudge these proxies only with a meaningful sample; neither
  // actually measures power or consistency. Maximum adjustment is five points.
  const confidence = career && career.batBalls >= 120 ? Math.min(1, career.batBalls / 1200) : 0;
  const strikeRate = confidence && career ? career.runs * 100 / career.batBalls : 135;
  const average = confidence && career ? career.runs / Math.max(1, career.outs) : 30;
  const power = rating(batting + Math.max(-5, Math.min(5, (strikeRate - 135) / 8)) * confidence);
  const consistency = rating(batting + Math.max(-5, Math.min(5, (average - 30) / 3)) * confidence);
  const style = player.bowlingStyle.toLowerCase();
  const isSpin = /spin|break|orthodox/.test(style);
  const isPace = /fast|medium/.test(style);
  // These are style-based game skill proxies, not measured ball speed or turn.
  // An unrecorded style falls back equally to the existing bowling estimate.
  const pace = isSpin ? rating(bowling * 0.25) : bowling;
  const spin = isPace ? rating(bowling * 0.25) : bowling;
  return {
    batting: { technique: batting, power, consistency },
    bowling: { pace, spin, variation: bowling },
    // No fielding breakdown exists in the source data. Reuse the same editorial
    // fielding baseline rather than inventing distinct observations.
    fielding: { catching: fielding, throwing: fielding, agility: fielding },
  };
}
