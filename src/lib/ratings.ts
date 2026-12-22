import career from '../data/ipl-career.json';
import type { PlayerBase } from '../types';

export interface IplCareer {
  batBalls: number;
  runs: number;
  outs: number;
  bowlBalls: number;
  conceded: number;
  wickets: number;
}

const stats = career as Record<string, IplCareer>;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function iplCareer(name: string): IplCareer | undefined {
  return stats[name];
}

// A career aggregate is useful context, but it cannot measure peak ability,
// opposition or batting position. Keep editorial skill baselines meaningful.
const careerAdjustment = (score: number, baseline: number, balls: number) => {
  const confidence = Math.min(0.5, balls / 1200 * 0.5);
  return clamp(Math.round((score - baseline) * confidence), -6, 6);
};

/**
 * IPL game estimates, not official rankings. Career performance nudges the
 * editorial T20 skills by at most six points, with low samples weighted less.
 * Fielding remains the editorial baseline: the career file has no fielding data.
 * Curated IPL OVRs are applied separately in players.ts for both player IDs.
 */
export function t20Ratings(player: PlayerBase): PlayerBase {
  const s = iplCareer(player.name);
  if (!s) return player;
  let batting = player.batting;
  let bowling = player.bowling;
  if (s.batBalls >= 60) {
    const strikeRate = s.runs * 100 / s.batBalls;
    const average = s.runs / Math.max(1, s.outs);
    const iplScore = clamp(65 + (strikeRate - 115) * 0.20 + (average - 22) * 0.35, 30, 98);
    batting = Math.round(clamp(player.batting + careerAdjustment(iplScore, player.batting, s.batBalls), 1, 99));
  }
  if (s.bowlBalls >= 120) {
    const economy = s.conceded * 6 / s.bowlBalls;
    const strikeRate = s.bowlBalls / Math.max(1, s.wickets);
    const iplScore = clamp(77 + (8.5 - economy) * 3 + (22 - strikeRate) * 0.65, 25, 98);
    bowling = Math.round(clamp(player.bowling + careerAdjustment(iplScore, player.bowling, s.bowlBalls), 1, 99));
  }
  const batWeight = player.role === 'Bowler' ? 0.15 : player.role === 'All-rounder' ? 0.55 : 0.9;
  const change = (batting - player.batting) * batWeight + (bowling - player.bowling) * (1 - batWeight);
  const t20 = Math.round(clamp(player.t20 + change, 1, 99));
  return { ...player, batting, bowling, t20 };
}
