import type { Match } from '../types';
import type { OverSnap } from './overs';

export interface TracePoint { balls: number; runs: number; wickets: number; }

/** Build the chart exclusively from snapshots already revealed to the viewer. */
export function revealedInningsTraces(shown: OverSnap[]): [TracePoint[], TracePoint[]] {
  const make = (innings: 0 | 1): TracePoint[] => [
    { balls: 0, runs: 0, wickets: 0 },
    ...shown.filter((snap) => snap.innings === innings).map(({ balls, runs, wickets }) => ({ balls, runs, wickets })),
  ];
  return [make(0), make(1)];
}

/** Compare at exactly the same number of legal balls; never invent a score between snapshots. */
export function comparisonAtSameBalls(shown: OverSnap[]) {
  const chase = [...shown].reverse().find((snap) => snap.innings === 1);
  if (!chase) return null;
  const first = shown.find((snap) => snap.innings === 0 && snap.balls === chase.balls);
  if (!first) return null;
  return { balls: chase.balls, first: first.runs, chase: chase.runs, difference: chase.runs - first.runs };
}

/** Only use completed match scorecards, not simulated or estimated contributions. */
export function playerOfMatchFigures(match: Match) {
  if (!match.potm) return null;
  const batting = match.innings.flatMap((inn) => inn.batting).find((row) => row.playerId === match.potm && row.balls > 0);
  const bowling = match.innings.flatMap((inn) => inn.bowling).find((row) => row.playerId === match.potm && row.balls > 0);
  return { batting: batting ? { runs: batting.runs, balls: batting.balls, out: batting.out } : null,
    bowling: bowling ? { wickets: bowling.wickets, runs: bowling.runs, balls: bowling.balls } : null };
}

/** A chronological path based on actual played matches, including ties and defeats. */
export function championshipJourney(matches: Match[], teamId: number) {
  const games = matches.filter((match) => match.home === teamId || match.away === teamId);
  return {
    games,
    won: games.filter((match) => !match.tie && match.winner === teamId).length,
    lost: games.filter((match) => !match.tie && match.winner !== null && match.winner !== teamId).length,
    tied: games.filter((match) => match.tie || match.winner === null).length,
  };
}

/** League form in chronological order, based only on matches the viewer has seen. */
export function recentLeagueForm(revealed: Match[], teamId: number, limit = 5): ('W' | 'L' | 'T')[] {
  if (limit <= 0) return [];
  return revealed.filter((match) => match.stage === 'league' && (match.home === teamId || match.away === teamId))
    .slice(-limit).map((match) => match.tie || match.winner === null ? 'T' : match.winner === teamId ? 'W' : 'L');
}
