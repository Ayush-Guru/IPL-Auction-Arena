import type { AuctionMode, AuctionSet, BotLevel, GameState, Player, PlayerPool, Team } from '../types';
import { playerById, playersForPool } from './players';
import { hashSeed, mulberry32, randomSeed, shuffle } from './rng';
import { cr, round2 } from './format';
import {
  DEFAULT_BID_TIMER,
  MAX_OVERSEAS_SQUAD,
  MIN_BOWLING_OPTIONS,
  MIN_INDIAN_SQUAD,
  MIN_SQUAD,
  RESERVE,
  maxOverseasFor,
} from './constants';
import { canAddToSquad, isOverseas, squadNeed } from './squad';
import { SET_ORDER, playerSet, type SetName } from './sets';

export interface GameOptions {
  teams: Team[];
  purse: number;
  maxSquad: number;
  mode: AuctionMode;
  showRatings: boolean;
  pool: PlayerPool;
  bidTimer: number;
  botLevel?: BotLevel;
}

export function createGame(opts: GameOptions): GameState {
  const seed = randomSeed();
  const rng = mulberry32(hashSeed(seed));
  const teams: Team[] = opts.teams.map((team, i) => ({
    name: team.name.trim() || `Team ${i + 1}`,
    owner: team.owner.trim(),
    city: team.city,
    venue: team.venue,
    pitch: team.pitch,
    color: team.color || '#2a6df4',
    bot: Boolean(team.bot),
  }));
  const { lots, sets } = buildSets(playersForPool(opts.pool), rng);
  const order = shuffle(teams.map((_, i) => i), rng);
  const state: GameState = {
    v: 1,
    phase: 'auction',
    teams,
    purse: opts.purse,
    maxSquad: opts.maxSquad,
    mode: opts.mode,
    showRatings: opts.showRatings,
    pool: opts.pool,
    bidTimer: opts.bidTimer || DEFAULT_BID_TIMER,
    botLevel: opts.botLevel ?? 'hard',
    playedCount: 0,
    seed,
    order,
    lots,
    sets,
    lotIndex: 0,
    lineups: teams.map(() => null),
    selecting: 0,
    purses: teams.map(() => opts.purse),
    squads: teams.map(() => []),
    history: [],
    bid: null,
    bidder: null,
    passed: [],
    sealedBids: {},
    revealed: false,
    log: [`Auction order: ${order.map((i) => teams[i].name).join(' → ')}`],
    notices: [],
    muted: false,
    season: null,
  };
  const first = currentLot(state);
  if (first) state.log.push(`LOT 1: ${first.name} — base ${cr(first.basePrice)}`);
  return state;
}

export function cloneState(s: GameState): GameState {
  return structuredClone(s);
}

/** Split the pool into IPL-style sets: marquee first, then one set per role. */
function buildSets(pool: Player[], rng: () => number): { lots: string[]; sets: AuctionSet[] } {
  const marqueeCount = Math.max(6, Math.round(pool.length * 0.05));
  const marquee = [...pool].sort((a, b) => b.t20 - a.t20).slice(0, marqueeCount);
  const marqueeIds = new Set(marquee.map((p) => p.id));
  const groups: Record<SetName, Player[]> = {
    Marquee: marquee,
    Batters: [],
    Wicketkeepers: [],
    'All-rounders': [],
    'Fast bowlers': [],
    Spinners: [],
  };
  pool.forEach((p) => {
    if (!marqueeIds.has(p.id)) groups[playerSet(p)].push(p);
  });

  const lots: string[] = [];
  const sets: AuctionSet[] = [];
  SET_ORDER.forEach((name) => {
    const ids = shuffle(groups[name].map((p) => p.id), rng);
    if (ids.length === 0) return;
    sets.push({ name, from: lots.length, to: lots.length + ids.length });
    lots.push(...ids);
  });
  return { lots, sets };
}

