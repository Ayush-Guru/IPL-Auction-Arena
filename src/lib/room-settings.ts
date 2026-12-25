/* Room settings that a host can change inside the lobby.
   Every field is also pushed to the guests through the lobby snapshot, so the
   room sees the same rules. Only the host can write; the sheet stays read-only
   for everyone else. */
import type { AuctionMode, BotLevel, PlayerPool, TournamentFormat } from '../types';
import type { GameOptions } from './auction';

/* Kept local so this module stays free of runtime imports (the tests load it directly). */
const DEFAULT_PURSE = 120;
const DEFAULT_BID_TIMER = 15;
const BOT_CHOICES: { id: BotLevel; name: string }[] = [
  { id: 'easy', name: 'Easy' },
  { id: 'normal', name: 'Normal' },
  { id: 'hard', name: 'Hard' },
];

export interface RoomSettings {
  mode: AuctionMode;
  pool: PlayerPool;
  purse: number;
  maxSquad: number;
  bidTimer: number;
  duelSeconds: 10 | 20 | 30;
  draftPickSeconds: 15 | 20 | 25 | 30;
  tournamentFormat: TournamentFormat;
  botLevel: BotLevel;
  showRatings: boolean;
}

export type RoomSettingKey = Exclude<keyof RoomSettings, 'mode'>;
export type RoomSettingValue = RoomSettings[RoomSettingKey];
export type RoomSettingPatch = Partial<Pick<RoomSettings, RoomSettingKey>>;

export interface RoomSettingChoice {
  value: RoomSettingValue;
  label: string;
}

export interface RoomSettingField {
  key: RoomSettingKey;
  label: string;
  hint: string;
  choices: RoomSettingChoice[];
  /** Modes where the field is meaningful. Missing means every mode. */
  modes?: AuctionMode[];
}

export const MODE_LABEL: Record<AuctionMode, string> = {
  open: 'Open Bid',
  sealed: 'Blind Bid',
  duel: 'Face Off',
  draft: 'Keep or Give',
  roulette: 'Roulette',
};

export const PURSE_CHOICES = [80, 100, 120, 150, 200];
export const SQUAD_CHOICES = [12, 13, 14, 15];
export const BID_TIMER_CHOICES = [5, 10, 15];
export const DUEL_SECONDS_CHOICES = [10, 20, 30];
export const DRAFT_SECONDS_CHOICES = [15, 20, 25, 30];

const POOL_LABEL: Record<PlayerPool, string> = {
  mixed: 'All players',
  current: 'Current players',
  legends: 'Legends',
  goated: 'GOATED 60',
};

const FORMAT_LABEL: Record<TournamentFormat, string> = {
  classic: 'Classic',
  quick: 'Quick',
  playoffs: 'Playoffs',
  'final-only': 'Final only',
};

export const ROOM_SETTING_FIELDS: RoomSettingField[] = [
  {
    key: 'purse',
    label: 'Purse',
    hint: 'Budget per team',
    choices: PURSE_CHOICES.map((value) => ({ value, label: `₹${value} Cr` })),
  },
  {
    key: 'maxSquad',
    label: 'Squad size',
    hint: 'Players per squad',
    choices: SQUAD_CHOICES.map((value) => ({ value, label: String(value) })),
  },
  {
    key: 'bidTimer',
    label: 'Bid timer',
    hint: 'Seconds between bids',
    modes: ['open', 'sealed', 'roulette'],
    choices: BID_TIMER_CHOICES.map((value) => ({ value, label: `${value}s` })),
  },
  {
    key: 'duelSeconds',
    label: 'Duel clock',
    hint: 'Seconds per face off',
    modes: ['duel'],
    choices: DUEL_SECONDS_CHOICES.map((value) => ({ value, label: `${value}s` })),
  },
  {
    key: 'draftPickSeconds',
    label: 'Pick clock',
    hint: 'Seconds to keep or give',
    modes: ['draft'],
    choices: DRAFT_SECONDS_CHOICES.map((value) => ({ value, label: `${value}s` })),
  },
  {
    key: 'pool',
    label: 'Player pool',
    hint: 'Who enters the auction',
    modes: ['open', 'sealed', 'duel', 'roulette'],
    choices: (Object.keys(POOL_LABEL) as PlayerPool[]).map((value) => ({ value, label: POOL_LABEL[value] })),
  },
  {
    key: 'tournamentFormat',
    label: 'Tournament',
    hint: 'After the auction',
    modes: ['open', 'sealed', 'roulette'],
    choices: (['classic', 'quick', 'playoffs', 'final-only'] as TournamentFormat[]).map((value) => ({
      value,
      label: FORMAT_LABEL[value],
    })),
  },
  {
    key: 'botLevel',
    label: 'Bot level',
    hint: 'How hard the bots fight',
    choices: BOT_CHOICES.map((level) => ({ value: level.id, label: level.name })),
  },
  {
    key: 'showRatings',
    label: 'Player ratings',
    hint: 'Show ratings on the cards',
    choices: [
      { value: true, label: 'On' },
      { value: false, label: 'Off' },
    ],
  },
];

/** The fields that make sense for one mode, in sheet order. */
export function settingsForMode(mode: AuctionMode): RoomSettingField[] {
  return ROOM_SETTING_FIELDS.filter((field) => !field.modes || field.modes.includes(mode));
}

/** Read the shared settings out of the host's lobby options. */
export function toRoomSettings(opts: GameOptions): RoomSettings {
  return {
    mode: opts.mode,
    pool: opts.pool,
    purse: opts.purse ?? DEFAULT_PURSE,
    maxSquad: opts.maxSquad ?? 15,
    bidTimer: opts.bidTimer ?? DEFAULT_BID_TIMER,
    duelSeconds: (opts.duelSeconds ?? 20) as RoomSettings['duelSeconds'],
    draftPickSeconds: (opts.draftPickSeconds ?? 20) as RoomSettings['draftPickSeconds'],
    tournamentFormat: opts.tournamentFormat ?? 'classic',
    botLevel: opts.botLevel ?? 'normal',
    showRatings: opts.showRatings !== false,
  };
}

/** A choice that the current room cannot use (kept visible but disabled). */
export function choiceBlocked(
  field: RoomSettingField,
  value: RoomSettingValue,
  mode: AuctionMode,
  teamCount: number,
): boolean {
  if (field.key === 'pool' && value === 'goated' && mode !== 'roulette' && teamCount > 5) return true;
  if (field.key === 'tournamentFormat' && value !== 'final-only' && (mode === 'duel' || mode === 'draft')) return true;
  return false;
}

/** Apply only valid choices; anything unknown is ignored, so a bad payload cannot break the room. */
export function applyRoomSettings(opts: GameOptions, patch: RoomSettingPatch): GameOptions {
  const clean: RoomSettingPatch = {};
  for (const field of ROOM_SETTING_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(patch, field.key)) continue;
    const value = patch[field.key];
    if (!field.choices.some((choice) => choice.value === value)) continue;
    (clean as Record<string, RoomSettingValue>)[field.key] = value as RoomSettingValue;
  }
  return { ...opts, ...clean };
}

/** One-line summary for the read-only guests. */
export function settingsSummary(settings: RoomSettings | null | undefined): string {
  if (!settings) return 'Waiting for the host';
  return `${MODE_LABEL[settings.mode]} · ₹${settings.purse} Cr · ${settings.maxSquad} players`;
}
