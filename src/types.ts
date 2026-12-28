export type Role = 'Batter' | 'Bowler' | 'All-rounder' | 'Wicketkeeper';
export type AuctionMode = 'open' | 'sealed' | 'duel' | 'draft' | 'roulette';
export type PlayerPool = 'mixed' | 'current' | 'legends' | 'goated';
export type RouletteStyle = 'spin-role' | 'fixed-order';
export type Phase = 'setup' | 'auction' | 'squads' | 'season' | 'results';
export type BotLevel = 'easy' | 'normal' | 'hard';
export type MatchView = 'cinema' | 'watch' | 'fast';
export interface MatchPlayback { matchId: string; step: number; view: MatchView; auto: boolean; unit?: 'delivery'; rate?: 1 | 2 | 4; lite?: boolean; night?: boolean; }

export interface AuctionSet {
  name: string;
  from: number;
  to: number;
}

export interface Lineup {
  xi: string[];
  impact: string | null;
}
export type Pitch = 'Flat deck' | 'Green top' | 'Dry turner' | 'Balanced';

export interface Team {
  name: string;
  owner: string;
  city: string;
  venue: string;
  pitch: Pitch;
  color: string;
  bot: boolean;
}

export interface PlayerBase {
  name: string;
  country: string;
  role: Role;
  battingHand: 'Right' | 'Left';
  bowlingStyle: string;
  basePrice: number;
  batting: number;
  bowling: number;
  fielding: number;
  /** Overall game rating in runtime players (raw source uses this field for T20). */
  t20: number;
  odi: number;
  test: number;
}

export interface Player extends PlayerBase {
  id: string;
}

export interface LotRecord {
  playerId: string;
  teamId: number | null;
  price: number;
  round: number;
  auto?: boolean;
}

export interface BattingRow {
  playerId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
}

export interface BowlingRow {
  playerId: string;
  balls: number;
  runs: number;
  wickets: number;
  maidens: number;
}

/** One simulated delivery; wides do not count as legal balls. */
export interface Delivery {
  batterId: string;
  bowlerId: string;
  runs: number;
  extra: 'wide' | null;
  wicket: boolean;
  /** Synthetic direction in degrees and normalised distance; absent in older saves. */
  shotAngleDeg?: number;
  shotLength?: number;
}

export interface Innings {
  teamId: number;
  runs: number;
  wickets: number;
  balls: number;
  overs?: number;
  batting: BattingRow[];
  bowling: BowlingRow[];
  /** Optional for matches saved before delivery tracking was added. */
  deliveries?: Delivery[];
  /** Compact, lossless archive of earlier completed deliveries. */
  deliveryArchive?: string;
  extras?: number;
}

export type Stage = 'league' | 'playoff' | 'final';
export type TournamentFormat = 'classic' | 'quick' | 'playoffs' | 'final-only';

/** One team's XI and ground for the season. */
export interface SeasonTeam {
  id: number;
  name: string;
  xi: string[];
  impact?: string | null;
  city: string;
  venue: string;
  pitch: Pitch;
  /** Bounded skill adjustments earned in earlier matches of this season. */
  form?: Record<string, number>;
}

export interface AuctionRivalry {
  a: number;
  b: number;
  contests: number;
  lastLot: number;
}

/** One scheduled match, played later. */
export interface Fixture {
  id: string;
  stage: Stage;
  round: number;
  home: number;
  away: number;
}

export interface ImpactSubstitution { teamId: number; playerIn: string; playerOut: string; }

export interface Match {
  id: string;
  stage: Stage;
  round: number;
  home: number;
  away: number;
  venue: string;
  city: string;
  pitch: Pitch;
  innings: [Innings, Innings];
  result: string;
  winner: number | null;
  tie: boolean;
  potm: string;
  /** Substitutions made at the innings break (absent in older saves). */
  impactSubs?: ImpactSubstitution[];
  /** True when a person played this match ball by ball. */
  live?: boolean;
}

export interface TableRow {
  teamId: number;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
  nrr: number;
}

export interface PlayerSeasonStats {
  playerId: string;
  teamId: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  potm: number;
}

export interface Awards {
  bestBatter: string;
  bestBowler: string;
  bestAllRounder: string;
  pott: string;
  orangeCap: string;
  purpleCap: string;
}