export function currentSet(s: GameState): AuctionSet | null {
  return s.sets.find((set) => s.lotIndex >= set.from && s.lotIndex < set.to) ?? null;
}

/** Host power: pass over every remaining player in the current set. */
export function skipSet(s: GameState): GameState {
  const set = currentSet(s);
  if (!set) return s;
  const n = cloneState(s);
  for (let i = n.lotIndex; i < set.to; i += 1) {
    n.history.push({ playerId: n.lots[i], teamId: null, price: 0, round: i + 1 });
  }
  n.log.push(`HOST SKIP: ${set.to - n.lotIndex} players in the ${set.name} set were passed over`);
  n.lotIndex = set.to;
  n.bid = null;
  n.bidder = null;
  n.passed = [];
  n.sealedBids = {};
  delete n.sealedEditing;
  delete n.sealedRevealOrder;
  delete n.sealedRevealCount;
  n.revealed = false;
  scanFromCurrent(n);
  return n;
}

export function currentLot(s: GameState): Player | null {
  const id = s.lots[s.lotIndex];
  return id ? playerById(id) : null;
}

/** Sealed-bid priority: rotates every lot. */
export function priorityOrder(s: GameState): number[] {
  const n = s.teams.length;
  if (!n) return [];
  const start = s.lotIndex % n;
  return [...s.order.slice(start), ...s.order.slice(0, start)];
}

function playersStillNeeded(s: GameState): number {
  return s.teams.reduce((sum, _, i) => sum + Math.max(0, MIN_SQUAD - s.squads[i].length), 0);
}

/** Keep enough lots left for every team to reach 11 players. */
function lotBudgetAllows(s: GameState, teamId: number): boolean {
  const remaining = s.lots.length - s.lotIndex;
  const needAfter = playersStillNeeded(s) - (s.squads[teamId].length < MIN_SQUAD ? 1 : 0);
  return remaining - 1 >= needAfter;
}

/** Highest amount a team may bid and still keep 0.5 cr for every player it still must buy. */
export function maxBidFor(s: GameState, teamId: number): number {
  const squadSize = s.squads[teamId].length;
  if (squadSize >= s.maxSquad) return 0;
  const stillNeeded = Math.max(0, MIN_SQUAD - (squadSize + 1));
  return Math.max(0, round2(s.purses[teamId] - stillNeeded * RESERVE));
}

function overseasCount(s: GameState, teamId: number): number {
  return s.squads[teamId].map(playerById).filter(isOverseas).length;
}

function indianCount(s: GameState, teamId: number): number {
  return s.squads[teamId].map(playerById).filter((p) => !isOverseas(p)).length;
}

function keeperCount(s: GameState, teamId: number): number {
  return s.squads[teamId].map(playerById).filter((p) => p.role === 'Wicketkeeper').length;
}

/** The overseas cap for this game's squad size: 12 allows 4, 13 allows 5, 14 and 15 allow 6. */
export function overseasLimit(s: GameState): number {
  return maxOverseasFor(s.maxSquad);
}

export function overseasLeft(s: GameState, teamId: number): number {
  return Math.max(0, overseasLimit(s) - overseasCount(s, teamId));
}

function overseasAllows(s: GameState, teamId: number, p: Player): boolean {
  return !isOverseas(p) || overseasCount(s, teamId) < overseasLimit(s);
}

/** A squad must always keep room for eight Indian players. */
function indianRoomAllows(s: GameState, teamId: number, p: Player): boolean {
  if (!isOverseas(p)) return true;
  const indians = indianCount(s, teamId);
  if (indians >= MIN_INDIAN_SQUAD) return true;
  const roomAfter = s.maxSquad - (s.squads[teamId].length + 1);
  return roomAfter >= MIN_INDIAN_SQUAD - indians;
}

