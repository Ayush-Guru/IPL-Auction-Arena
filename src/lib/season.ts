import { archiveInnings } from './delivery-archive';
import type { Fixture, Match, Season, SeasonTeam, TournamentFormat } from '../types';
import { aggregateStats, buildTable, computeAwards, roundRobin } from './sim';
import { hashSeed } from './rng';
import { seasonForm } from './team-development';

function leagueFixtures(ids: number[], quick: boolean): Fixture[] {
  const rounds = roundRobin(ids);
  const out: Fixture[] = [];
  const push = (home: number, away: number, round: number) =>
    out.push({ id: `M${out.length + 1}`, stage: 'league', round, home, away });
  rounds.forEach((pairs, r) => pairs.forEach(([a, b]) => push(a, b, r + 1)));
  if (!quick) rounds.forEach((pairs, r) => pairs.forEach(([a, b]) => push(b, a, rounds.length + r + 1)));
  return out;
}

export function createSeason(teams: SeasonTeam[], seed: string, format: TournamentFormat = 'classic', directFinal = false, matchOvers: 5 | 10 | 20 | 50 = 20): Season {
  // Legacy saves and rooms with fewer than four teams keep the classic final.
  const safeFormat = teams.length === 2 && (directFinal || format === 'final-only') ? 'final-only' : format === 'quick' || (format === 'playoffs' && teams.length >= 4) ? format : 'classic';
  return {
    seed, matchOvers, format: safeFormat, teams,
    fixtures: safeFormat === 'final-only' ? [{ id: 'FINAL', stage: 'final', round: 1, home: teams[0].id, away: teams[1].id }] : leagueFixtures(teams.map((t) => t.id), safeFormat === 'quick'),
    matches: [], table: buildTable(teams.map((t) => ({ id: t.id })), []),
    champion: -1, runnerUp: -1, awards: computeAwards([]), stats: [],
  };
}

export function fixtureLabel(f: Pick<Fixture, 'id' | 'stage' | 'round'>): string {
  if (f.stage === 'final') return 'Final';
  if (f.id === 'Q1') return 'Qualifier 1';
  if (f.id === 'ELIM') return 'Eliminator';
  if (f.id === 'Q2') return 'Qualifier 2';
  return `Round ${f.round}`;
}

export function nextFixture(season: Season): Fixture | null {
  const played = new Set(season.matches.map((m) => m.id));
  return season.fixtures.find((f) => !played.has(f.id)) ?? null;
}

/** Schedule each playoff only after its participants are known. */
export function recordMatch(season: Season, playedMatch: Match): Season {
  const previous = season.matches.map((m) => ({ ...m, innings: m.innings.map((inn, i) => archiveInnings(inn, m.id, i as 0 | 1)) as Match['innings'] }));
  const matches = [...previous, playedMatch];
  const fixtures = [...season.fixtures];
  const table = buildTable(season.teams.map((t) => ({ id: t.id })), matches);
  // Tied knockout matches advance the higher league seed, including Q1 and Q2.
  if (playedMatch.stage !== 'league' && playedMatch.tie) {
    const winner = season.format === 'final-only' ? (hashSeed(`${season.seed}:${playedMatch.id}:tie-break`) % 2 ? playedMatch.home : playedMatch.away) : table.find((row) => row.teamId === playedMatch.home || row.teamId === playedMatch.away)?.teamId ?? playedMatch.home;
    const name = season.teams.find((t) => t.id === winner)?.name ?? 'The winner';
    matches[matches.length - 1] = { ...playedMatch, winner, result: season.format === 'final-only' ? `Match tied — ${name} win the tiebreak draw` : `Match tied — ${name} win on league position` };
  }
  const byId = (id: string) => matches.find((m) => m.id === id);
  const schedule = (id: string, stage: Fixture['stage'], home: number, away: number) => {
    if (!fixtures.some((f) => f.id === id)) fixtures.push({ id, stage, home, away, round: Math.max(0, ...fixtures.map((f) => f.round)) + 1 });
  };
  const leagueDone = fixtures.filter((f) => f.stage === 'league').every((f) => matches.some((m) => m.id === f.id));
  if (leagueDone && table.length >= 2) {
    if (season.format === 'playoffs' && table.length >= 4) {
      schedule('Q1', 'playoff', table[0].teamId, table[1].teamId);
      schedule('ELIM', 'playoff', table[2].teamId, table[3].teamId);
      const q1 = byId('Q1'), elim = byId('ELIM');
      if (q1?.winner != null && elim?.winner != null) {
        const loser = q1.winner === q1.home ? q1.away : q1.home;
        schedule('Q2', 'playoff', loser, elim.winner);
      }
      const q2 = byId('Q2');
      if (q1?.winner != null && q2?.winner != null) schedule('FINAL', 'final', q1.winner, q2.winner);
    } else schedule('FINAL', 'final', table[0].teamId, table[1].teamId);
  }
  const final = byId('FINAL') ?? matches.find((m) => m.stage === 'final');
  const champion = final ? final.winner ?? final.home : -1;
  const runnerUp = final ? (champion === final.home ? final.away : final.home) : -1;
  const stats = aggregateStats(season.teams, matches);
  const teams = season.teams.map(team => ({ ...team, form: seasonForm(team, matches) }));
  return { ...season, teams, fixtures, matches, table, champion, runnerUp, stats, awards: computeAwards(stats) };
}