export interface Season {
  seed: string;
  matchOvers?: 5 | 10 | 20 | 50;
  format?: TournamentFormat | 'final-only';
  /** Host-authoritative pre-final preparation deadline, persisted across reloads. */
  finalPrep?: { fixtureId: string; deadlineMs: number };
  teams: SeasonTeam[];
  /** Every scheduled match. The final appears after the league ends. */
  fixtures: Fixture[];
  /** Only the matches already played. */
  matches: Match[];
  table: TableRow[];
  champion: number;
  runnerUp: number;
  awards: Awards;
  stats: PlayerSeasonStats[];
  rivalries?: AuctionRivalry[];
}

export interface GameState {
  v: number;
  phase: Phase;
  teams: Team[];
  /** Who bids for each team in an online room: the host, a guest or a bot. */
  controllers?: ('host' | 'guest' | 'bot')[];
  purse: number;
  maxSquad: number;
  mode: AuctionMode;
  showRatings: boolean;
  pool: PlayerPool;
  bidTimer: number;
  matchOvers?: 5 | 10 | 20 | 50;
  tournamentFormat?: TournamentFormat;
  /** Host transport outage: clocks and authoritative actions are temporarily frozen. */
  roomPausedAt?: number;
  /** Authoritative open-bid deadline; null deadline means the host paused it. */
  openClock?: { deadlineMs: number | null; remainingMs: number };
  /** Teams that have placed a bid on the current open lot. */
  bidParticipants?: number[];
  /** Most recent authoritative bids for the current open lot. */
  openBidHistory?: { teamId: number; amount: number }[];
  rivalries?: AuctionRivalry[];
  botLevel: BotLevel;
  playedCount: number;
  seed: string;
  order: number[];
  lots: string[];
  sets: AuctionSet[];
  lotIndex: number;
  lineups: (Lineup | null)[];
  selecting: number;
  purses: number[];
  squads: string[][];
  history: LotRecord[];
  bid: number | null;
  bidder: number | null;
  passed: number[];
  /** Authoritative undo deadline for passes on the current open-auction lot. */
  passUndoUntil?: Record<number, number>;
  /** Per-seat generation prevents an old undo from affecting a later pass on the same lot. */
  passUndoGeneration?: Record<number, number>;
  /** Guest intent only; the host validates it and never copies it into room state. */
  undoPassRequest?: { teamId: number; lotIndex: number; generation: number };
  sealedBids: Record<number, number>;
  sealedClock?: { lotIndex: number; deadlineMs: number | null; remainingMs?: number };
  /** Duel bids are host-authoritative and masked for other seats until reveal. */
  duelBids?: Record<number, { playerId: string; amount: number; auto?: boolean } | null>;
  duelResults?: { teamId: number; playerId: string; selectedId: string; amount: number; fallback: boolean; auto?: boolean }[];
  draftChoice?: { teamId: number; playerId: string; lotIndex: number };
  rouletteAvailableIds?: string[];
  rouletteStyle?: RouletteStyle;
  rouletteTurn?: number;
  rouletteChoice?: { teamId: number; playerId: string; franchise: string; role: Role };
  /** The host publishes the drawn result and the shared player-selection deadline. */
  rouletteRound?: { teamId: number; franchise: string; role: Role; deadlineMs: number };
  /** Guest intent to begin the deterministic draw for this pick. */
  rouletteStart?: { teamId: number; pickIndex: number };
  duelSeconds?: 10 | 20 | 30;
  duelDeadlineMs?: number;
  /** Keep-or-give timer duration and current pair deadline; one duration is reused for every pick. */
  draftPickSeconds?: 15 | 20 | 25 | 30;
  draftDeadlineMs?: number;
  duelNextMs?: number;
  /** Teams currently revising a submitted bid. Their last submitted bid remains valid. */
  sealedEditing?: number[];
  /** Host-controlled reveal order; guests receive only the already opened prefix. */
  sealedRevealOrder?: number[];
  sealedRevealCount?: number;
  revealed: boolean;
  log: string[];
  notices: string[];
  muted: boolean;
  season: Season | null;
  /** Host-controlled match broadcast shared with online guests. */
  matchPlayback?: MatchPlayback;
}

