import type { Match } from '../types';
import { oversText } from './format';
import { playerById } from './players';

/** Completed-match share data; independent from canvas and browser APIs. */
export function matchPosterData(match: Match, names: string[], colors: string[]) {
  return {
    title: `${names[match.home] ?? 'Home'} vs ${names[match.away] ?? 'Away'}`,
    venue: [match.venue, match.city].filter(Boolean).join(', '),
    result: match.result,
    potmId: match.potm || undefined,
    potm: match.potm ? playerById(match.potm).name : '—',
    teams: match.innings.map(inn => ({ name: names[inn.teamId] ?? `Team ${inn.teamId + 1}`, color: colors[inn.teamId] ?? '#f5c542', score: `${inn.runs}/${inn.wickets}`, overs: `${oversText(inn.balls)} overs` })),
  };
}
export type MatchPosterData = ReturnType<typeof matchPosterData>;
