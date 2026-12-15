import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let vite, auction, players, ratings, squad, teams, sim;
before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
  [auction, players, ratings, squad, teams, sim] = await Promise.all([
    '/src/lib/auction.ts', '/src/lib/players.ts', '/src/lib/ratings.ts',
    '/src/lib/squad.ts', '/src/data/teams.ts', '/src/lib/sim.ts',
  ].map((path) => vite.ssrLoadModule(path)));
});
after(async () => vite?.close());

test('IPL estimate does not use ODI or Test ratings', () => {
  const player = players.PLAYERS.find((p) => p.name === 'Virat Kohli');
  const changed = { ...player, odi: 1, test: 99 };
  const a = ratings.t20Ratings(player), b = ratings.t20Ratings(changed);
  assert.deepEqual([a.batting, a.bowling, a.t20], [b.batting, b.bowling, b.t20]);
  assert.ok(ratings.iplCareer('Virat Kohli').batBalls > 1000);
});

test('skipped auction fills a valid XI and impact for each team', () => {
  let state = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 5 });
  while (state.phase === 'auction') state = auction.skipSet(state);
  for (const ids of state.squads) {
    const stats = squad.squadStats(ids), lineup = squad.pickLineup(ids);
    assert.ok(stats.indian >= 8);
    assert.equal(lineup.xi.length, 11);
    assert.ok(lineup.impact);
    assert.ok(squad.xiReport(lineup.xi).overseas < 4 || !squad.isOverseas(players.playerById(lineup.impact)));
  }
});

test('a full ten-team auction produces valid playing squads', () => {
  let state = auction.createGame({ teams: Array.from({ length: 10 }, (_, i) => teams.emptyTeam(i)), purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 5 });
  while (state.phase === 'auction') state = auction.skipSet(state);
  for (const ids of state.squads) {
    const stats = squad.squadStats(ids), lineup = squad.pickLineup(ids);
    assert.ok(stats.indian >= 8, `Only ${stats.indian} Indian players`);
    assert.ok(stats.keepers >= 1 && stats.bowling >= 5);
    assert.equal(lineup.xi.length, 11);
    assert.ok(lineup.impact);
    assert.ok(squad.xiReport(lineup.xi).overseas < 4 || !squad.isOverseas(players.playerById(lineup.impact)));
  }
});

test('sealed reveal awards the highest bid or records unsold with no bids', () => {
  const options = { teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'sealed', showRatings: true, pool: 'mixed', bidTimer: 5 };
  let sold = auction.createGame(options);
  sold = auction.submitSealed(sold, 0, 3);
  sold = auction.submitSealed(sold, 1, 4);
  sold = auction.revealSealed(sold);
  assert.equal(sold.bidder, 1);
  sold = auction.sellLot(sold);
  assert.equal(sold.history[0].teamId, 1);
  assert.equal(sold.history[0].price, 4);
  const unsold = auction.revealSealed(auction.createGame(options));
  assert.equal(unsold.history[0].teamId, null);
  assert.equal(unsold.lotIndex, 1);
});

test('simulation respects a custom batting order', () => {
  const first = players.PLAYERS.slice(0, 11).map((p) => p.id).reverse();
  const second = players.PLAYERS.slice(11, 22).map((p) => p.id).reverse();
  const makeTeam = (id, xi) => ({ id, name: `Team ${id}`, xi, impact: null, city: 'City', venue: 'Ground', pitch: 'Balanced' });
  const sides = [makeTeam(0, first), makeTeam(1, second)];
  const match = sim.simulateMatch(sides, { id: 'test', stage: 'league', round: 1, home: 0, away: 1 }, 'order-test');
  for (const innings of match.innings) assert.equal(innings.batting[0].playerId, sides[innings.teamId].xi[0]);
});

test('simulated deliveries, over replay and scorecards stay consistent', async () => {
  const overs = await vite.ssrLoadModule('/src/lib/overs.ts');
  const seasonLib = await vite.ssrLoadModule('/src/lib/season.ts');
  const makeTeam = (id, start) => ({ id, name: `Team ${id}`, xi: players.PLAYERS.slice(start, start + 11).map(p => p.id), impact: null, city: 'City', venue: 'Ground', pitch: 'Balanced' });
  const sides = [makeTeam(0, 0), makeTeam(1, 11)];
  const fixture = { id: 'replay', stage: 'league', round: 1, home: 0, away: 1 };
  let wides = 0;
  for (let seed = 0; seed < 120; seed++) {
    const match = sim.simulateMatch(sides, fixture, String(seed));
    assert.deepEqual(match, sim.simulateMatch(sides, fixture, String(seed)), 'same seed should replay identically');
    for (const [index, inn] of match.innings.entries()) {
      const d = inn.deliveries;
      const legal = d.filter(b => !b.extra);
      wides += inn.extras;
      assert.equal(legal.length, inn.balls);
      assert.equal(d.reduce((n, b) => n + b.runs, 0), inn.runs);
      assert.equal(d.filter(b => b.wicket).length, inn.wickets);
      assert.equal(d.filter(b => b.extra === 'wide').length, inn.extras);
      assert.equal(inn.batting.reduce((n, b) => n + b.runs, 0) + inn.extras, inn.runs);
      assert.equal(inn.batting.reduce((n, b) => n + b.balls, 0), inn.balls);
      assert.equal(inn.bowling.reduce((n, b) => n + b.runs, 0), inn.runs);
      assert.equal(inn.bowling.reduce((n, b) => n + b.balls, 0), inn.balls);
      assert.ok(inn.bowling.every(b => b.balls <= 24));
      const flow = overs.inningsFlow(match.id, index, inn);
      assert.deepEqual(flow.flatMap(s => s.deliveries), d);
      assert.equal(flow.at(-1).runs, inn.runs);
      assert.equal(flow.at(-1).wickets, inn.wickets);
      assert.equal(flow.at(-1).balls, inn.balls);
      for (let i = 1; i < flow.length; i++) assert.notEqual(flow[i - 1].deliveries[0].bowlerId, flow[i].deliveries[0].bowlerId);
      if (index === 1 && inn.runs > match.innings[0].runs + 1) assert.ok([4, 6].includes(d.at(-1).runs), 'only a boundary can exceed the winning target');
    }
  }
  assert.ok(wides > 0, 'simulation should include wides');
  const first = sim.simulateMatch(sides, fixture, 'one');
  const next = sim.simulateMatch(sides, { ...fixture, id: 'next' }, 'two');
  let season = seasonLib.createSeason(sides, 'one');
  season = seasonLib.recordMatch(season, first);
  season = seasonLib.recordMatch(season, next);
  assert.equal(season.matches[0].innings[0].deliveries, undefined);
  assert.ok(season.matches[1].innings[0].deliveries.length);
  assert.equal(season.matches[0].innings[0].runs, first.innings[0].runs);
  const oldFlow = overs.inningsFlow('old', 0, season.matches[0].innings[0]);
  assert.equal(oldFlow.at(-1).runs, first.innings[0].runs);
});
