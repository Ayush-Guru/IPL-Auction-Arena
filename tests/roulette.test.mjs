import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Roulette draft spins franchise and role candidates, removes picks, rotates teams and finishes 15-player squads', async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const [{ createGame }, roulette, { TEAM_PRESETS }, room] = await Promise.all([
      vite.ssrLoadModule('/src/lib/auction.ts'),
      vite.ssrLoadModule('/src/lib/roulette.ts'),
      vite.ssrLoadModule('/src/data/teams.ts'),
      vite.ssrLoadModule('/src/lib/room.ts'),
    ]);
    let state = createGame({
      teams: TEAM_PRESETS.slice(0, 6).map((team, index) => ({ ...team, owner: index ? '' : 'You', bot: index > 0 })),
      purse: 120, maxSquad: 15, mode: 'roulette', showRatings: true, pool: 'mixed', bidTimer: 15, botLevel: 'hard',
    });
    assert.equal(state.lots.length, 150);
    assert.equal(state.rouletteAvailableIds.length, 150);
    const tenTeamGame = createGame({
      teams: TEAM_PRESETS.map((team, index) => ({ ...team, owner: index ? '' : 'You', bot: index > 0 })),
      purse: 120, maxSquad: 15, mode: 'roulette', showRatings: true, pool: 'mixed', bidTimer: 15, botLevel: 'hard',
    });
    assert.equal(tenTeamGame.teams.length, 10, 'Roulette supports a full ten-team field');
    state.rouletteStyle = 'fixed-order';
    assert.deepEqual(Array.from({ length: 15 }, (_, index) => {
      state.squads[0] = state.lots.slice(0, index);
      return roulette.rouletteFixedRole(state, 0);
    }), ['Batter', 'Batter', 'Batter', 'Batter', 'Batter', 'Bowler', 'Bowler', 'Bowler', 'Bowler', 'Bowler', 'All-rounder', 'All-rounder', 'All-rounder', 'Wicketkeeper', 'Wicketkeeper']);
    state.squads[0] = [];
    state.rouletteStyle = 'spin-role';
    for (const id of state.lots) assert.ok(roulette.roulettePlayer(id).name, `roulette player ${id} resolves`);
    for (let pick = 0; pick < 90; pick++) {
      const team = state.rouletteTurn;
      const franchise = roulette.rouletteFranchises(state).find((candidate) => roulette.rouletteOpenRoles(state, team, candidate).length > 0);
      const role = roulette.rouletteOpenRoles(state, team, franchise)[0];
      const player = roulette.rouletteCandidates(state, franchise, role, team)[0];
      assert.ok(player, 'there is a player behind each live role-wheel slot');
      const after = roulette.rouletteAddPick(state, team, player);
      assert.equal(after.squads[team].length, state.squads[team].length + 1);
      assert.equal(roulette.rouletteRemaining(after).includes(player), false, 'picked player is removed from the wheel');
      assert.equal(roulette.rouletteAddPick(after, team, player), after, 'same team cannot pick out of turn');
      state = after;
    }
    assert.equal(state.phase, 'squads');
    assert.deepEqual(state.squads.map((squad) => squad.length), [15, 15, 15, 15, 15, 15]);
    assert.equal(new Set(state.squads.flat()).size, 90);
    for (const squad of state.squads) {
      assert.deepEqual(Object.fromEntries(['Wicketkeeper', 'Batter', 'All-rounder', 'Bowler'].map((role) => [role, squad.map(roulette.roulettePlayer).filter((player) => player.role === role).length])), { Wicketkeeper: 2, Batter: 5, 'All-rounder': 3, Bowler: 5 });
      const lineup = roulette.pickRouletteLineup(squad);
      assert.equal(lineup.xi.length, 11);
      assert.equal(lineup.impact, null);
      assert.deepEqual(Object.fromEntries(['Wicketkeeper', 'Batter', 'All-rounder', 'Bowler'].map((role) => [role, lineup.xi.map(roulette.roulettePlayer).filter((player) => player.role === role).length])), { Wicketkeeper: 1, Batter: 4, 'All-rounder': 2, Bowler: 4 });
      assert.ok(lineup.xi.map(roulette.roulettePlayer).filter((player) => player.country !== 'India').length <= 4);
    }
    const validXI = roulette.pickRouletteLineup(state.squads[0]);
    const withLineup = { ...state, lineups: state.lineups.map((entry, index) => index === 0 ? validXI : entry) };
    const accepted = room.applyLineupGuestAction(state, 0, withLineup);
    assert.deepEqual(accepted.lineups[0], validXI, 'online Roulette accepts a legal XI with no impact player');
    const forgedImpact = { ...withLineup, lineups: withLineup.lineups.map((entry, index) => index === 0 ? { ...validXI, impact: state.squads[0][0] } : entry) };
    assert.equal(room.applyLineupGuestAction(state, 0, forgedImpact), state, 'online Roulette rejects impact-player selections');
  } finally {
    await vite.close();
  }
});
