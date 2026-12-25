import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lobbyCounts, seatKind, seatStatusNote } from '../src/lib/lobby-seats.ts';

test('lobby counts track the real room across empty, partial and full rooms', () => {
  const base = { maxSeats: 10, hostSeatId: 0, hostHasPlayer: true, readyIds: [] };

  // Host alone in a two-seat room: the host seat counts as joined, the rest is open.
  assert.deepEqual(
    lobbyCounts({ ...base, capacity: 2, joinedIds: [0], botIds: [1], readyIds: [] }),
    { capacity: 2, maxSeats: 10, joined: 1, bots: 1, open: 1, locked: 8, ready: 0 },
  );

  // Six seats, host plus two guests, four bots reserved, two of those seats still claimable.
  assert.deepEqual(
    lobbyCounts({ ...base, capacity: 6, joinedIds: [0, 1, 2], botIds: [3, 4, 5], readyIds: [1] }),
    { capacity: 6, maxSeats: 10, joined: 3, bots: 3, open: 3, locked: 4, ready: 1 },
  );

  // Full room: no bots, no open seats, nobody locked.
  assert.deepEqual(
    lobbyCounts({ ...base, maxSeats: 2, capacity: 2, joinedIds: [0, 1], botIds: [], readyIds: [1] }),
    { capacity: 2, maxSeats: 2, joined: 2, bots: 0, open: 0, locked: 0, ready: 1 },
  );

  // Host seat has no player name yet, yet the host still counts exactly once.
  const hostPending = lobbyCounts({ ...base, hostHasPlayer: false, capacity: 4, joinedIds: [1], botIds: [], readyIds: [] });
  assert.equal(hostPending.joined, 2);
  assert.equal(hostPending.open, 2);

  // No bots configured.
  assert.equal(lobbyCounts({ ...base, capacity: 4, joinedIds: [0], botIds: [], readyIds: [] }).bots, 0);
});

test('joined seats can never exceed capacity and locked seats follow the seat ceiling', () => {
  const counts = lobbyCounts({ capacity: 2, maxSeats: 10, hostSeatId: 0, hostHasPlayer: true, joinedIds: [0, 1, 2, 3], botIds: [2, 3], readyIds: [] });
  assert.equal(counts.joined, 2, 'stale seats outside the capacity are ignored');
  assert.equal(counts.locked, 8);
  assert.equal(counts.open, 0);

  const shrink = lobbyCounts({ capacity: 10, maxSeats: 10, hostSeatId: 0, hostHasPlayer: true, joinedIds: [0], botIds: [5], readyIds: [] });
  assert.equal(shrink.open, 9);
  assert.equal(shrink.locked, 0);
});

test('seat kinds separate host, joined, waiting, bot-reserved and locked slots', () => {
  assert.equal(seatKind({ active: true, joined: true, isHost: true, botReserved: false }), 'host');
  assert.equal(seatKind({ active: true, joined: true, isHost: false, botReserved: false }), 'joined');
  assert.equal(seatKind({ active: true, joined: false, isHost: false, botReserved: false }), 'waiting');
  assert.equal(seatKind({ active: true, joined: false, isHost: false, botReserved: true }), 'bot');
  assert.equal(seatKind({ active: false, joined: false, isHost: false, botReserved: true }), 'locked');

  assert.equal(seatStatusNote('bot', true), 'Bot reserved · joins at start');
  assert.equal(seatStatusNote('waiting', true), 'Open slot · bot if unclaimed');
  assert.equal(seatStatusNote('waiting', false), 'Open slot · no bots');
  assert.equal(seatStatusNote('waiting'), 'Open slot');
  assert.equal(seatStatusNote('locked', true), '');
});
