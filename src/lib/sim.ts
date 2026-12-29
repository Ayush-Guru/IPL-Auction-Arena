import { addShotMetadata } from './shot-metadata';
import type {
  Awards,
  BattingRow,
  BowlingRow,
  Fixture,
  Delivery,
  Innings,
  Match,
  Pitch,
  Player,
  PlayerSeasonStats,
  SeasonTeam,
  TableRow,
} from '../types';
import { playerById } from './players';
import { hashSeed, mulberry32 } from './rng';
import { isBowlingOption, isOverseas, selectBowlingAttack } from './squad';
import { MAX_OVERSEAS_XI, MIN_BOWLING_OPTIONS } from './constants';
import { isSpinner } from './sets';
import { eligibleBowlers } from './bowling';
import { ballSkills, baseRunWeights, isWide, runsTowardTarget, sampleRuns, wicketProbability } from './ball-model';
import { skillMultiplier } from './team-development';


export type { SeasonTeam };

interface PitchFactors {
  wicket: number;
  runs: number;
  pace: number;
  spin: number;
}

export function pitchFactors(pitch: Pitch): PitchFactors {
  switch (pitch) {
    case 'Flat deck':
      return { wicket: 0.86, runs: 1.14, pace: 1.0, spin: 1.0 };
    case 'Green top':
      return { wicket: 1.08, runs: 0.9, pace: 1.2, spin: 0.88 };
    case 'Dry turner':
      return { wicket: 1.06, runs: 0.95, pace: 0.9, spin: 1.24 };
    default:
      return { wicket: 1, runs: 1, pace: 1, spin: 1 };
  }
}

const PITCHES: Pitch[] = ['Flat deck', 'Green top', 'Dry turner', 'Balanced'];

/**
 * The impact player comes on for the weakest player in his own role group.
 * The XI always keeps a keeper, so he is never the player taken off.
 */
export function effectiveXI(team: SeasonTeam): string[] {
  if (!team.impact || team.xi.includes(team.impact)) return team.xi;
  const imp = playerById(team.impact);
  const xi = team.xi.map(playerById);
  const keepers = xi.filter((p) => p.role === 'Wicketkeeper').length;
  const bowling = xi.filter(isBowlingOption).length;
  const overseas = xi.filter(isOverseas).length;
  const group = (p: Player) => (isBowlingOption(p) ? 'bowl' : p.role === 'Wicketkeeper' ? 'keep' : 'bat');
  const safe = xi.filter((p) => {
    if (p.role === 'Wicketkeeper' && imp.role !== 'Wicketkeeper' && keepers <= 1) return false;
    if (isBowlingOption(p) && !isBowlingOption(imp) && bowling <= MIN_BOWLING_OPTIONS) return false;
    if (overseas - Number(isOverseas(p)) + Number(isOverseas(imp)) > MAX_OVERSEAS_XI) return false;
    return true;
  });
  const sameRole = safe.filter((p) => group(p) === group(imp));
  const pool = sameRole.length ? sameRole : safe;
  if (!pool.length) return team.xi;
  const weakest = [...pool].sort((a, b) => a.t20 - b.t20)[0];
  return xi.map((p) => (p.id === weakest.id ? imp.id : p.id));
}

/** The chosen impact player replaces a safe teammate at the innings break. */
export function impactSubstitution(team: SeasonTeam): import('../types').ImpactSubstitution | null {
  if (!team.impact) return null;
  const effective = effectiveXI(team);
  const playerOut = team.xi.find((id) => !effective.includes(id));
  return playerOut && effective.includes(team.impact) ? { teamId: team.id, playerIn: team.impact, playerOut } : null;
}

/** Play one scheduled match. The same seed and fixture always give the same match. */
export function simulateMatch(teams: SeasonTeam[], fixture: Fixture, seed: string, overs: 5 | 10 | 20 | 50 = 20): Match {
  const rng = mulberry32(hashSeed(`${seed}:${fixture.id}:match`));
  const teamMap = new Map<number, SeasonTeam>(teams.map((t) => [t.id, t]));
  return playMatch(rng, teamMap, fixture.home, fixture.away, fixture.stage, fixture.id, fixture.round, overs);
}

