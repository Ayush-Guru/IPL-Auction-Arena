import type { GameState, Player, Role } from '../types';
import { canOpenBid, canSealedBid, maxBidFor, nextOpenBid } from './auction';
import { hashSeed, mulberry32 } from './rng';
import { isBowlingOption, isOverseas, squadStats } from './squad';
import { MIN_BOWLING_OPTIONS, MIN_INDIAN_SQUAD, MIN_SQUAD, RESERVE, maxOverseasFor } from './constants';
import { playerById } from './players';
import { round2 } from './format';
import { roulettePlayer } from './roulette';

/** A stable random number for this bot, lot and bid level. */
function botRoll(s: GameState, teamId: number): number {
  return mulberry32(hashSeed(`${s.seed}:bot:${teamId}:${s.lotIndex}:${s.bid ?? 0}`))();
}

export type BotStyle = 'aggressive' | 'balanced' | 'saver' | 'tactical';
const BOT_STYLES: BotStyle[] = ['aggressive', 'balanced', 'saver', 'tactical'];
export const BOT_STYLE_LABELS: Record<BotStyle, string> = {
  aggressive: 'Power bidder', balanced: 'Balanced', saver: 'Budget saver', tactical: 'Squad tactician',
};

/** Stable across reloads; neighbouring seats use different styles. */
export function botStyle(s: GameState, teamId: number): BotStyle {
  return BOT_STYLES[(hashSeed(`${s.seed}:styles`) + teamId) % BOT_STYLES.length];
}

/** Two repeatable targets, selected independently of hidden player ratings. */
const targetCache = new WeakMap<string[], Map<string, string[]>>();
export function botTargets(s: GameState, teamId: number): string[] {
  let cached = targetCache.get(s.lots);
  if (!cached) { cached = new Map(); targetCache.set(s.lots, cached); }
  const key = `${s.seed}:${teamId}`;
  const existing = cached.get(key);
  if (existing) return existing;
  const candidates = [...s.lots];
  const rng = mulberry32(hashSeed(`${s.seed}:targets:${teamId}`));
  const targets: string[] = [];
  while (candidates.length && targets.length < 2) targets.push(candidates.splice(Math.floor(rng() * candidates.length), 1)[0]);
  cached.set(key, targets);
  return targets;
}

/** Style changes appetite without bypassing budget or squad limits. */
export function botPersonality(s: GameState, teamId: number): number {
  const rng = mulberry32(hashSeed(`${s.seed}:mood:${teamId}`));
  const style = botStyle(s, teamId);
  return (style === 'aggressive' ? 1.16 : style === 'saver' ? 0.84 : 1) * (0.97 + rng() * 0.06);
}

/** Rank visible draft choices by squad fit, with stable personality variation. */
export function chooseDraftPlayer(s: GameState, teamId: number, ids: string[], opponent?: number): string | undefined {
  const style = botStyle(s, teamId);
  const fit = (id: string, seat: number) => {
    const player = s.mode === 'roulette' ? roulettePlayer(id) : playerById(id);
    const roster = s.squads[seat];
    const members = roster.map(s.mode === 'roulette' ? roulettePlayer : playerById);
    const keepers = members.filter(p => p.role === 'Wicketkeeper').length;
    const bowlers = members.filter(isBowlingOption).length;
    const indian = members.filter(p => !isOverseas(p)).length;
    const roleCount = members.filter(p => p.role === player.role).length;
    const need = (player.role === 'Wicketkeeper' && !keepers ? 12 : 0)
      + (isBowlingOption(player) && bowlers < MIN_BOWLING_OPTIONS ? 8 : 0)
      + (!isOverseas(player) && indian < MIN_INDIAN_SQUAD ? 3 : 0);
    return player.t20 + need * (style === 'tactical' ? 1.5 : 1) - Math.max(0, roleCount - 2) * 2;
  };
  const rng = mulberry32(hashSeed(`${s.seed}:draft-fit:${s.lotIndex}:${teamId}`));
  return ids.map(id => ({ id, score: fit(id, teamId) + (opponent === undefined ? 0 : fit(id, opponent) * .2)
    + rng() * (s.botLevel === 'easy' ? 15 : style === 'aggressive' ? 8 : 3) }))
    .sort((a, b) => b.score - a.score)[0]?.id;
}

/** The role a bot would most like to buy next, so a room of bots is not a copy of itself. */
function botPlan(s: GameState, teamId: number): Role | null {
  const st = squadStats(s.squads[teamId]);
  if (st.keepers === 0) return 'Wicketkeeper';
  if (st.bowling < MIN_BOWLING_OPTIONS) return 'All-rounder';
  const rng = mulberry32(hashSeed(`${s.seed}:plan:${teamId}:${Math.floor(st.size / 4)}`));
  const roles: Role[] = ['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper'];
  return roles[Math.floor(rng() * roles.length)];
}

/** How many lots of this role are still on the block. */
function roleLotsLeft(s: GameState, p: Player): number {
  let n = 0;
  for (let i = s.lotIndex; i < s.lots.length; i += 1) {
    const lot = playerById(s.lots[i]);
    if (p.role === 'Bowler' ? isBowlingOption(lot) : lot.role === p.role) n += 1;
  }
  return n;
}

const LEVEL = {
  easy: { value: 0.82, pass: 0.22, room: 2 },
  normal: { value: 0.98, pass: 0.09, room: 2.5 },
  hard: { value: 1.12, pass: 0.03, room: 3 },
} as const;

