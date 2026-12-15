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

test('open bidding supports larger quick raises while respecting the purse', async () => {
  const { INCREMENTS } = await vite.ssrLoadModule('/src/lib/constants.ts');
  assert.deepEqual([...INCREMENTS], [0.25, 0.5, 1, 2, 5]);
  let state = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 15 });
  const base = auction.currentLot(state).basePrice;
  assert.equal(auction.nextOpenBid(state, 5), base, 'opening bid remains the base price');
  state = auction.placeBid(state, 0, 0.5);
  assert.equal(auction.nextOpenBid(state, 2), base + 2);
  assert.equal(auction.nextOpenBid(state, 5), base + 5);
  const raised = auction.placeBid(state, 1, 5);
  assert.equal(raised.bid, base + 5);
  assert.equal(raised.bidder, 1);
  state.purses[1] = base + 5.5; // Keep 5.5 cr reserved for eleven remaining players.
  assert.equal(auction.canOpenBid(state, 1, 2), false);
  assert.equal(auction.placeBid(state, 1, 2), state);
});

test('sealed bids can be edited until everyone submits or passes, then reveal lowest first', async () => {
  const room = await vite.ssrLoadModule('/src/lib/room.ts');
  let s = auction.createGame({ teams: Array.from({ length: 4 }, (_, i) => teams.emptyTeam(i)), purse: 120, maxSquad: 15, mode: 'sealed', showRatings: true, pool: 'mixed', bidTimer: 15 });
  s = auction.submitSealed(s, 0, 3);
  assert.equal(auction.sealedReady(s), false);
  s = auction.submitSealed(s, 0, 9);
  assert.equal(s.sealedBids[0], 9);
  s = auction.submitSealed(s, 1, 5);
  s = auction.submitSealed(s, 2, 7);
  s = auction.passLot(s, 3);
  assert.equal(auction.sealedReady(s), true);
  const hidden = room.forGuests(s, 1);
  assert.equal(hidden.sealedBids[0], -1);
  assert.equal(hidden.sealedBids[1], 5);
  assert.equal(hidden.sealedBids[2], -1);
  const begun = auction.beginSealedReveal(s);
  assert.deepEqual(begun.sealedRevealOrder, [1, 2, 0]);
  assert.equal(auction.submitSealed(begun, 0, 10), begun);
  const first = room.forGuests({ ...begun, sealedRevealCount: 1 }, 3);
  assert.deepEqual(first.sealedRevealOrder, [1]);
  assert.equal(first.sealedBids[1], 5);
  assert.equal(first.sealedBids[0], -1);
  assert.equal(first.sealedBids[2], -1);
  const final = auction.revealSealed({ ...begun, sealedRevealCount: 3 });
  assert.equal(final.bidder, 0);
  assert.equal(final.bid, 9);
  assert.equal(auction.submitSealed(final, 0, 10), final);
  let allPass = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'sealed', showRatings: true, pool: 'mixed', bidTimer: 15 });
  allPass = auction.passLot(auction.passLot(allPass, 0), 1);
  assert.ok(auction.sealedReady(allPass));
  assert.equal(auction.beginSealedReveal(allPass).history[0].teamId, null);
});

test('sealed ties reveal the priority winner last', () => {
  let s = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'sealed', showRatings: true, pool: 'mixed', bidTimer: 15 });
  s = auction.submitSealed(auction.submitSealed(s, 0, 5), 1, 5);
  const expected = auction.priorityOrder(s)[0];
  const start = auction.beginSealedReveal(s);
  assert.equal(start.sealedRevealOrder.at(-1), expected);
  assert.equal(auction.revealSealed(start).bidder, expected);
});

