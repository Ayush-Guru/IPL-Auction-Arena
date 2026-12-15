import type { Fixture, Match, Season, SeasonTeam } from '../types';
import { aggregateStats, buildTable, computeAwards, roundRobin } from './sim';

/** The league is a double round robin: every pair meets home and away. */
function leagueFixtures(ids: number[]): Fixture[] {
  const rounds = roundRobin(ids);
  const out: Fixture[] = [];
  const push = (home: number, away: number, round: number) =>
    out.push({ id: `M${out.length + 1}`, stage: 'league', round, home, away });
  rounds.forEach((pairs, r) => pairs.forEach(([a, b]) => push(a, b, r + 1)));
  rounds.forEach((pairs, r) => pairs.forEach(([a, b]) => push(b, a, rounds.length + r + 1)));
  return out;
}

/** A new season with every fixture scheduled. Matches are played one by one. */
export function createSeason(teams: SeasonTeam[], seed: string): Season {
  return {
    seed,
    teams,
    fixtures: leagueFixtures(teams.map((t) => t.id)),
    matches: [],
    table: buildTable(teams.map((t) => ({ id: t.id })), []),
    champion: -1,
    runnerUp: -1,
    awards: computeAwards([]),
    stats: [],
  };
}

export function nextFixture(season: Season): Fixture | null {
  const played = new Set(season.matches.map((m) => m.id));
  return season.fixtures.find((f) => !played.has(f.id)) ?? null;
}

/**
 * Store a played match and rebuild the season around it. When the last league
 * match is in, the top two get a final. When the final is in, the champion is set.
 */
export function recordMatch(season: Season, playedMatch: Match): Season {
  let match = playedMatch;
  // Only the current broadcast needs ball-by-ball data. Keep older scorecards and
  // extras, but discard their delivery streams to keep saves and room sync small.
  const previous = season.matches.map((m) => ({ ...m, innings: m.innings.map(({ deliveries: _deliveries, ...inn }) => inn) as Match['innings'] }));
  const matches = [...previous, match];
  const fixtures = [...season.fixtures];
  const table = buildTable(
    season.teams.map((t) => ({ id: t.id })),
    matches,
  );

  const leagueDone = fixtures
    .filter((f) => f.stage === 'league')
    .every((f) => matches.some((m) => m.id === f.id));
  if (leagueDone && !fixtures.some((f) => f.stage === 'final')) {
    fixtures.push({
      id: 'FINAL',
      stage: 'final',
      round: Math.max(...fixtures.map((f) => f.round)) + 1,
      home: table[0].teamId,
      away: table[1].teamId,
    });
  }

  let champion = -1;
  let runnerUp = -1;
  const finalMatch = matches.find((m) => m.stage === 'final');
  if (finalMatch) {
    if (finalMatch.tie) {
      const top = table[0].teamId;
      const name = season.teams.find((t) => t.id === top)?.name ?? 'The higher team';
      match = { ...finalMatch, winner: top, result: `Match tied — ${name} win on league position` };
      matches[matches.length - 1] = match;
    }
    champion = match.winner ?? match.home;
    runnerUp = champion === match.home ? match.away : match.home;
  }

  const stats = aggregateStats(season.teams, matches);
  return {
    ...season,
    fixtures,
    matches,
    table,
    champion,
    runnerUp,
    stats,
    awards: computeAwards(stats),
  };
}
