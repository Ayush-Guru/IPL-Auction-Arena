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

/**
 * Game estimates, not official ratings: blend the existing T20 game baseline
 * with IPL career strike rate/average or economy/strike rate. Sample weighting
 * keeps a handful of deliveries from overruling an established estimate.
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
    const weight = Math.min(0.7, s.batBalls / 1200 * 0.7);
    batting = Math.round(player.batting * (1 - weight) + iplScore * weight);
  }
  if (s.bowlBalls >= 120) {
    const economy = s.conceded * 6 / s.bowlBalls;
    const strikeRate = s.bowlBalls / Math.max(1, s.wickets);
    const iplScore = clamp(77 + (8.5 - economy) * 3 + (22 - strikeRate) * 0.65, 25, 98);
    const weight = Math.min(0.7, s.bowlBalls / 1200 * 0.7);
    bowling = Math.round(player.bowling * (1 - weight) + iplScore * weight);
  }
  const batWeight = player.role === 'Bowler' ? 0.15 : player.role === 'All-rounder' ? 0.55 : 0.9;
  const change = (batting - player.batting) * batWeight + (bowling - player.bowling) * (1 - batWeight);
  const t20 = Math.round(clamp(player.t20 + change, 1, 99));
  return { ...player, batting, bowling, t20 };
}

/** Fantasy all-format OVR. Source values are game estimates, not official rankings. */
export function overallRatings(player: PlayerBase, curated?: number): PlayerBase {
  const rating = curated ?? Math.max(50, Math.min(98, Math.round(player.t20 * 0.4 + player.odi * 0.3 + player.test * 0.3 + 6)));
  // Keep roles distinct: the game OVR lifts the primary skill, not a batter's bowling.
  const uplift = Math.max(0, rating - player.t20);
  const batting = Math.min(100, Math.round(player.batting + uplift * (player.role === 'Bowler' ? 0.08 : 0.5)));
  const bowling = Math.min(100, Math.round(player.bowling + uplift * (player.role === 'Bowler' || player.role === 'All-rounder' ? 0.5 : 0.05)));
  // The historical `t20` field is the shared OVR consumed by the existing game engine.
  return { ...player, batting, bowling, t20: rating };
}