function indianLotsLeft(s: GameState): number {
  let total = 0;
  for (let i = s.lotIndex; i < s.lots.length; i += 1) {
    if (!isOverseas(playerById(s.lots[i]))) total += 1;
  }
  return total;
}

function keeperLotsLeft(s: GameState): number {
  let total = 0;
  for (let i = s.lotIndex; i < s.lots.length; i += 1) {
    if (playerById(s.lots[i]).role === 'Wicketkeeper') total += 1;
  }
  return total;
}

/**
 * Keep the pool fair: do not let teams hoard Indian players or keepers while
 * another team still needs them to field a legal XI.
 */
function distributionAllows(s: GameState, teamId: number, p: Player): boolean {
  if (isOverseas(p)) {
    if (p.role !== 'Wicketkeeper') return true;
    if (keeperCount(s, teamId) === 0) return true;
    const needy = s.teams.reduce((sum, _, i) => sum + (keeperCount(s, i) === 0 ? 1 : 0), 0);
    return keeperLotsLeft(s) - 1 >= needy;
  }
  if (indianCount(s, teamId) < MIN_INDIAN_SQUAD) return true;
  const need = s.teams.reduce(
    (sum, _, i) => sum + Math.max(0, MIN_INDIAN_SQUAD - indianCount(s, i)),
    0,
  );
  return indianLotsLeft(s) - 1 >= need;
}

export function nextOpenBid(s: GameState, increment: number): number {
  const lot = currentLot(s);
  if (!lot) return 0;
  return s.bid === null ? lot.basePrice : round2(s.bid + increment);
}

/** Explain why a team cannot place this bid, including squad-building constraints. */
export function openBidBlockReason(s: GameState, teamId: number, increment: number): string | null {
  const lot = currentLot(s);
  if (s.mode !== 'open' || !lot || !s.teams[teamId] || !s.squads[teamId]) return 'Bid unavailable';
  if (s.bidder === teamId) return 'Leading';
  if (s.passed.includes(teamId)) return 'Passed this lot';
  if (s.squads[teamId].length >= s.maxSquad) return 'Squad full';
  if (!overseasAllows(s, teamId, lot)) return 'Overseas slots full';
  if (!indianRoomAllows(s, teamId, lot)) return 'Keep room for Indian players';
  if (!distributionAllows(s, teamId, lot)) return 'Players reserved for other squads';
  if (!lotBudgetAllows(s, teamId)) return 'Players reserved for other squads';
  if (maxBidFor(s, teamId) < nextOpenBid(s, increment)) return `Purse short · max ${cr(maxBidFor(s, teamId))}`;
  return null;
}

export function canOpenBid(s: GameState, teamId: number, increment: number): boolean {
  return openBidBlockReason(s, teamId, increment) === null;
}

export function canSealedBid(s: GameState, teamId: number): boolean {
  const lot = currentLot(s);
  if (!lot) return false;
  if (s.passed.includes(teamId)) return false;
  if (s.squads[teamId].length >= s.maxSquad) return false;
  if (!overseasAllows(s, teamId, lot)) return false;
  if (!indianRoomAllows(s, teamId, lot)) return false;
  if (!distributionAllows(s, teamId, lot)) return false;
  if (!lotBudgetAllows(s, teamId)) return false;
  return maxBidFor(s, teamId) >= lot.basePrice;
}

export function placeBid(s: GameState, teamId: number, increment: number): GameState {
  if (!canOpenBid(s, teamId, increment)) return s;
  const amount = nextOpenBid(s, increment);
  const n = cloneState(s);
  n.bid = amount;
  n.bidder = teamId;
  n.log.push(`${n.teams[teamId].name} bids ${cr(amount)}`);
  return n;
}

/** Explicitly bid the team's maximum, including on the opening bid. */
export function placeMaxBid(s: GameState, teamId: number): GameState {
  if (!canOpenBid(s, teamId, 0.01)) return s;
  const amount = maxBidFor(s, teamId);
  const n = cloneState(s);
  n.bid = amount;
  n.bidder = teamId;
  n.log.push(`${n.teams[teamId].name} bids ${cr(amount)}`);
  return n;
}