test('host accepts only the guest seat’s valid sealed edits and never hidden rival amounts', async () => {
  const { forGuests, applySealedGuestAction } = await vite.ssrLoadModule('/src/lib/room.ts');
  let s = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1), teams.emptyTeam(2)], purse: 120, maxSquad: 15, mode: 'sealed', showRatings: true, pool: 'mixed', bidTimer: 15 });
  s = auction.submitSealed(s, 0, 7);
  let guest = forGuests(s, 1);
  guest = { ...guest, sealedBids: { ...guest.sealedBids, 0: 100, 1: 4, 2: 99 }, passed: [2] };
  const submitted = applySealedGuestAction(s, 1, guest);
  assert.deepEqual(submitted.sealedBids, { 0: 7, 1: 4 });
  assert.deepEqual(submitted.passed, []);
  const edit = { ...forGuests(submitted, 1), sealedBids: { ...forGuests(submitted, 1).sealedBids, 1: 6 } };
  const edited = applySealedGuestAction(submitted, 1, edit);
  assert.equal(edited.sealedBids[1], 6);
  const invalid = { ...edit, sealedBids: { ...edit.sealedBids, 1: 9999 } };
  assert.equal(applySealedGuestAction(edited, 1, invalid), edited);
  const opening = auction.beginSealedReveal(edited);
  assert.equal(applySealedGuestAction(opening, 1, edit), opening);
});

test('editing suspends the early reveal while retaining the last confirmed bid', async () => {
  const { forGuests, applySealedGuestAction } = await vite.ssrLoadModule('/src/lib/room.ts');
  let s = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'sealed', showRatings: true, pool: 'mixed', bidTimer: 15 });
  s = auction.submitSealed(auction.submitSealed(s, 0, 4), 1, 5);
  assert.equal(auction.sealedReady(s), true);
  const guest = { ...forGuests(s, 1), sealedEditing: [1] };
  s = applySealedGuestAction(s, 1, guest);
  assert.equal(auction.sealedReady(s), false);
  assert.equal(s.sealedBids[1], 5, 'deadline uses the last confirmed amount');
  s = auction.submitSealed(s, 1, 6);
  assert.equal(auction.sealedReady(s), true);
  assert.equal(s.sealedBids[1], 6);
  assert.equal(auction.revealSealed(auction.beginSealedReveal(s)).bid, 6);
});

test('recorded auctioneer player names map to existing player assets', async () => {
  const fs = await import('node:fs');
  const voiceIds = JSON.parse(fs.readFileSync('src/data/voiced-players.json', 'utf8'));
  const speech = await vite.ssrLoadModule('/src/lib/speech.ts');
  assert.equal(new Set(voiceIds).size, voiceIds.length);
  assert.equal(voiceIds.length, 244);
  for (const id of voiceIds) {
    assert.ok(players.PLAYERS.some(p => p.id === id), `${id} is not a known player`);
    assert.ok(fs.statSync(`public/audio/players/${id}.mp3`).size > 2000);
    assert.equal(speech.hasRecordedName(id), true);
  }
  assert.equal(speech.hasRecordedName('unknown-player'), false);
});

test('maximum open bid is exact on opening or raise and respects eligibility', async () => {
  let s = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 20, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 15 });
  const max = auction.maxBidFor(s, 0);
  const opening = auction.placeMaxBid(s, 0);
  assert.equal(opening.bid, max);
  assert.equal(opening.bidder, 0);
  assert.equal(auction.placeMaxBid(opening, 0), opening);
  const passed = auction.passLot(s, 0);
  assert.match(auction.openBidBlockReason(passed, 0, 0.5), /Passed/);
  assert.equal(auction.placeMaxBid(passed, 0), passed);
  s = auction.placeBid(s, 1, 0.5);
  assert.equal(auction.placeMaxBid(s, 0).bid, max);
  const room = await vite.ssrLoadModule('/src/lib/room.ts');
  const incoming = { ...s, bid: max, bidder: 0, passed: [1] };
  const applied = room.applyOpenGuestAction(s, 0, incoming);
  assert.equal(applied.bid, max);
  assert.deepEqual(applied.passed, []);
  assert.equal(room.applyOpenGuestAction(s, 0, { ...incoming, bid: max + 1 }), s);
});