export function roundRobin(ids: number[]): [number, number][][] {
  const list = [...ids];
  if (list.length % 2 === 1) list.push(-1);
  const n = list.length;
  const rounds: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a !== -1 && b !== -1) pairs.push(r % 2 === 1 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

function playMatch(
  rng: () => number,
  teamMap: Map<number, SeasonTeam>,
  home: number,
  away: number,
  stage: Fixture['stage'],
  id: string,
  round: number,
  overs: 5 | 10 | 20 | 50,
): Match {
  const homeTeam = teamMap.get(home)!;
  const awayTeam = teamMap.get(away)!;
  const pitch: Pitch = rng() < 0.7 ? homeTeam.pitch : PITCHES[Math.floor(rng() * PITCHES.length)];
  const homeBatsFirst = rng() < 0.5;
  const firstId = homeBatsFirst ? home : away;
  const secondId = homeBatsFirst ? away : home;
  const first = simInnings(rng, teamMap.get(firstId)!, teamMap.get(secondId)!, null, pitch, home, false, overs);
  const impactSubs = [homeTeam, awayTeam].map(impactSubstitution).filter((sub): sub is NonNullable<typeof sub> => sub !== null);
  const second = simInnings(rng, teamMap.get(secondId)!, teamMap.get(firstId)!, first.runs + 1, pitch, home, true, overs);
  const tie = first.runs === second.runs;

  let winner: number | null = null;
  if (!tie) winner = first.runs > second.runs ? firstId : secondId;

  let result = 'Match tied';
  if (!tie) {
    if (winner === secondId) {
      const margin = 10 - second.wickets;
      result = `${teamMap.get(secondId)!.name} won by ${margin} wicket${margin === 1 ? '' : 's'}`;
    } else {
      const margin = first.runs - second.runs;
      result = `${teamMap.get(firstId)!.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  return {
    id,
    stage,
    round,
    home,
    away,
    venue: homeTeam.venue,
    city: homeTeam.city,
    pitch,
    innings: [addShotMetadata(first, 0, id), addShotMetadata(second, 1, id)],
    result,
    winner,
    tie,
    potm: pickPotm(first, second),
    impactSubs,
  };
}

function simInnings(
  rng: () => number,
  batTeam: SeasonTeam,
  bowlTeam: SeasonTeam,
  target: number | null,
  pitch: Pitch,
  homeId: number,
  impactActive: boolean,
  overs: 5 | 10 | 20 | 50,
): Innings {
  const f = pitchFactors(pitch);
  const batsmen: Player[] = (impactActive ? effectiveXI(batTeam) : batTeam.xi).map(playerById);
  const fielders: Player[] = (impactActive ? effectiveXI(bowlTeam) : bowlTeam.xi).map(playerById);
  const batXI = batsmen.map(p => p.id), bowlXI = fielders.map(p => p.id);
  const battingMods = new Map(batXI.map(id => [id, skillMultiplier(batTeam, id, 'batting', batXI)]));
  const bowlingMods = new Map(bowlXI.map(id => [id, skillMultiplier(bowlTeam, id, 'bowling', bowlXI)]));
  const fieldAvg = fielders.reduce((sum, p) => sum + p.fielding, 0) / Math.max(1, fielders.length);
  const catchFactor = 0.9 + 0.2 * (fieldAvg / 100);
  const attack: Player[] = selectBowlingAttack(fielders);
  const batHome = batTeam.id === homeId;
  const bowlHome = bowlTeam.id === homeId;

  const batRows = new Map<string, BattingRow>();
  const bowlRows = new Map<string, BowlingRow>();
  batsmen.forEach((p) =>
    batRows.set(p.id, { playerId: p.id, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }),
  );
  attack.forEach((p) =>
    bowlRows.set(p.id, { playerId: p.id, balls: 0, runs: 0, wickets: 0, maidens: 0 }),
  );

  const deliveries: Delivery[] = [];
  const entered = new Set([batsmen[0]?.id, batsmen[1]?.id]);
  let extras = 0;
  let runs = 0;
  let wickets = 0;
  let balls = 0;
  let striker = 0;
  let nonStriker = 1;
  let nextBatter = 2;
  let lastBowler = '';

  for (let over = 0; over < overs && wickets < 10; over++) {
    if (target !== null && runs >= target) break;
    const options = eligibleBowlers(attack, (id) => bowlRows.get(id)?.balls ?? 0, balls, lastBowler, overs);
    if (options.length === 0) break;
    const bowler = pickWeighted(options, (p) => {
      const fit = isSpinner(p) ? f.spin : f.pace;
      // Seamers tend to take the new ball and the death; spin operates more in the middle.
      const phaseFit = isSpinner(p) ? (over < 6 ? 0.65 : over < 15 ? 1.35 : 0.8) : (over < 6 || over >= 16 ? 1.2 : 0.9);
      return (Math.max(10, p.bowling) * fit + p.t20 * 0.15 + 8) * phaseFit;
    }, rng);
    lastBowler = bowler.id;
    const bowlerRow = bowlRows.get(bowler.id)!;
    let overRuns = 0;

    for (let ball = 0; ball < 6; ball++) {
      if (wickets >= 10) break;
      if (target !== null && runs >= target) break;
      const bat = batsmen[striker];
      if (!bat) break;
      const batRow = batRows.get(bat.id)!;
      const skills = ballSkills(bat, bowler, batHome, bowlHome, battingMods.get(bat.id), bowlingMods.get(bowler.id));
      const batSkill = skills.batting, bowlSkill = skills.bowling;
      const style = isSpinner(bowler) ? f.spin : f.pace;
      const requiredRate = target === null ? 0 : Math.max(0, (target - runs) * 6 / Math.max(1, overs * 6 - balls));
      // Pressure and the death overs encourage risk; a damaged innings rebuilds more cautiously.
      const phaseAggression = over < 6 ? 1.08 : over >= 16 ? 1.3 : 1;
      const deathStart = Math.max(0, Math.floor(overs * 0.8));
      const wicketsInHand = Math.max(0, 10 - wickets);
      const deathWicketBoost = over >= deathStart ? 1 + Math.max(0, wicketsInHand - 4) * 0.025 : 1;
      const chaseAggression = target === null ? 1 : requiredRate > 11 ? 1.2 : requiredRate < 6 ? 0.88 : 1;
      const aggression = phaseAggression * deathWicketBoost * chaseAggression * (wickets >= 7 && over < deathStart ? 0.87 : 1);
      // Wides add a run and an extra delivery, but never a ball faced or bowled.
      if (isWide(extras, rng)) {
        extras += 1;
        runs += 1;
        overRuns += 1;
        bowlerRow.runs += 1;
        deliveries.push({ batterId: bat.id, bowlerId: bowler.id, runs: 1, extra: 'wide', wicket: false });
        ball -= 1;
        continue;
      }
      const wicketProb = wicketProbability(f.wicket, style, batSkill, bowlSkill, catchFactor, aggression, 0.14);

      batRow.balls += 1;
      bowlerRow.balls += 1;
      balls += 1;

      if (rng() < wicketProb) {
        deliveries.push({ batterId: bat.id, bowlerId: bowler.id, runs: 0, extra: null, wicket: true });
        batRow.out = true;
        bowlerRow.wickets += 1;
        wickets += 1;
        if (nextBatter < batsmen.length) {
          striker = nextBatter;
          entered.add(batsmen[nextBatter].id);
          nextBatter += 1;
        } else {
          wickets = 10;
        }
        continue;
      }

      const weights = baseRunWeights(batSkill, bowlSkill, f.runs);
      weights[0] /= aggression; weights[4] *= aggression; weights[5] *= aggression;
      const rawRuns = sampleRuns(weights, rng);
      // Batters stop running once the target is reached; boundaries count in full.
      const value = runsTowardTarget(rawRuns, runs, target);
      deliveries.push({ batterId: bat.id, bowlerId: bowler.id, runs: value, extra: null, wicket: false });
      runs += value;
      overRuns += value;
      bowlerRow.runs += value;
      batRow.runs += value;
      if (value === 4) batRow.fours += 1;
      if (value === 6) batRow.sixes += 1;
      if (value % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    }

    if (overRuns === 0 && balls % 6 === 0) bowlerRow.maidens += 1;
    [striker, nonStriker] = [nonStriker, striker];
  }

  const batting = batsmen
    .map((p) => batRows.get(p.id)!)
    .filter((row) => entered.has(row.playerId));
  const bowling = attack.map((p) => bowlRows.get(p.id)!).filter((row) => row.balls > 0 || row.runs > 0);

  return { teamId: batTeam.id, runs, wickets, balls, overs, batting, bowling, deliveries, extras };
}

function pickWeighted<T>(items: T[], weight: (item: T) => number, rng: () => number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weight(item);
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function pickPotm(first: Innings, second: Innings): string {
  const score = new Map<string, number>();
  const add = (id: string, value: number) => score.set(id, (score.get(id) ?? 0) + value);
  for (const inn of [first, second]) {
    inn.batting.forEach((b) => add(b.playerId, b.runs + b.sixes * 2));
    inn.bowling.forEach((b) => add(b.playerId, b.wickets * 22));
  }
  let best = '';
  let value = -1;
  for (const [id, v] of score) {
    if (v > value) {
      value = v;
      best = id;
    }
  }
  return best;
}

function ballsForNrr(inn: Innings): number {
  return inn.wickets >= 10 ? (inn.overs ?? 20) * 6 : inn.balls;
}

export function buildTable(teams: { id: number }[], matches: Match[]): TableRow[] {
  const rows = new Map<number, TableRow>();
  teams.forEach((t) =>
    rows.set(t.id, {
      teamId: t.id,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      points: 0,
      runsFor: 0,
      ballsFor: 0,
      runsAgainst: 0,
      ballsAgainst: 0,
      nrr: 0,
    }),
  );

  matches
    .filter((m) => m.stage === 'league')
    .forEach((m) => {
      const [first, second] = m.innings;
      const pairs: [Innings, Innings][] = [
        [first, second],
        [second, first],
      ];
      pairs.forEach(([inn, opp]) => {
        const row = rows.get(inn.teamId)!;
        row.played += 1;
        row.runsFor += inn.runs;
        row.ballsFor += ballsForNrr(inn);
        row.runsAgainst += opp.runs;
        row.ballsAgainst += ballsForNrr(opp);
        if (m.tie) {
          row.tied += 1;
          row.points += 1;
        } else if (m.winner === inn.teamId) {
          row.won += 1;
          row.points += 2;
        } else {
          row.lost += 1;
        }
      });
    });

  rows.forEach((row) => {
    const scored = row.ballsFor > 0 ? (row.runsFor * 6) / row.ballsFor : 0;
    const conceded = row.ballsAgainst > 0 ? (row.runsAgainst * 6) / row.ballsAgainst : 0;
    row.nrr = Math.round((scored - conceded) * 1000) / 1000;
  });

  return [...rows.values()].sort(compareRows);
}

function compareRows(a: TableRow, b: TableRow): number {
  return b.points - a.points || b.nrr - a.nrr || b.won - a.won || a.teamId - b.teamId;
}

export function aggregateStats(teams: SeasonTeam[], matches: Match[]): PlayerSeasonStats[] {
  const owner = new Map<string, number>();
  teams.forEach((t) => {
    t.xi.forEach((id) => owner.set(id, t.id));
    if (t.impact) owner.set(t.impact, t.id);
  });
  const stats = new Map<string, PlayerSeasonStats>();

  const get = (playerId: string, teamId: number): PlayerSeasonStats => {
    let row = stats.get(playerId);
    if (!row) {
      row = {
        playerId,
        teamId,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        potm: 0,
      };
      stats.set(playerId, row);
    }
    return row;
  };

  matches.forEach((m) => {
    m.impactSubs?.forEach((sub) => { owner.set(sub.playerIn, sub.teamId); owner.set(sub.playerOut, sub.teamId); });
    m.innings.forEach((inn) => {
      inn.batting.forEach((b) => {
        const row = get(b.playerId, owner.get(b.playerId) ?? inn.teamId);
        row.runs += b.runs;
        row.balls += b.balls;
        row.fours += b.fours;
        row.sixes += b.sixes;
      });
      inn.bowling.forEach((b) => {
        const other = m.innings.find((otherInn) => otherInn.teamId !== inn.teamId)?.teamId ?? inn.teamId;
        const row = get(b.playerId, owner.get(b.playerId) ?? other);
        row.wickets += b.wickets;
        row.ballsBowled += b.balls;
        row.runsConceded += b.runs;
      });
    });
    if (m.potm) get(m.potm, owner.get(m.potm) ?? m.innings[0].teamId).potm += 1;
  });

  return [...stats.values()];
}

function emptyStat(): PlayerSeasonStats {
  return {
    playerId: '',
    teamId: -1,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    wickets: 0,
    ballsBowled: 0,
    runsConceded: 0,
    potm: 0,
  };
}

export function computeAwards(stats: PlayerSeasonStats[]): Awards {
  const list = stats.length > 0 ? stats : [emptyStat()];
  const bestBatter = [...list].sort((a, b) => b.runs - a.runs || b.wickets - a.wickets)[0];
  const bestBowler = list.filter((s) => s.ballsBowled > 0).sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded / Math.max(1, a.ballsBowled) - b.runsConceded / Math.max(1, b.ballsBowled),
  )[0] ?? emptyStat();
  const allRound = list
    .filter((s) => s.wickets >= 3 && s.runs >= 50)
    .sort((a, b) => b.runs + b.wickets * 20 - (a.runs + a.wickets * 20));
  const bestAllRounder =
    allRound[0] ?? list.filter((s) => s.runs > 0 && s.wickets > 0).sort((a, b) => b.runs + b.wickets * 20 - (a.runs + a.wickets * 20))[0] ?? emptyStat();
  const pott = [...list].sort(
    (a, b) => b.runs + b.wickets * 20 + b.potm * 25 - (a.runs + a.wickets * 20 + a.potm * 25),
  )[0];
  return {
    bestBatter: bestBatter.playerId,
    bestBowler: bestBowler.playerId,
    bestAllRounder: bestAllRounder.playerId,
    pott: pott.playerId,
    orangeCap: bestBatter.playerId,
    purpleCap: bestBowler.playerId,
  };
}