export function passLot(s: GameState, teamId: number): GameState {
  if (s.mode === 'sealed' && (s.revealed || s.sealedRevealOrder || s.sealedBids[teamId] !== undefined)) return s;
  if (s.bidder === teamId || s.passed.includes(teamId)) return s;
  if (s.squads[teamId].length >= s.maxSquad) return s;
  const n = cloneState(s);
  n.passed.push(teamId);
  n.log.push(`${n.teams[teamId].name} passes`);
  return n;
}

export function submitSealed(s: GameState, teamId: number, raw: number): GameState {
  const lot = currentLot(s);
  if (!lot || s.mode !== 'sealed' || s.revealed || s.sealedRevealOrder) return s;
  if (!canSealedBid(s, teamId)) return s;
  const amount = round2(raw);
  if (!Number.isFinite(amount) || amount < lot.basePrice || amount > maxBidFor(s, teamId)) return s;
  const n = cloneState(s);
  n.sealedBids[teamId] = amount;
  n.sealedEditing = (n.sealedEditing ?? []).filter((id) => id !== teamId);
  n.log.push(`${n.teams[teamId].name} ${s.sealedBids[teamId] === undefined ? 'locked' : 'updated'} a sealed bid`);
  return n;
}

/** Start/cancel a revision without discarding the last submitted amount. */
export function editSealedBid(s: GameState, teamId: number, editing: boolean): GameState {
  if (s.mode !== 'sealed' || s.revealed || s.sealedRevealOrder || s.sealedBids[teamId] === undefined) return s;
  const ids = s.sealedEditing ?? [];
  if (ids.includes(teamId) === editing) return s;
  return { ...s, sealedEditing: editing ? [...ids, teamId] : ids.filter((id) => id !== teamId) };
}

/** All eligible teams have either submitted or passed, with no edits in progress. */
export function sealedReady(s: GameState): boolean {
  return s.mode === 'sealed' && !(s.sealedEditing?.length) && s.teams.every((_, i) =>
    s.passed.includes(i) || !canSealedBid(s, i) || s.sealedBids[i] !== undefined,
  );
}

/** Begin revealing bids from lowest to highest; the tie-priority winner is last. */
export function beginSealedReveal(s: GameState): GameState {
  if (s.mode !== 'sealed' || s.revealed || s.sealedRevealOrder) return s;
  const entries = Object.entries(s.sealedBids).map(([id, amount]) => [Number(id), amount] as [number, number]);
  if (!entries.length) return revealSealed(s);
  const priority = priorityOrder(s);
  entries.sort((a, b) => a[1] - b[1] || priority.indexOf(b[0]) - priority.indexOf(a[0]));
  return { ...s, sealedRevealOrder: entries.map(([id]) => id), sealedRevealCount: 0 };
}

export function revealSealed(s: GameState): GameState {
  if (s.mode !== 'sealed' || s.revealed) return s;
  const n = cloneState(s);
  const entries = Object.entries(n.sealedBids).map(([k, v]) => [Number(k), v] as [number, number]);
  if (entries.length === 0) {
    const lot = currentLot(n);
    n.revealed = true;
    if (lot) n.log.push(`NO BIDS: ${lot.name} is UNSOLD`);
    n.history.push({ playerId: n.lots[n.lotIndex], teamId: null, price: 0, round: n.lotIndex + 1 });
    advance(n);
    return n;
  }
  const prio = priorityOrder(n);
  entries.sort((a, b) => b[1] - a[1] || prio.indexOf(a[0]) - prio.indexOf(b[0]));
  const [winner, amount] = entries[0];
  n.bid = amount;
  n.bidder = winner;
  n.revealed = true;
  n.log.push(`SEALED BIDS OPEN: ${n.teams[winner].name} is highest at ${cr(amount)}`);
  if (entries.length > 1 && entries[1][1] === amount) {
    n.log.push(`Tie at ${cr(amount)} — ${n.teams[winner].name} had priority this round`);
  }
  return n;
}

