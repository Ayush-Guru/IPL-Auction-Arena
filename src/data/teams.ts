import type { Pitch, Team } from '../types';

export interface TeamPreset {
  name: string;
  city: string;
  venue: string;
  pitch: Pitch;
  color: string;
}

/** The ten IPL cities, home grounds and franchise colours. Names can be changed at setup. */
export const TEAM_PRESETS: TeamPreset[] = [
  { name: 'Mumbai Indians', city: 'Mumbai', venue: 'Wankhede Stadium', pitch: 'Balanced', color: '#2a6df4' },
  { name: 'Chennai Super Kings', city: 'Chennai', venue: 'M. A. Chidambaram Stadium', pitch: 'Dry turner', color: '#f2c230' },
  { name: 'Royal Challengers Bengaluru', city: 'Bengaluru', venue: 'M. Chinnaswamy Stadium', pitch: 'Flat deck', color: '#e0343f' },
  { name: 'Kolkata Knight Riders', city: 'Kolkata', venue: 'Eden Gardens', pitch: 'Balanced', color: '#8b6cc9' },
  { name: 'Delhi Capitals', city: 'Delhi', venue: 'Arun Jaitley Stadium', pitch: 'Flat deck', color: '#3f7ce0' },
  { name: 'Rajasthan Royals', city: 'Jaipur', venue: 'Sawai Mansingh Stadium', pitch: 'Balanced', color: '#e94b9a' },
  { name: 'Sunrisers Hyderabad', city: 'Hyderabad', venue: 'Rajiv Gandhi Stadium', pitch: 'Flat deck', color: '#f07a2b' },
  { name: 'Punjab Kings', city: 'Mohali', venue: 'Punjab Cricket Stadium', pitch: 'Green top', color: '#d94a4a' },
  { name: 'Gujarat Titans', city: 'Ahmedabad', venue: 'Narendra Modi Stadium', pitch: 'Balanced', color: '#3d6fd6' },
  { name: 'Lucknow Super Giants', city: 'Lucknow', venue: 'Ekana Stadium', pitch: 'Green top', color: '#2ec4d8' },
];

export function teamPreset(index: number): TeamPreset {
  return TEAM_PRESETS[index % TEAM_PRESETS.length];
}

export function emptyTeam(index: number): Team {
  const preset = teamPreset(index);
  return {
    name: preset.name,
    owner: '',
    city: preset.city,
    venue: preset.venue,
    pitch: preset.pitch,
    color: preset.color,
    bot: false,
  };
}
