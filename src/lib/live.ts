import { addShotMetadata } from './shot-metadata';
import type {
  BattingRow,
  BowlingRow,
  Delivery,
  Fixture,
  Innings,
  Match,
  Pitch,
  Player,
  SeasonTeam,
} from '../types';
import { effectiveXI, impactSubstitution, pitchFactors } from './sim';
import { playerById } from './players';
import { selectBowlingAttack } from './squad';
import { isSpinner } from './sets';
import { eligibleBowlers } from './bowling';
import { ballSkills, baseRunWeights, isWide, runsTowardTarget, sampleRuns, wicketProbability } from './ball-model';
import { skillMultiplier } from './team-development';
import { hashSeed, mulberry32 } from './rng';
import { oversText } from './format';

const OVERS = 20;
const INNINGS_BALLS = OVERS * 6;

/** How the batter plays this ball. */
export type Intent = 'block' | 'rotate' | 'attack';
/** Where the fielders stand while you bowl. */
export type FieldSet = 'attack' | 'balanced' | 'defend';
export type CaptainPlan = 'balanced' | 'attack' | 'protect';

export type NoteKind = 'run' | 'four' | 'six' | 'wicket' | 'dot' | 'info' | 'milestone';

export interface BallNote {
  id: number;
  ball: string;
  text: string;
  kind: NoteKind;
}

export interface LiveState {
  seed: string;
  fixture: Fixture;
  teams: SeasonTeam[];
  userTeam: number;
  pitch: Pitch;
  venue: string;
  city: string;
  /** -1 until the coin lands. */
  tossWinner: number;
  choice: 'bat' | 'bowl' | null;
  phase: 'call' | 'decide' | 'play' | 'break' | 'done';
  batFirst: number;
  inningsIndex: 0 | 1;
  target: number | null;
  batTeam: number;
  bowlTeam: number;
  order: string[];
  attack: string[];
  batRows: Record<string, BattingRow>;
  bowlRows: Record<string, BowlingRow>;
  striker: number;
  nonStriker: number;
  nextBatter: number;
  runs: number;
  wickets: number;
  balls: number;
  extras: number;
  deliveries: Delivery[];
  bowlerId: string | null;
  lastBowlerId: string;
  fieldSet: FieldSet;
  /** The last balls of the innings, newest last. */
  recent: string[];
  notes: BallNote[];
  first: Innings | null;
  tick: number;
  noteId: number;
  catchFactor: number;
  /** Runs and wickets at the start of the over now in progress. */
  overStartRuns: number;
  overStartWickets: number;
}

function clone(s: LiveState): LiveState {
  return structuredClone(s);
}

function rand(s: LiveState): number {
  s.tick += 1;
  return mulberry32(hashSeed(`${s.seed}:${s.fixture.id}:${s.tick}`))();
}

function clamp(min: number, max: number, v: number): number {
  return Math.max(min, Math.min(max, v));
}

function teamOf(s: LiveState, id: number): SeasonTeam {
  return s.teams.find((t) => t.id === id) ?? s.teams[0];
}

function nameOf(s: LiveState, id: number): string {
  return teamOf(s, id).name;
}

function otherTeam(s: LiveState, id: number): number {
  return s.fixture.home === id ? s.fixture.away : s.fixture.home;
}

function note(s: LiveState, text: string, kind: NoteKind, ball = ''): void {
  s.noteId += 1;
  s.notes.unshift({ id: s.noteId, ball, text, kind });
  if (s.notes.length > 40) s.notes.length = 40;
}

