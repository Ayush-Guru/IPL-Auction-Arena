import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HOST_GRACE_MS,
  TAKEOVER_STEP_MS,
  canTakeOver,
  takeoverDelay,
  takeoverNote,
  takeoverSeat,
} from '../src/lib/host-takeover.ts';

const lobby = {
  teams: [
    { id: 0, name: 'Chennai Super Kings', color: '#f2c230', preset: 1, player: 'Ayush', host: true },
    { id: 1, name: 'Mumbai Indians', color: '#2a6df4', preset: 0, player: 'Rahul' },
    { id: 2, name: '', color: '#718096', player: null },
    { id: 3, name: 'Kolkata Knight Riders', color: '#8b6cc9', preset: 3, player: 'Neha' },
  ],
  me: 1,
  pending: 0,
  settings: { mode: 'sealed', pool: 'mixed', purse: 120, maxSquad: 15, bidTimer: 15, duelSeconds: 20, draftPickSeconds: 20, tournamentFormat: 'classic', botLevel: 'normal', showRatings: true },
};

test('the lowest active seat claims first and the rest wait their turn', () => {
  assert.equal(takeoverDelay(0), HOST_GRACE_MS);
  assert.equal(takeoverDelay(1), HOST_GRACE_MS + TAKEOVER_STEP_MS);
  assert.equal(takeoverDelay(4), HOST_GRACE_MS + 4 * TAKEOVER_STEP_MS);
  assert.ok(takeoverDelay(1) > takeoverDelay(0), 'seat 1 never beats seat 0');
  assert.ok(takeoverDelay(9) > takeoverDelay(3), 'order is stable across the room');
  assert.equal(takeoverDelay(-2), HOST_GRACE_MS, 'a broken seat falls back to the first slot');
  assert.equal(takeoverDelay(Number.NaN), HOST_GRACE_MS);
});

test('only a seated guest still in the lobby may take the room', () => {
  assert.equal(canTakeOver('guest', 1, lobby, false), true);
  assert.equal(canTakeOver('host', 1, lobby, false), false, 'the host cannot take over itself');
  assert.equal(canTakeOver('guest', 1, lobby, true), false, 'mid-auction takeover is refused');
  assert.equal(canTakeOver('guest', null, lobby, false), false, 'no seat, no room');
  assert.equal(canTakeOver('guest', -1, lobby, false), false);
  assert.equal(canTakeOver('guest', 1, null, false), false, 'without a lobby snapshot there is nothing to carry');
});

test('the takeover seat keeps franchises, seats and rules', () => {
  const seed = takeoverSeat(lobby, 'yq9u', 1, 'Rahul');
  assert.equal(seed.code, 'YQ9U', 'the code is normalised and kept');
  assert.equal(seed.hostTeam, 1, 'the new host keeps its own seat');
  assert.equal(seed.hostName, 'Rahul');
  assert.equal(seed.teams.length, 4);
  assert.deepEqual(seed.teams[0], { name: 'Chennai Super Kings', color: '#f2c230', preset: 1 });
  assert.deepEqual(seed.teams[2], { name: '', color: '#718096', preset: undefined }, 'a free seat stays free');
  assert.deepEqual(seed.seats, [
    { team: 0, name: 'Ayush' },
    { team: 3, name: 'Neha' },
  ], 'every other manager is remembered by name, minus the new host');
  assert.equal(seed.settings.mode, 'sealed', 'the rules travel with the room');
});

test('the banner explains each state', () => {
  assert.match(takeoverNote('waiting'), /room stays open/);
  assert.match(takeoverNote('claiming'), /Taking over/);
  assert.match(takeoverNote('failed'), /already took over/);
  assert.equal(takeoverNote('idle'), '');
});

test('the host room keeps its code and refuses to open a second room', () => {
  const room = readFileSync('src/lib/room.ts', 'utf8');
  assert.match(room, /strictCode\?: boolean;/, 'the takeover can ask for a strict code');
  assert.match(room, /const limit = handlers\.strictCode \? 2 : 4;/, 'the strict path retries only twice');
  assert.match(room, /if \(handlers\.strictCode && wanted\) \{[\s\S]{0,260}reject\(new Error\('takeover-lost'\)\);/, 'losing the race ends the attempt');
  assert.match(room, /onHostLost\?: \(\) => void;/, 'guests hear about a missing host');
  assert.match(room, /}, 9000\);/, 'the grace period is nine seconds');
});

test('the app watches for a lost host, then hands the room over', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /onHostLost: \(\) => \{ setHostLost\(true\); setTakeoverState\('waiting'\); \}/, 'the guest marks the host as lost');
  assert.match(app, /takeoverDelay\(lobby\?\.me \?\? 0\)/, 'the claim waits its seat turn');
  assert.match(app, /strictCode: true/, 'the takeover keeps the room code');
  assert.match(app, /seats: seed\.seats/, 'returning managers get their seats back');
  assert.match(app, /requireApproval: false/, 'nobody is left waiting at the door');
  assert.ok(app.includes('host-lost-banner'), 'the banner is shown');
  assert.ok(app.includes('is-paused'), 'the banner has a paused state for a live auction');
  assert.match(app, /Become host/, 'a manager can also claim it by hand');
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.ok(app.includes('host-lost-banner'), 'the banner is shown');
  assert.ok(app.includes('is-paused'), 'the banner has a paused state for a live auction');
});