test('live match centre reconstructs only revealed balls and strike', async () => {
  const { currentPlayers } = await vite.ssrLoadModule('/src/lib/matchcentre.ts');
  const inn = { teamId: 0, runs: 0, wickets: 0, balls: 0, batting: ['A', 'B', 'C'].map(playerId => ({ playerId, runs: 100, balls: 50, fours: 0, sixes: 0, out: false })), bowling: [] };
  const ball = (batterId, runs, wicket = false, extra = null) => ({ batterId, bowlerId: 'bowler', runs, wicket, extra });
  const deliveries = [ball('A', 1), ball('B', 4), ball('B', 0, true), ball('C', 0), ball('C', 1), ball('A', 0), ball('C', 1, false, 'wide')];
  const snap = currentPlayers(inn, deliveries);
  assert.deepEqual(snap.batters, [{ playerId: 'C', runs: 1, balls: 2, onStrike: true }, { playerId: 'A', runs: 1, balls: 2, onStrike: false }]);
  assert.deepEqual(snap.bowler, { playerId: 'bowler', balls: 6, runs: 7, wickets: 1 });
});

test('live on-field figures match the actual delivered innings across seeded matches', async () => {
  const { currentPlayers } = await vite.ssrLoadModule('/src/lib/matchcentre.ts');
  const makeTeam = (id, start) => ({ id, name: `Team ${id}`, xi: players.PLAYERS.slice(start, start + 11).map(p => p.id), impact: null, city: 'City', venue: 'Ground', pitch: 'Balanced' });
  const sides = [makeTeam(0, 0), makeTeam(1, 11)];
  for (let i = 0; i < 60; i++) {
    const match = sim.simulateMatch(sides, { id: 'live-test', stage: 'league', round: 1, home: 0, away: 1 }, String(i));
    for (const inn of match.innings) {
      const { batters, bowler } = currentPlayers(inn, inn.deliveries);
      for (const batter of batters) {
        const final = inn.batting.find(row => row.playerId === batter.playerId);
        assert.equal(batter.runs, final.runs);
        assert.equal(batter.balls, final.balls);
        assert.equal(final.out, false);
      }
      const finalBowler = inn.bowling.find(row => row.playerId === bowler.playerId);
      assert.equal(bowler.runs, finalBowler.runs);
      assert.equal(bowler.balls, finalBowler.balls);
      assert.equal(bowler.wickets, finalBowler.wickets);
    }
  }
});

test('live innings insights count only revealed deliveries and reset the partnership at a wicket', async () => {
  const { liveInsights } = await vite.ssrLoadModule('/src/lib/matchcentre.ts');
  const ball = (runs, extra = null, wicket = false) => ({ batterId: 'a', bowlerId: 'b', runs, extra, wicket });
  const events = [ball(4), ball(1, 'wide'), ball(0), ball(0, null, true), ball(6), ball(1, 'wide'), ball(1)];
  assert.deepEqual(liveInsights(events.slice(0, 3)), { partnershipRuns: 5, partnershipBalls: 2, fours: 1, sixes: 0, dots: 1 });
  assert.deepEqual(liveInsights(events), { partnershipRuns: 8, partnershipBalls: 2, fours: 1, sixes: 1, dots: 1 });
  assert.deepEqual(liveInsights([]), { partnershipRuns: 0, partnershipBalls: 0, fours: 0, sixes: 0, dots: 0 });
});

test('private scouting shortlist handles invalid storage and keeps distinct player ids', async () => {
  const { loadShortlist, saveShortlist } = await vite.ssrLoadModule('/src/lib/scouting.ts');
  const old = globalThis.localStorage;
  let stored = 'broken json';
  globalThis.localStorage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  try {
    assert.deepEqual(loadShortlist(), []);
    stored = JSON.stringify(['one', 'one', 4, null, 'two']);
    assert.deepEqual(loadShortlist(), ['one', 'two']);
    saveShortlist(['three']);
    assert.deepEqual(loadShortlist(), ['three']);
    globalThis.localStorage = { getItem: () => { throw Error('disabled'); }, setItem: () => { throw Error('disabled'); } };
    assert.deepEqual(loadShortlist(), []);
    assert.doesNotThrow(() => saveShortlist(['one']));
  } finally {
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  }
});
