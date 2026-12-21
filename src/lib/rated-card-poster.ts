import type { Player } from '../types';
import { skillBreakdown } from './skill-breakdown';

// Values transcribed from the complete user-supplied posters. Do not display a
// stale baked-in value if a future balance update changes the live player.
const posters: Record<string, { name: string; role: Player['role']; hand: Player['battingHand']; values: number[] }> = {
  'virat-kohli': { name: 'Virat Kohli', role: 'Batter', hand: 'Right', values: [100,90,37,85,90,90,93,37,9,37,85,85,85] },
  'rohit-sharma': { name: 'Rohit Sharma', role: 'Batter', hand: 'Right', values: [95,86,36,78,86,86,86,9,36,36,78,78,78] },
  'ms-dhoni': { name: 'MS Dhoni', role: 'Wicketkeeper', hand: 'Right', values: [99,80,15,92,80,80,83,15,4,15,92,92,92] },
  'jasprit-bumrah': { name: 'Jasprit Bumrah', role: 'Bowler', hand: 'Right', values: [99,31,91,82,31,31,31,91,23,91,82,82,82] },
  'ravindra-jadeja': { name: 'Ravindra Jadeja', role: 'All-rounder', hand: 'Left', values: [96,68,81,94,68,67,68,20,81,81,94,94,94] },
  'hardik-pandya': { name: 'Hardik Pandya', role: 'All-rounder', hand: 'Right', values: [95,77,75,84,77,78,76,75,19,75,84,84,84] },
  'suryakumar-yadav': { name: 'Suryakumar Yadav', role: 'Batter', hand: 'Right', values: [96,84,15,80,84,86,85,4,15,15,80,80,80] },
  'shubman-gill': { name: 'Shubman Gill', role: 'Batter', hand: 'Right', values: [94,83,20,80,83,84,86,5,20,20,80,80,80] },
  'kl-rahul': { name: 'KL Rahul', role: 'Wicketkeeper', hand: 'Right', values: [94,84,15,84,84,85,89,15,4,15,84,84,84] },
  'rishabh-pant': { name: 'Rishabh Pant', role: 'Wicketkeeper', hand: 'Left', values: [91,82,15,82,82,83,83,15,4,15,82,82,82] },
};

export function ratedCardPoster(player: Player, showRatings: boolean): string | undefined {
  const id = player.id.replace(/-ipl$/, ''), poster = posters[id];
  if (!showRatings || !poster || player.name !== poster.name || player.country !== 'India' || player.role !== poster.role || player.battingHand !== poster.hand || player.basePrice !== 2) return undefined;
  const s = skillBreakdown(player);
  const values = [player.t20, player.batting, player.bowling, player.fielding, s.batting.technique, s.batting.power, s.batting.consistency, s.bowling.pace, s.bowling.spin, s.bowling.variation, s.fielding.catching, s.fielding.throwing, s.fielding.agility];
  return values.every((value, i) => value === poster.values[i]) ? `/images/player-cards/${id}-rated.webp` : undefined;
}