/** How much this bot is willing to pay for a player, in crore. */
export function botValue(s: GameState, teamId: number, p: Player): number {
  const st = squadStats(s.squads[teamId]);
  if (isOverseas(p) && st.overseas >= maxOverseasFor(s.maxSquad)) return 0;

  const needKeeper = st.keepers === 0;
  const needBowl = st.bowling < MIN_BOWLING_OPTIONS;
  const lotsLeft = s.lots.length - s.lotIndex;
  const needed = Math.max(0, MIN_SQUAD - st.size);
  const plan = botPlan(s, teamId);

  let value = p.basePrice + Math.max(0, p.t20 - 55) * 0.095;
  if (p.t20 >= 88) value += 1.7;
  else if (p.t20 >= 82) value += 0.6;

  if (needKeeper && p.role === 'Wicketkeeper') value *= 1.3;
  if (needBowl && isBowlingOption(p) && p.bowling >= 70) value *= 1.18;
  if (!isOverseas(p) && st.indian < MIN_INDIAN_SQUAD) value *= 1.1;
  if (plan && (plan === p.role || (plan === 'All-rounder' && isBowlingOption(p)))) value *= 1.12;
  if (botTargets(s, teamId).includes(p.id)) value *= 1.25;
  // Tacticians prioritize gaps, especially when the squad already has enough stars.
  if (botStyle(s, teamId) === 'tactical') {
    const roster = s.squads[teamId].map(playerById);
    const roleCount = roster.filter(player => player.role === p.role).length;
    value *= (needKeeper && p.role === 'Wicketkeeper') || (needBowl && isBowlingOption(p)) ? 1.18 : roleCount >= 4 ? 0.86 : 1.04;
  }

  // A last keeper or a fifth bowler is worth more when the shelf is nearly empty.
  if ((needKeeper || needBowl) && roleLotsLeft(s, p) <= s.teams.length) value *= 1.25;
  // Do not overpay for a batter while plenty of batters are still to come.
  if (!needKeeper && !needBowl && roleLotsLeft(s, p) > s.teams.length * 3) value *= 0.94;

  // A bot with an empty squad must buy, so it pays more as the lots run out.
  if (needed > 0 && lotsLeft <= needed * 3) value *= 1.32;
  else if (needed > 0 && lotsLeft <= needed * 5) value *= 1.12;

  // Early in the auction, keep money back for the rest of the squad.
  if (lotsLeft > 20 && p.t20 < 86) {
    const budget = Math.max(0.5, s.purses[teamId] / Math.max(1, needed + 4));
    value = Math.min(value, budget * 2.2);
  }

  value *= botPersonality(s, teamId) * LEVEL[s.botLevel ?? 'hard'].value;

  // A bot must keep money for the rest of its squad, so one star can never eat
  // the whole purse.
  const perPlayer = Math.max(
    0.5,
    (s.purses[teamId] - RESERVE * Math.max(0, MIN_SQUAD - st.size - 1)) / Math.max(1, MIN_SQUAD - st.size),
  );
  value = Math.min(value, perPlayer * 2);

  // The room moves on: a bot that just won a lot drops back a little, so one
  // team cannot buy half the set while the other teams watch.
  const recent = s.history.slice(-2);
  if (recent.length === 2 && recent.every((h) => h.teamId === teamId)) value *= 0.68;
  else if (recent.length > 0 && recent[recent.length - 1].teamId === teamId) value *= 0.8;

  return Math.min(round2(value), maxBidFor(s, teamId));
}

/** The bid amount a bot will call, or null when it passes. */
export function botBid(s: GameState, teamId: number, increment: number): number | null {
  const playerId = s.lots[s.lotIndex];
  if (!playerId) return null;
  if (!canOpenBid(s, teamId, increment)) return null;

  const player = playerById(playerId);
  const value = botValue(s, teamId, player);
  const next = nextOpenBid(s, increment);
  if (next > value) return null;

  // Bots hold back sometimes, so the room is not a pure price war.
  if (botRoll(s, teamId) < LEVEL[s.botLevel ?? 'hard'].pass && next > player.basePrice) return null;

  const room = value - (s.bid ?? 0);
  // A bold bot jumps the price now and then.
  if (room >= 2.5 && botRoll(s, teamId) > (botStyle(s, teamId) === 'aggressive' ? 0.7 : 0.9) && nextOpenBid(s, 2) <= value) return 2;
  if (room >= LEVEL[s.botLevel ?? 'hard'].room) return 1;
  if (room >= 1) return Math.max(increment, 0.5);
  return increment;
}

/** A sealed bid for the bot, or 0 when it sits out. */
export function botSealedBid(s: GameState, teamId: number): number {
  const playerId = s.lots[s.lotIndex];
  if (!playerId || !canSealedBid(s, teamId)) return 0;
  const player = playerById(playerId);
  const value = botValue(s, teamId, player);
  if (value < player.basePrice) return 0;
  const shade = 0.9 + botRoll(s, teamId) * 0.1;
  const amount = round2(Math.min(value * shade, maxBidFor(s, teamId)));
  return amount >= player.basePrice ? amount : 0;
}

/** How long the bot waits before it answers, in milliseconds. */
export function botDelay(s: GameState, teamId: number): number {
  return 450 + Math.round(botRoll(s, teamId) * 950);
}