export function sellLot(s: GameState): GameState {
  const lot = currentLot(s);
  if (!lot || s.bid === null || s.bidder === null) return s;
  const n = cloneState(s);
  const teamId = n.bidder!;
  const price = n.bid!;
  n.purses[teamId] = round2(n.purses[teamId] - price);
  n.squads[teamId].push(lot.id);
  n.history.push({ playerId: lot.id, teamId, price, round: n.lotIndex + 1 });
  n.log.push(`SOLD! ${lot.name} to ${n.teams[teamId].name} for ${cr(price)}`);
  if (isOverseas(lot) && overseasCount(n, teamId) >= overseasLimit(n)) {
    n.log.push(`${n.teams[teamId].name} has ${overseasLimit(n)} overseas players — no more overseas buys`);
  }
  advance(n);
  return n;
}

export function unsoldLot(s: GameState): GameState {
  const lot = currentLot(s);
  if (!lot) return s;
  const n = cloneState(s);
  n.history.push({ playerId: lot.id, teamId: null, price: 0, round: n.lotIndex + 1 });
  n.log.push(`UNSOLD: ${lot.name}`);
  advance(n);
  return n;
}

export function canBuy(s: GameState, teamId: number, player: Player): boolean {
  if (s.squads[teamId].length >= s.maxSquad) return false;
  if (!overseasAllows(s, teamId, player)) return false;
  if (!indianRoomAllows(s, teamId, player)) return false;
  if (!distributionAllows(s, teamId, player)) return false;
  if (!lotBudgetAllows(s, teamId)) return false;
  return maxBidFor(s, teamId) >= player.basePrice;
}

function advance(n: GameState) {
  n.bid = null;
  n.bidder = null;
  n.passed = [];
  n.sealedBids = {};
  delete n.sealedEditing;
  delete n.sealedRevealOrder;
  delete n.sealedRevealCount;
  n.revealed = false;
  n.lotIndex += 1;
  scanFromCurrent(n);
}

/** Move forward until a lot that some team can buy, then finish the auction. */
function scanFromCurrent(n: GameState) {
  while (n.lotIndex < n.lots.length) {
    const lot = playerById(n.lots[n.lotIndex]);
    const anyone = n.teams.some((_, t) => canBuy(n, t, lot));
    if (anyone) {
      n.log.push(`LOT ${n.lotIndex + 1}: ${lot.name} — base ${cr(lot.basePrice)}`);
      return;
    }
    n.history.push({ playerId: lot.id, teamId: null, price: 0, round: n.lotIndex + 1 });
    n.log.push(`UNSOLD: ${lot.name} — no team can bid`);
    n.lotIndex += 1;
  }
  finalizeSquads(n);
}

/**
 * Fill every squad to 11 players and add a keeper or bowling options if the
 * auction left a squad short of a legal XI. Extra players come from the unsold
 * pool at base price. If the squad is full or at the overseas limit, the
 * weakest spare player is released and his fee goes back into the purse.
 */
