import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODE_LABEL,
  ROOM_SETTING_FIELDS,
  applyRoomSettings,
  choiceBlocked,
  settingsForMode,
  settingsSummary,
  toRoomSettings,
} from '../src/lib/room-settings.ts';

const baseOpts = {
  teams: [{ id: 'a' }, { id: 'b' }],
  purse: 120,
  maxSquad: 15,
  mode: 'open',
  showRatings: true,
  pool: 'mixed',
  bidTimer: 15,
};

test('room settings read straight out of the host options', () => {
  const settings = toRoomSettings({ ...baseOpts, mode: 'sealed', pool: 'legends', purse: 150, maxSquad: 13, bidTimer: 10 });
  assert.equal(settings.mode, 'sealed');
  assert.equal(settings.pool, 'legends');
  assert.equal(settings.purse, 150);
  assert.equal(settings.maxSquad, 13);
  assert.equal(settings.bidTimer, 10);
  assert.equal(MODE_LABEL[settings.mode], 'Blind Bid');
});

test('missing optional settings fall back to the game defaults', () => {
  const settings = toRoomSettings({ ...baseOpts, purse: undefined, maxSquad: undefined, bidTimer: undefined, pool: 'mixed', showRatings: false });
  assert.equal(settings.purse, 120);
  assert.equal(settings.maxSquad, 15);
  assert.equal(settings.bidTimer, 15);
  assert.equal(settings.botLevel, 'normal');
  assert.equal(settings.showRatings, false);
  assert.equal(settings.tournamentFormat, 'classic');
});

test('each mode only shows settings that matter to it', () => {
  const keys = (mode) => settingsForMode(mode).map((field) => field.key);
  assert.ok(keys('open').includes('bidTimer'));
  assert.ok(!keys('open').includes('duelSeconds'));
  assert.ok(!keys('open').includes('draftPickSeconds'));
  assert.ok(keys('duel').includes('duelSeconds'));
  assert.ok(!keys('duel').includes('bidTimer'));
  assert.equal(keys('duel').includes('pool'), true);
  assert.ok(keys('draft').includes('draftPickSeconds'));
  assert.equal(keys('draft').includes('pool'), false);
  assert.equal(keys('draft').includes('tournamentFormat'), false);
  assert.ok(keys('roulette').includes('bidTimer'));
  for (const mode of ['open', 'sealed', 'duel', 'draft', 'roulette']) {
    const keys = settingsForMode(mode).map((field) => field.key);
    assert.ok(keys.includes('purse') && keys.includes('showRatings'), `${mode} keeps the shared fields`);
    assert.ok(!keys.includes('botLevel'), 'bot level is not offered in the room sheet');
  }
});

test('only valid choices reach the room, and the mode never changes', () => {
  const next = applyRoomSettings({ ...baseOpts, mode: 'open' }, { purse: 200, bidTimer: 7, mode: 'duel', pool: 'legends' });
  assert.equal(next.purse, 200);
  assert.equal(next.bidTimer, 15, 'an off-menu timer is ignored');
  assert.equal(next.mode, 'open', 'the mode is fixed while the room is open');
  assert.equal(next.pool, 'legends');
  assert.deepEqual(next.teams, baseOpts.teams, 'teams are untouched');
});

test('choices that cannot work in the current room are blocked, not hidden', () => {
  const pool = ROOM_SETTING_FIELDS.find((field) => field.key === 'pool');
  const format = ROOM_SETTING_FIELDS.find((field) => field.key === 'tournamentFormat');
  assert.equal(choiceBlocked(pool, 'goated', 'open', 6), true, 'six teams cannot fit GOATED 60');
  assert.equal(choiceBlocked(pool, 'goated', 'open', 5), false);
  assert.equal(choiceBlocked(pool, 'goated', 'roulette', 8), false, 'roulette allows a full house');
  assert.equal(choiceBlocked(format, 'playoffs', 'duel', 2), true, 'duel and draft are final-only modes');
  assert.equal(choiceBlocked(format, 'final-only', 'duel', 2), false);
  assert.equal(choiceBlocked(format, 'playoffs', 'open', 4), false);
  assert.equal(choiceBlocked(format, 'classic', 'open', 4), false);
});

test('the guest summary names the mode and the money', () => {
  assert.equal(settingsSummary(null), 'Waiting for the host');
  const summary = settingsSummary(toRoomSettings({ ...baseOpts, mode: 'draft', purse: 100, maxSquad: 12 }));
  assert.match(summary, /Keep or Give/);
  assert.match(summary, /₹100 Cr/);
  assert.match(summary, /12 players/);
});

test('the host change is the only writer and it broadcasts the lobby', () => {
  const room = readFileSync('src/lib/room.ts', 'utf8');
  assert.match(room, /settings\?: RoomSettings;/, 'Lobby carries the shared settings');
  assert.match(room, /updateSettings: \(patch: Partial<RoomSettings>\) => boolean;/, 'host API exposes updateSettings');
  assert.match(room, /updateSettings: \(patch\) => \{[\s\S]{0,200}pushLobby\(\)/, 'a change republishes the lobby to every guest');
  assert.match(room, /settings: \(\) => \(roomSettings \? \{ \.\.\.roomSettings \} : undefined\)/, 'settings are read back without leaking the reference');
  assert.match(room, /if \(current \|\| teamDraw\) return false;/, 'rules freeze once the auction starts');
  assert.match(room, /roomSettings = \{ \.\.\.\(roomSettings \?\? \(\{\} as RoomSettings\)\), \.\.\.patch \};/, 'a resumed host can still write');
});

test('the sheet is host-editable, guest read-only, and wired to the rail button', () => {
  const app = readFileSync('src/App.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.match(app, /className="lobby-settings-link" onClick=\{\(\) => setRoomSettingsOpen\(true\)\}/, 'View settings opens the sheet');
  assert.match(app, /const changeRoomSetting = \(key: RoomSettingKey, value: RoomSettingValue\) => \{\n    if \(!hostView\) return;/, 'guests cannot write');
  assert.match(app, /hostRef\.current\?\.updateSettings\(patch\)/, 'the host pushes the change to the room');
  assert.match(app, /'Read only\. Only the host can change room settings\.'/, 'guests are told why');
  assert.match(app, /disabled=\{!hostView \|\| blocked\}/, 'guest choices are disabled');
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(v3, /\.room-settings-sheet \{/, 'the sheet has its own surface');
  assert.match(v3, /\.room-settings-choice\.on \{/, 'the active choice is marked');
});