export function createLive(
  fixture: Fixture,
  teams: SeasonTeam[],
  seed: string,
  userTeam: number,
): LiveState {
  const rng = mulberry32(hashSeed(`${seed}:${fixture.id}:live`));
  const homeTeam = teams.find((t) => t.id === fixture.home) ?? teams[0];
  const pitches: Pitch[] = ['Flat deck', 'Green top', 'Dry turner', 'Balanced'];
  const pitch: Pitch = rng() < 0.7 ? homeTeam.pitch : pitches[Math.floor(rng() * pitches.length)];
  return {
    seed,
    fixture,
    teams,
    userTeam,
    pitch,
    venue: homeTeam.venue,
    city: homeTeam.city,
    tossWinner: -1,
    choice: null,
    phase: 'call',
    batFirst: -1,
    inningsIndex: 0,
    target: null,
    batTeam: -1,
    bowlTeam: -1,
    order: [],
    attack: [],
    batRows: {},
    bowlRows: {},
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    runs: 0,
    wickets: 0,
    balls: 0,
    bowlerId: null,
    lastBowlerId: '',
    fieldSet: 'balanced',
    recent: [],
    notes: [],
    first: null,
    tick: 0,
    noteId: 0,
    catchFactor: 1,
    extras: 0,
    deliveries: [],
    overStartRuns: 0,
    overStartWickets: 0,
  };
}

/** The user calls the coin. If the other team wins it, they decide on their own. */
export function callToss(s: LiveState, call: 'heads' | 'tails'): LiveState {
  if (s.phase !== 'call') return s;
  const n = clone(s);
  const coin = rand(n) < 0.5 ? 'heads' : 'tails';
  n.tossWinner = coin === call ? n.userTeam : otherTeam(n, n.userTeam);
  note(n, `Coin lands ${coin}. ${nameOf(n, n.tossWinner)} win the toss.`, 'info');
  if (n.tossWinner === n.userTeam) {
    n.phase = 'decide';
    return n;
  }
  n.choice = rand(n) < 0.5 ? 'bat' : 'bowl';
  note(
    n,
    `${nameOf(n, n.tossWinner)} choose to ${n.choice === 'bat' ? 'bat' : 'bowl'} first.`,
    'info',
  );
  startMatch(n);
  return n;
}

export function decideToss(s: LiveState, choice: 'bat' | 'bowl'): LiveState {
  if (s.phase !== 'decide') return s;
  const n = clone(s);
  n.choice = choice;
  note(n, `You choose to ${choice === 'bat' ? 'bat' : 'bowl'} first.`, 'info');
  startMatch(n);
  return n;
}

function startMatch(n: LiveState): void {
  n.batFirst = n.choice === 'bat' ? n.tossWinner : otherTeam(n, n.tossWinner);
  setupInnings(n, 0);
}