function finalizeSquads(n: GameState) {
  const inSquad = new Set(n.squads.flat());
  const unsold = playersForPool(n.pool ?? 'mixed')
    .filter((p) => !inSquad.has(p.id))
    .sort((a, b) => a.basePrice - b.basePrice || b.t20 - a.t20);

  n.notices = [
    'Auction complete. Short squads were auto-filled from the unsold pool at base price.',
    'A keeper and five bowling options were added where a squad was short of a legal XI.',
  ];

  for (let t = 0; t < n.teams.length; t += 1) {
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const indianShort = n.squads[t].map(playerById).filter((p) => !isOverseas(p)).length < MIN_INDIAN_SQUAD;
      const need = squadNeed(n.squads[t]) ?? (indianShort ? 'indian' : null);
      if (!need) break;
      const wantKeeper = need === 'keeper';
      const wantBowl = need === 'bowling';
      const isRole = wantKeeper || wantBowl;
      const roleMatch = (p: Player) =>
        (!wantKeeper || p.role === 'Wicketkeeper') &&
        (!wantBowl || p.role === 'Bowler' || p.role === 'All-rounder') &&
        (need !== 'indian' || !isOverseas(p));
      const mustBeIndian = need === 'indian' || indianShort;
      const sortPick = (a: Player, b: Player) => {
        if (mustBeIndian && isOverseas(a) !== isOverseas(b)) return isOverseas(a) ? 1 : -1;
        return a.basePrice - b.basePrice || a.t20 - b.t20;
      };

      const eligible = unsold.filter((p) => roleMatch(p) && canAddToSquad(n.squads[t], p, n.maxSquad));
      let target: Player | undefined = eligible.slice().sort(sortPick)[0];
      let swap = false;
      if (!target) {
        target = unsold.filter(roleMatch).sort(sortPick)[0];
        swap = true;
      }
      if (!target) break;
      if (!isRole && need !== 'indian' && n.squads[t].length >= n.maxSquad) break;
      if (need === 'indian' && n.squads[t].length >= n.maxSquad) swap = true;
      if (isRole && n.squads[t].length >= n.maxSquad) swap = true;
      if (swap && !releaseFor(n, t, target, unsold, need === 'indian')) break;

      const price = round2(Math.min(target.basePrice, n.purses[t]));
      n.purses[t] = round2(n.purses[t] - price);
      n.squads[t].push(target.id);
      unsold.splice(unsold.indexOf(target), 1);
      n.history.push({ playerId: target.id, teamId: t, price, round: n.lots.length, auto: true });
      n.notices.push(`${n.teams[t].name} auto-filled ${target.name} at ${cr(price)}`);
    }
  }
  n.log.push('Auction complete.');
  n.phase = 'squads';
}

/** Release the cheapest spare player so a required role player can join. */
function releaseFor(n: GameState, teamId: number, target: Player, unsold: Player[], replaceOverseas = false): boolean {
  const squad = n.squads[teamId].map(playerById);
  const overseasFull = isOverseas(target) && squad.filter(isOverseas).length >= maxOverseasFor(n.maxSquad);
  const candidates = [...(overseasFull || replaceOverseas ? squad.filter(isOverseas) : squad)].sort((a, b) => a.t20 - b.t20);
  const keeperTotal = squad.filter((p) => p.role === 'Wicketkeeper').length;
  const bowlTotal = squad.filter((p) => p.role === 'Bowler' || p.role === 'All-rounder').length;
  const spare = candidates.find((p) => {
    if (p.role === 'Wicketkeeper' && keeperTotal <= 1) return false;
    if ((p.role === 'Bowler' || p.role === 'All-rounder') && bowlTotal <= MIN_BOWLING_OPTIONS) return false;
    return true;
  });
  if (!spare) return false;
  const index = n.squads[teamId].indexOf(spare.id);
  if (index === -1) return false;
  n.squads[teamId].splice(index, 1);
  for (let i = n.history.length - 1; i >= 0; i -= 1) {
    if (n.history[i].playerId === spare.id && n.history[i].teamId === teamId) {
      n.purses[teamId] = round2(n.purses[teamId] + n.history[i].price);
      n.history.splice(i, 1);
      break;
    }
  }
  unsold.push(spare);
  n.notices.push(`${n.teams[teamId].name} released ${spare.name} to make room for ${target.name}`);
  return true;
}

export const SQUAD_RULES = {
  minBowling: MIN_BOWLING_OPTIONS,
  maxOverseas: MAX_OVERSEAS_SQUAD,
};
