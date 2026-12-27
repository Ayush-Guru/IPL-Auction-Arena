import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Roulette rounds share the seeded draw, enforce the pick window and pause cleanly', async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const [{ createGame }, r, room, clock, { TEAM_PRESETS }] = await Promise.all([
      vite.ssrLoadModule('/src/lib/auction.ts'), vite.ssrLoadModule('/src/lib/roulette.ts'),
      vite.ssrLoadModule('/src/lib/room.ts'), vite.ssrLoadModule('/src/lib/room-pause.ts'),
      vite.ssrLoadModule('/src/data/teams.ts'),
    ]);
    const game = createGame({ teams: TEAM_PRESETS.slice(0, 2).map((team, index) => ({ ...team, owner: index ? 'Second' : 'You', bot: false })), purse: 120, maxSquad: 15,
      mode: 'roulette', showRatings: false, pool: 'mixed', bidTimer: 15, rouletteStyle: 'spin-role' });
    const seat = game.rouletteTurn;
    const draw = r.rouletteDraw(game, seat);
    assert.deepEqual(r.rouletteDraw(game, seat), draw);
    const started = r.startRouletteRound(game, seat, 1000);
    assert.deepEqual(started.rouletteRound, { teamId: seat, ...draw, deadlineMs: 11000 });
    const options = r.rouletteCandidates(started, draw.franchise, draw.role, seat);
    assert.ok(options.length > 0);
    assert.equal(r.finishRouletteRound(started, undefined, 10999), started);
    assert.equal(r.finishRouletteRound(started, options[0], 11000), started);
    assert.equal(r.finishRouletteRound(started, 'not-a-player', 2000), started);
    const picked = r.finishRouletteRound(started, options[0], 2000);
    assert.equal(picked.squads[seat].at(-1), options[0]);
    assert.equal(picked.rouletteRound, undefined);
    const auto = r.finishRouletteRound(started, undefined, 11000);
    assert.ok(options.includes(auto.squads[seat].at(-1)));
    assert.deepEqual(r.finishRouletteRound(started, undefined, 11000), auto);
    const paused = clock.pauseRoomForOutage(started, 5000);
    assert.equal(r.finishRouletteRound(paused, options[0], 6000), paused);
    const resumed = clock.resumeRoomAfterOutage(paused, 8000);
    assert.equal(resumed.rouletteRound.deadlineMs, 14000);
    const remote = room.applyRouletteGuestAction(game, seat, { ...game, rouletteStart: { teamId: seat, pickIndex: game.history.length } });
    assert.deepEqual({ franchise: remote.rouletteRound.franchise, role: remote.rouletteRound.role }, draw);
    assert.equal(room.applyRouletteGuestAction(game, seat + 1, { ...game, rouletteStart: { teamId: seat, pickIndex: game.history.length } }), game);
    const intent = { ...started, rouletteChoice: { teamId: seat, playerId: options[0], franchise: draw.franchise, role: draw.role } };
    // Guest submissions use the host's live clock.
    const live = r.startRouletteRound(game, seat);
    assert.equal(room.applyRouletteGuestAction(live, seat, { ...live, rouletteChoice: intent.rouletteChoice }).squads[seat].at(-1), options[0]);
    assert.equal(room.applyRouletteGuestAction(game, seat, intent), game);
  } finally { await vite.close(); }
});