function setupInnings(n: LiveState, index: 0 | 1): void {
  const batTeam = index === 0 ? n.batFirst : otherTeam(n, n.batFirst);
  const bowlTeam = otherTeam(n, batTeam);
  n.inningsIndex = index;
  n.batTeam = batTeam;
  n.bowlTeam = bowlTeam;

  const batSide = teamOf(n, batTeam), bowlSide = teamOf(n, bowlTeam);
  const batsmen: Player[] = (index === 1 ? effectiveXI(batSide) : batSide.xi).map(playerById);
  const fielders: Player[] = (index === 1 ? effectiveXI(bowlSide) : bowlSide.xi).map(playerById);
  const fieldAvg = fielders.reduce((sum, p) => sum + p.fielding, 0) / Math.max(1, fielders.length);
  const attack = selectBowlingAttack(fielders);

  n.order = batsmen.map((p) => p.id);
  n.attack = attack.map((p) => p.id);
  n.batRows = {};
  n.bowlRows = {};
  batsmen.forEach((p) => {
    n.batRows[p.id] = { playerId: p.id, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
  });
  attack.forEach((p) => {
    n.bowlRows[p.id] = { playerId: p.id, balls: 0, runs: 0, wickets: 0, maidens: 0 };
  });

  n.catchFactor = 0.9 + 0.2 * (fieldAvg / 100);
  n.striker = 0;
  n.nonStriker = 1;
  n.nextBatter = 2;
  n.runs = 0;
  n.wickets = 0;
  n.balls = 0;
  n.extras = 0;
  n.deliveries = [];
  n.bowlerId = null;
  n.lastBowlerId = '';
  n.fieldSet = 'balanced';
  n.overStartRuns = 0;
  n.overStartWickets = 0;
  n.recent = [];
  n.notes = [];
  if (index === 1) n.teams.map(impactSubstitution).forEach((sub) => {
    if (sub) note(n, `Impact substitute · ${nameOf(n, sub.teamId)}: ${playerById(sub.playerIn).name} replaces ${playerById(sub.playerOut).name}.`, 'info');
  });
  n.target = index === 1 ? (n.first?.runs ?? 0) + 1 : null;
  n.phase = 'play';
  note(
    n,
    index === 0
      ? `${nameOf(n, batTeam)} bat first · ${n.pitch} pitch.`
      : `${nameOf(n, batTeam)} need ${n.target} to win.`,
    'info',
  );
}

export function availableBowlers(s: LiveState): Player[] {
  return eligibleBowlers(s.attack.map(playerById), (id) => s.bowlRows[id]?.balls ?? 0, s.balls, s.lastBowlerId);
}

export function chooseBowler(s: LiveState, bowlerId: string): LiveState {
  if (s.phase !== 'play' || s.bowlerId) return s;
  if (!availableBowlers(s).some((p) => p.id === bowlerId)) return s;
  const n = clone(s);
  n.bowlerId = bowlerId;
  return n;
}

export function setField(s: LiveState, field: FieldSet): LiveState {
  if (s.phase !== 'play') return s;
  const n = clone(s);
  n.fieldSet = field;
  return n;
}

function autoBowler(s: LiveState): string | null {
  const options = availableBowlers(s);
  if (!options.length) return null;
  const f = pitchFactors(s.pitch);
  const weights = options.map((p) => {
    const fit = isSpinner(p) ? f.spin : f.pace;
    const used = s.bowlRows[p.id]?.balls ?? 0;
    return Math.max(8, p.bowling) * fit + p.t20 * 0.15 + 8 - used * 0.6;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rand(s) * total;
  for (let i = 0; i < options.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return options[i].id;
  }
  return options[options.length - 1].id;
}

/** Bowl the next ball. The batter's intent changes the risk and the reward. */
export function nextBall(s: LiveState, intent: Intent = 'rotate'): LiveState {
  if (s.phase !== 'play') return s;
  const n = clone(s);
  if (!n.bowlerId) {
    const pick = autoBowler(n);
    if (!pick) {
      endInnings(n);
      return n;
    }
    n.bowlerId = pick;
  }
  bowlBall(n, intent);
  return n;
}

function bowlBall(n: LiveState, intent: Intent): void {
  const bowler = playerById(n.bowlerId!);
  const bat = playerById(n.order[n.striker]);
  const f = pitchFactors(n.pitch);
  const batRow = n.batRows[bat.id];
  const bowlRow = n.bowlRows[bowler.id];
  const batHome = n.batTeam === n.fixture.home;
  const bowlHome = n.bowlTeam === n.fixture.home;
  const battingTeam = teamOf(n, n.batTeam), bowlingTeam = teamOf(n, n.bowlTeam);
  const skills = ballSkills(bat, bowler, batHome, bowlHome,
    skillMultiplier(battingTeam, bat.id, 'batting', n.inningsIndex === 1 ? effectiveXI(battingTeam) : battingTeam.xi),
    skillMultiplier(bowlingTeam, bowler.id, 'bowling', n.inningsIndex === 1 ? effectiveXI(bowlingTeam) : bowlingTeam.xi));
  const batSkill = skills.batting, bowlSkill = skills.bowling;
  const style = isSpinner(bowler) ? f.spin : f.pace;
  const intentWicket = intent === 'block' ? 0.62 : intent === 'attack' ? 1.95 : 1;
  const fieldWicket = n.fieldSet === 'attack' ? 1.22 : n.fieldSet === 'defend' ? 0.86 : 1;
  const wicketProb = wicketProbability(f.wicket, style, batSkill, bowlSkill, n.catchFactor, intentWicket * fieldWicket, 0.18);

  // A wide is an extra run and delivery, not a legal ball or ball faced.
  if (isWide(n.extras ?? 0, () => rand(n))) {
    n.extras = (n.extras ?? 0) + 1;
    n.runs += 1;
    bowlRow.runs += 1;
    (n.deliveries ??= []).push({ batterId: bat.id, bowlerId: bowler.id, runs: 1, extra: 'wide', wicket: false });
    n.recent = [...n.recent, 'WD'].slice(-12);
    note(n, `Wide ball. ${bowler.name} concedes an extra.`, 'run', `${Math.floor(n.balls / 6)}.${n.balls % 6 + 1} wd`);
    if (n.target !== null && n.runs >= n.target) endInnings(n);
    return;
  }

  n.balls += 1;
  batRow.balls += 1;
  bowlRow.balls += 1;
  const ballLabel = `${Math.floor((n.balls - 1) / 6)}.${((n.balls - 1) % 6) + 1}`;
  const batName = bat.name;
  const bowlName = bowler.name;

  if (rand(n) < wicketProb) {
    (n.deliveries ??= []).push({ batterId: bat.id, bowlerId: bowler.id, runs: 0, extra: null, wicket: true });
    batRow.out = true;
    bowlRow.wickets += 1;
    n.wickets += 1;
    const roll = rand(n);
    const how = roll < 0.5 ? `caught at ${['long on', 'cover', 'deep midwicket', 'point', 'third man'][Math.floor(rand(n) * 5)]}` : roll < 0.8 ? 'bowled' : 'lbw';
    note(n, `WICKET! ${batName} ${how} — ${bowlName} strikes. ${n.wickets} down.`, 'wicket', ballLabel);
    if (bowlRow.wickets === 5) {
      note(n, `FIVE-FOR! ${bowlName} has ${bowlRow.wickets} wickets.`, 'milestone', ballLabel);
    }
    n.recent = [...n.recent, 'W'].slice(-12);
    if (n.nextBatter < n.order.length) {
      n.striker = n.nextBatter;
      n.nextBatter += 1;
    } else {
      n.wickets = 10;
    }
    if (n.wickets >= 10) {
      endInnings(n);
      return;
    }
  } else {
    let [w0, w1, w2, w3, w4, w6] = baseRunWeights(batSkill, bowlSkill, f.runs);
    if (intent === 'block') {
      w0 *= 2;
      w1 *= 1.15;
      w2 *= 0.75;
      w4 *= 0.35;
      w6 *= 0.2;
    } else if (intent === 'attack') {
      w0 *= 0.62;
      w2 *= 1.1;
      w3 *= 1.2;
      w4 *= 1.75;
      w6 *= 1.85;
    }
    if (n.fieldSet === 'attack') {
      w4 *= 1.15;
      w6 *= 1.2;
    } else if (n.fieldSet === 'defend') {
      w4 *= 0.85;
      w6 *= 0.78;
    }
    const value = runsTowardTarget(sampleRuns([w0, w1, w2, w3, w4, w6], () => rand(n)), n.runs, n.target);
    (n.deliveries ??= []).push({ batterId: bat.id, bowlerId: bowler.id, runs: value, extra: null, wicket: false });
    const runsBefore = batRow.runs;
    n.runs += value;
    bowlRow.runs += value;
    batRow.runs += value;
    if (value === 4) batRow.fours += 1;
    if (value === 6) batRow.sixes += 1;
    n.recent = [...n.recent, String(value)].slice(-12);

    if (value === 6) {
      note(n, `SIX! ${batName} launches ${bowlName} over the ropes.`, 'six', ballLabel);
    } else if (value === 4) {
      note(n, `FOUR! ${batName} finds the gap off ${bowlName}.`, 'four', ballLabel);
    } else if (value === 0) {
      note(n, `Dot ball. ${bowlName} keeps ${batName} quiet.`, 'dot', ballLabel);
    } else {
      note(n, `${value} run${value === 1 ? '' : 's'} — ${batName} works it into the gap.`, 'run', ballLabel);
    }
    if (runsBefore < 50 && batRow.runs >= 50 && batRow.runs < 100) {
      note(n, `FIFTY! ${batName} brings up ${batRow.runs} off ${batRow.balls} balls.`, 'milestone', ballLabel);
    }
    if (runsBefore < 100 && batRow.runs >= 100) {
      note(n, `CENTURY! ${batName} reaches ${batRow.runs}. Take a bow.`, 'milestone', ballLabel);
    }
    if (value % 2 === 1) [n.striker, n.nonStriker] = [n.nonStriker, n.striker];
  }

  if (n.balls % 6 === 0) {
    const overRuns = n.runs - n.overStartRuns;
    const overWkts = n.wickets - n.overStartWickets;
    if (overRuns === 0) bowlRow.maidens += 1;
    note(
      n,
      `End of over ${n.balls / 6}: ${overRuns} run${overRuns === 1 ? '' : 's'}${overWkts ? `, ${overWkts} wicket${overWkts === 1 ? '' : 's'}` : ''}.`,
      'info',
    );
    n.overStartRuns = n.runs;
    n.overStartWickets = n.wickets;
    n.lastBowlerId = n.bowlerId ?? '';
    n.bowlerId = null;
    [n.striker, n.nonStriker] = [n.nonStriker, n.striker];
    n.fieldSet = 'balanced';
  }

  if (n.balls >= INNINGS_BALLS || n.wickets >= 10) {
    endInnings(n);
    return;
  }
  if (n.target !== null && n.runs >= n.target) endInnings(n);
}

function snapshot(n: LiveState): Innings {
  const batting = n.order
    .map((id) => n.batRows[id])
    .filter((row): row is BattingRow => Boolean(row) && (row.balls > 0 || row.out || n.order.slice(0, 2).includes(row.playerId)));
  const bowling = n.attack
    .map((id) => n.bowlRows[id])
    .filter((row): row is BowlingRow => Boolean(row) && (row.balls > 0 || row.runs > 0));
  return {
    teamId: n.batTeam,
    runs: n.runs,
    wickets: n.wickets,
    balls: n.balls,
    batting,
    bowling,
    extras: n.extras ?? 0,
    deliveries: n.deliveries ?? [],
  };
}

function endInnings(n: LiveState): void {
  n.bowlerId = null;
  if (n.inningsIndex === 0) {
    n.first = snapshot(n);
    n.phase = 'break';
    note(
      n,
      `Innings over. ${nameOf(n, n.batTeam)} ${n.runs}/${n.wickets} in ${oversText(n.balls)} overs.`,
      'info',
    );
    return;
  }
  n.phase = 'done';
  note(n, `Match over. ${nameOf(n, n.batTeam)} finish on ${n.runs}/${n.wickets}.`, 'info');
}

/** Start the chase after the first innings break. */
export function startChase(s: LiveState): LiveState {
  if (s.phase !== 'break') return s;
  const n = clone(s);
  setupInnings(n, 1);
  return n;
}

/** Play out the rest of the innings with no more input. */
export function simRest(s: LiveState, plan: CaptainPlan = 'balanced'): LiveState {
  let n = s;
  let guard = 0;
  while (n.phase === 'play' && guard < 300) {
    guard += 1;
    if (n.batTeam === n.userTeam) {
      const intent = plan === 'attack' ? 'attack' : plan === 'protect' ? (n.wickets >= 6 ? 'block' : 'rotate') : autoIntent(n);
      n = nextBall(n, intent);
    } else {
      const field = plan === 'attack' ? 'attack' : plan === 'protect' ? 'defend' : 'balanced';
      n = nextBall(setField(n, field), autoIntent(n));
    }
  }
  return n;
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

/** Turn a finished live match into a match record for the season. */
export function toMatch(s: LiveState): Match | null {
  if (s.phase !== 'done' || !s.first) return null;
  const first = s.first;
  const second = snapshot(s);
  const tie = first.runs === second.runs;
  const winner = tie ? null : first.runs > second.runs ? first.teamId : second.teamId;
  let result = 'Match tied';
  if (!tie && winner !== null) {
    if (winner === second.teamId) {
      const margin = 10 - second.wickets;
      result = `${nameOf(s, second.teamId)} won by ${margin} wicket${margin === 1 ? '' : 's'}`;
    } else {
      const margin = first.runs - second.runs;
      result = `${nameOf(s, first.teamId)} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }
  return {
    id: s.fixture.id,
    stage: s.fixture.stage,
    round: s.fixture.round,
    home: s.fixture.home,
    away: s.fixture.away,
    venue: s.venue,
    city: s.city,
    pitch: s.pitch,
    innings: [addShotMetadata(first, 0, s.fixture.id), addShotMetadata(second, 1, s.fixture.id)],
    result,
    winner,
    tie,
    potm: pickPotm(first, second),
    impactSubs: s.teams.map(impactSubstitution).filter((sub): sub is NonNullable<typeof sub> => sub !== null),
    live: true,
  };
}

/** The striker and the non-striker, in that order. */
export function currentPair(s: LiveState): { striker: BattingRow | null; nonStriker: BattingRow | null } {
  return {
    striker: s.batRows[s.order[s.striker]] ?? null,
    nonStriker: s.batRows[s.order[s.nonStriker]] ?? null,
  };
}

export function overText(s: LiveState): string {
  return oversText(s.balls);
}

/**
 * How likely your team is to win, from 0 to 1. It is a rough live read of the
 * score, the wickets and the chase, made only to give the match a pulse.
 */
export function winPulse(s: LiveState): number {
  const userBatting = s.batTeam === s.userTeam;
  if (s.phase === 'call' || s.phase === 'decide') return 0.5;
  if (s.phase === 'done') {
    const first = s.first;
    if (!first) return 0.5;
    if (first.runs === s.runs) return 0.5;
    return s.runs > first.runs ? (userBatting ? 1 : 0) : userBatting ? 0 : 1;
  }
  if (s.inningsIndex === 0) {
    // One over is a small sample, so the read starts near a normal score and sharpens as the innings goes.
    const rate = s.balls ? (s.runs * 6) / s.balls : 8;
    const trust = Math.min(1, s.balls / 72);
    const blended = rate * trust + 8.2 * (1 - trust);
    const projected = blended * OVERS;
    let edge = (projected - 165) / 90;
    edge += (5 - s.wickets) * 0.012;
    const chance = clamp(0.05, 0.95, 0.5 + (userBatting ? edge : -edge));
    return chance;
  }
  const need = (s.target ?? 0) - s.runs;
  const ballsLeft = INNINGS_BALLS - s.balls;
  if (need <= 0) return userBatting ? 1 : 0;
  if (ballsLeft <= 0 || s.wickets >= 10) return userBatting ? 0 : 1;
  const rrr = (need * 6) / ballsLeft;
  const wicketsLeft = 10 - s.wickets;
  const batChance = clamp(0.02, 0.98, 0.5 + (8.2 - rrr) * 0.1 + (wicketsLeft - 5) * 0.02);
  return userBatting ? batChance : 1 - batChance;
}

/**
 * The intent the batting side picks on its own while you bowl. They chase the
 * rate when it climbs and play safe when the match is in hand.
 */
export function autoIntent(s: LiveState): Intent {
  if (s.target === null) {
    if (s.balls >= 96) return 'attack';
    if (s.wickets >= 7) return 'rotate';
    return s.balls >= 72 ? 'attack' : 'rotate';
  }
  const need = s.target - s.runs;
  const ballsLeft = Math.max(1, INNINGS_BALLS - s.balls);
  const rrr = (need * 6) / ballsLeft;
  if (rrr > 11) return 'attack';
  if (rrr < 6.5) return 'rotate';
  return s.wickets < 6 ? 'rotate' : 'attack';
}

/** Runs scored so far in the over that is in progress. */
export function runsThisOver(s: LiveState): number {
  return s.runs - s.overStartRuns;
}
