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

test('all-format fantasy ratings include ODI and Test baselines and curate Virat at 100', () => {
  const player = players.PLAYERS.find((p) => p.name === 'Virat Kohli');
  assert.equal(player.t20, 100);
  const baseline = { ...player, name: 'Uncurated', t20: 75, odi: 70, test: 70 };
  const changed = { ...baseline, odi: 95, test: 95 };
  assert.ok(ratings.overallRatings(changed).t20 > ratings.overallRatings(baseline).t20);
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

test('squad role filters are exclusive and never alter the roster', async () => {
  const { filterSquad, SQUAD_FILTERS } = await vite.ssrLoadModule('/src/lib/squad-filter.ts');
  const roles = ['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper'];
  const roster = roles.map((role, id) => ({ id: String(id), role }));
  assert.deepEqual(filterSquad(roster, 'all'), roster);
  assert.deepEqual(SQUAD_FILTERS.map(item => filterSquad(roster, item.id).length), [4, 1, 1, 1, 1]);
  assert.equal(filterSquad(roster, 'ar')[0].role, 'All-rounder');
  assert.equal(roster.length, 4);
  assert.deepEqual(filterSquad([], 'wk'), []);
});

test('batting order moves preserve players and reject invalid positions', async () => {
  const { moveOrderItem } = await vite.ssrLoadModule('/src/lib/batting-order.ts');
  const order = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveOrderItem(order, 0, 3), ['b', 'c', 'd', 'a']);
  assert.deepEqual(moveOrderItem(order, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveOrderItem(order, 1, 2), ['a', 'c', 'b', 'd']);
  assert.deepEqual(order, ['a', 'b', 'c', 'd']);
  assert.equal(moveOrderItem(order, -1, 1), order);
  assert.equal(moveOrderItem(order, 1, 4), order);
  assert.equal(moveOrderItem(order, 1, 1), order);
});

test('custom open totals and guest actions enforce the authoritative price and reserve', async () => {
  const room = await vite.ssrLoadModule('/src/lib/room.ts');
  const options = { teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 30 };
  const initial = auction.createGame(options), base = auction.currentLot(initial).basePrice;
  const total = base + 1.23;
  for (const bad of [NaN, Infinity, base - .01, base + .001, auction.maxBidFor(initial, 0) + .01]) {
    assert.equal(auction.placeOpenTotal(initial, 0, bad), initial);
    assert.equal(room.applyOpenGuestAction(initial, 0, { ...initial, bidder: 0, bid: bad }), initial);
  }
  const bid = room.applyOpenGuestAction(initial, 0, { ...initial, bidder: 0, bid: total });
  assert.equal(bid.bid, total);
  assert.deepEqual(bid.bidParticipants, [0]);
  assert.equal(room.applyOpenGuestAction(bid, 0, { ...bid, bidder: 0, bid: total + 1 }), bid);
  const raised = room.applyOpenGuestAction(bid, 1, { ...bid, bidder: 1, bid: total + .01 });
  assert.equal(raised.bid, Math.round((total + .01) * 100) / 100);
  assert.deepEqual(raised.bidParticipants, [0, 1]);
  const expired = { ...raised, openClock: { deadlineMs: Date.now() - 1, remainingMs: 0 } };
  assert.equal(auction.placeOpenTotal(expired, 0, total + 2), expired);
  assert.equal(room.applyOpenGuestAction(expired, 0, { ...expired, bidder: 0, bid: total + 2 }), expired);
  assert.equal(room.applyOpenGuestAction(expired, 0, { ...expired, passed: [0] }), expired);
  assert.deepEqual(auction.sellLot(raised).bidParticipants, []);
});

test('open clock pauses, resets on action and translates the host deadline for guests', async () => {
  const clock = await vite.ssrLoadModule('/src/lib/auction-clock.ts');
  let state = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 30 });
  state.openClock = clock.newOpenClock(30, 1000);
  const paused = clock.setOpenClockPaused(state, true, 6000);
  assert.equal(clock.openClockRemaining(paused, 100000), 25000);
  const resumed = clock.setOpenClockPaused(paused, false, 100000);
  assert.equal(resumed.openClock.deadlineMs, 125000);
  const guest = clock.guestClockSnapshot(resumed, 100000, 500000);
  assert.equal(clock.openClockRemaining(guest, 500000), 25000);
  const fresh = { ...state, openClock: clock.newOpenClock(30) };
  const passed = auction.passLot(fresh, 0);
  assert.ok(passed.openClock.deadlineMs >= fresh.openClock.deadlineMs);
  const pausedFresh = clock.setOpenClockPaused(fresh, true);
  const bid = auction.placeOpenTotal(pausedFresh, 0, auction.currentLot(pausedFresh).basePrice);
  assert.equal(bid.openClock.deadlineMs, null);
  assert.equal(bid.openClock.remainingMs, 30000);
});

test('tournament formats schedule finals and the IPL playoff bracket correctly', async () => {
  const seasonLib = await vite.ssrLoadModule('/src/lib/season.ts');
  const all = Array.from({ length: 4 }, (_, id) => ({ id, name: `Team ${id}`, xi: players.PLAYERS.slice(id * 11, id * 11 + 11).map(p => p.id), city: 'City', venue: 'Ground', pitch: 'Balanced' }));
  for (const [format, leagueCount, count] of [['classic', 12, 13], ['quick', 6, 7], ['playoffs', 12, 16]]) {
    let season = seasonLib.createSeason(all, 'format-test', format);
    assert.equal(season.fixtures.length, leagueCount);
    while (seasonLib.nextFixture(season)) {
      const fixture = seasonLib.nextFixture(season);
      season = seasonLib.recordMatch(season, sim.simulateMatch(all, fixture, season.seed));
      assert.ok(season.matches.length <= count);
    }
    assert.equal(season.matches.length, count);
    assert.ok(season.champion >= 0);
    assert.notEqual(season.champion, season.runnerUp);
    assert.equal(season.table.reduce((sum, row) => sum + row.played, 0), leagueCount * 2);
    if (format === 'playoffs') {
      const find = id => season.matches.find(m => m.id === id);
      const q1 = find('Q1'), elim = find('ELIM'), q2 = find('Q2'), final = find('FINAL');
      assert.equal(q1.home, season.table[0].teamId);
      assert.equal(q1.away, season.table[1].teamId);
      assert.equal(elim.home, season.table[2].teamId);
      assert.equal(elim.away, season.table[3].teamId);
      assert.equal(q2.home, q1.winner === q1.home ? q1.away : q1.home);
      assert.equal(q2.away, elim.winner);
      assert.equal(final.home, q1.winner);
      assert.equal(final.away, q2.winner);
    }
  }
  assert.equal(seasonLib.createSeason(all.slice(0, 2), 'test', 'playoffs').format, 'classic');
});

test('tied playoff advances the higher league seed', async () => {
  const { createSeason, nextFixture, recordMatch } = await vite.ssrLoadModule('/src/lib/season.ts');
  const sides = Array.from({ length: 4 }, (_, id) => ({ id, name: `Team ${id}`, xi: players.PLAYERS.slice(id * 11, id * 11 + 11).map(p => p.id), city: 'City', venue: 'Ground', pitch: 'Balanced' }));
  let season = createSeason(sides, 'tied-playoff', 'playoffs');
  while (nextFixture(season).stage === 'league') season = recordMatch(season, sim.simulateMatch(sides, nextFixture(season), season.seed));
  const fixture = nextFixture(season);
  const match = sim.simulateMatch(sides, fixture, season.seed);
  season = recordMatch(season, { ...match, tie: true, winner: null });
  assert.equal(season.matches.at(-1).winner, season.table[0].teamId);
  assert.match(season.matches.at(-1).result, /league position/);
});

test('stadium events contain only revealed overs and distinguish innings and wides', async () => {
  const { recentMatchEvents } = await vite.ssrLoadModule('/src/lib/match-events.ts');
  const delivery = (runs, extra = null, wicket = false) => ({ batterId: 'a', bowlerId: 'b', runs, extra, wicket });
  const over = (innings, deliveries) => ({ innings, teamId: innings, over: 1, runs: 5, wickets: 0, balls: 2, inOver: 5, wktsInOver: 0, last: false, deliveries });
  const first = over(0, [delivery(0), delivery(1, 'wide'), delivery(4)]);
  const second = over(1, [delivery(6)]);
  const revealed = recentMatchEvents([first]);
  assert.deepEqual(revealed.map(e => e.label), ['1st · 0.2', '1st · 0.1 wd', '1st · 0.1']);
  assert.deepEqual(revealed.map(e => e.outcome), ['FOUR!', 'Wide ball', 'Dot ball']);
  assert.equal(recentMatchEvents([first, second])[0].label, '2nd · 0.1');
  const legacy = recentMatchEvents([{ ...first, deliveries: undefined }]);
  assert.equal(legacy[0].detail, null);
  assert.equal(legacy[0].label, '1st · 1 ov');
});


test('GOATED 60 contains exactly 60 unique players and builds five playable squads', () => {
  const pool = players.playersForPool('goated');
  assert.equal(pool.length, 60);
  assert.equal(new Set(pool.map(p => p.id)).size, 60);
  assert.equal(pool.filter(p => p.country === 'India').length, 40);
  assert.equal(pool.find(p => p.name === 'Virat Kohli').t20, 100);
  const opts = { teams: Array.from({length: 5}, (_, i) => teams.emptyTeam(i)), purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'goated', bidTimer: 10 };
  assert.throws(() => auction.createGame({ ...opts, teams: [...opts.teams, teams.emptyTeam(5)] }), /2–5 teams/);
  let state = auction.createGame(opts);
  assert.equal(state.maxSquad, 12);
  assert.equal(state.lots.length, 60);
  while (state.phase === 'auction') state = auction.skipSet(state);
  assert.equal(new Set(state.squads.flat()).size, 60);
  for (const ids of state.squads) {
    const stats = squad.squadStats(ids), lineup = squad.pickLineup(ids);
    assert.equal(stats.size, 12);
    assert.equal(stats.indian, 8);
    assert.ok(stats.keepers >= 1 && stats.bowling >= 5);
    assert.equal(lineup.xi.length, 11);
    assert.ok(lineup.impact);
    assert.equal(squad.xiReport(lineup.xi).warnings.length, 0);
  }
});

test('auction roster groups every player once by role and bowling style', async () => {
  const { squadGroup, SQUAD_GROUPS } = await vite.ssrLoadModule('/src/lib/squad-groups.ts');
  const find = (name) => players.PLAYERS.find(p => p.name === name);
  assert.equal(squadGroup(find('Virat Kohli')), 'bat');
  assert.equal(squadGroup(find('MS Dhoni')), 'wk');
  assert.equal(squadGroup(find('Ravindra Jadeja')), 'all');
  assert.equal(squadGroup(find('Jasprit Bumrah')), 'pace');
  assert.equal(squadGroup(find('Ravichandran Ashwin')), 'spin');
  assert.equal(SQUAD_GROUPS.length, 5);
});

test('GOATED auction allocations and auto-fill keep five XIs legal across mixed sales', () => {
  let random = 1;
  const next = () => { random = (random * 1664525 + 1013904223) >>> 0; return random / 4294967296; };
  for (let run = 0; run < 50; run++) {
    let state = auction.createGame({ teams: Array.from({length: 5}, (_, i) => teams.emptyTeam(i)), purse: 120, maxSquad: 12, mode: 'open', showRatings: true, pool: 'goated', bidTimer: 120 });
    while (state.phase === 'auction') {
      const lot = auction.currentLot(state);
      const options = state.teams.map((_, i) => i).filter(i => auction.canOpenBid(state, i, .5));
      if (options.length && next() > .15) {
        state = auction.placeOpenTotal(state, options[Math.floor(next() * options.length)], lot.basePrice);
        state = auction.sellLot(state);
      } else state = auction.unsoldLot(state);
    }
    assert.equal(new Set(state.squads.flat()).size, 60, `duplicate or incomplete squad in run ${run}`);
    for (const ids of state.squads) {
      const stats = squad.squadStats(ids), lineup = squad.pickLineup(ids);
      assert.equal(stats.size, 12, `squad size in run ${run}`);
      assert.ok(stats.indian >= 8 && stats.keepers >= 1 && stats.bowling >= 5, `roles in run ${run}`);
      assert.equal(lineup.xi.length, 11);
      assert.ok(lineup.impact);
      assert.deepEqual(squad.xiReport(lineup.xi).warnings, []);
    }
  }
});

test('automatic batting order puts batters and keepers above all-rounders and bowlers', () => {
  const names = ['Jasprit Bumrah', 'Ravindra Jadeja', 'Sachin Tendulkar', 'MS Dhoni', 'Yuvraj Singh', 'Anil Kumble', 'Virat Kohli'];
  const ids = names.map(name => players.PLAYERS.find(p => p.name === name).id);
  const copy = [...ids], arranged = squad.autoBattingOrder(ids);
  assert.deepEqual(ids, copy);
  assert.equal(new Set(arranged).size, ids.length);
  const ranks = arranged.map(id => { const r = players.playerById(id).role; return r === 'Bowler' ? 2 : r === 'All-rounder' ? 1 : 0; });
  assert.deepEqual(ranks, [...ranks].sort());
  assert.equal(arranged[0], players.PLAYERS.find(p => p.name === 'Virat Kohli').id);
  assert.ok(arranged.slice(-2).every(id => players.playerById(id).role === 'Bowler'));
});

test('final preparation starts once, locks the final for 60 seconds and validates order changes', async () => {
  const prep = await vite.ssrLoadModule('/src/lib/final-prep.ts');
  const seasonLib = await vite.ssrLoadModule('/src/lib/season.ts');
  const clocks = await vite.ssrLoadModule('/src/lib/auction-clock.ts');
  let state = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1), teams.emptyTeam(2)], purse: 120, maxSquad: 15, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 10 });
  while (state.phase === 'auction') state = auction.skipSet(state);
  state.lineups = state.squads.map(squad.pickLineup);
  const sides = state.teams.map((t, id) => ({ id, name: t.name, ...state.lineups[id], city: t.city, venue: t.venue, pitch: t.pitch }));
  let season = seasonLib.createSeason(sides, 'final-prep-check', 'quick');
  assert.equal(prep.startFinalPrep(season, 1000), season);
  while (seasonLib.nextFixture(season)?.stage === 'league') {
    const fixture = seasonLib.nextFixture(season);
    season = seasonLib.recordMatch(season, sim.simulateMatch(sides, fixture, season.seed));
  }
  const final = seasonLib.nextFixture(season);
  assert.equal(final.stage, 'final');
  assert.equal(prep.finalCanStart(season, 1000), false);
  season = prep.startFinalPrep(season, 1000);
  assert.equal(season.finalPrep.deadlineMs, 61000);
  assert.equal(prep.startFinalPrep(season, 2000), season);
  assert.equal(prep.finalCanStart(season, 60999), false);
  assert.equal(prep.finalCanStart(season, 61000), true);
  state = { ...state, phase: 'season', season };
  const team = final.home, original = season.teams[team].xi, order = [...original].reverse();
  const changed = prep.applyFinalOrder(state, team, order, 3000);
  assert.deepEqual(changed.season.teams[team].xi, order);
  assert.deepEqual(changed.lineups[team].xi, order);
  assert.deepEqual(state.season.teams[team].xi, original);
  assert.equal(prep.applyFinalOrder(state, team, [...order.slice(0, 10), order[0]], 3000), state);
  assert.equal(prep.applyFinalOrder(state, team, order, 61000), state);
  const eliminated = [0, 1, 2].find(i => i !== final.home && i !== final.away);
  assert.equal(prep.applyFinalOrder(state, eliminated, state.season.teams[eliminated].xi.slice().reverse(), 3000), state);
  const translated = clocks.guestClockSnapshot(state, 1000, 9000);
  assert.equal(translated.season.finalPrep.deadlineMs, 69000);
});

test('cinema shows every recorded wicket and boundary with varied deterministic paths', async () => {
  const cinema = await vite.ssrLoadModule('/src/lib/cinematic.ts');
  const ball = (runs, wicket = false, extra = null) => ({ batterId: 'virat', bowlerId: 'bumrah', runs, wicket, extra });
  const snap = { innings: 0, teamId: 0, over: 5, runs: 20, wickets: 1, balls: 30, inOver: 11, wktsInOver: 1, last: false, deliveries: [ball(0), ball(4), ball(1, false, 'wide'), ball(6), ball(0, true), ball(1)] };
  const highlights = cinema.overHighlights(snap);
  assert.deepEqual(highlights.map(h => h.index), [1, 3, 4]);
  assert.deepEqual(highlights.map(h => h.ball.wicket ? 'wicket' : h.ball.runs), [4, 6, 'wicket']);
  assert.ok(cinema.cinemaOverDuration(snap) >= 3 * cinema.HIGHLIGHT_DURATION_MS);
  assert.equal(cinema.overHighlights({ ...snap, deliveries: undefined }).length, 0);
  assert.equal(cinema.overHighlights({ ...snap, deliveries: [ball(0), ball(2)] }).length, 0);
  const paths = Array.from({ length: 30 }, (_, i) => JSON.stringify(cinema.shotDirection({ ...snap, over: i + 1 }, ball(4), 1)));
  assert.ok(new Set(paths).size >= 4);
  assert.deepEqual(cinema.shotDirection(snap, snap.deliveries[1], 1), cinema.shotDirection(snap, snap.deliveries[1], 1));
});

test('proper bowlers are selected ahead of keepers and impact does not break team rules', () => {
  const find = name => players.PLAYERS.find(p => p.name === name);
  const named = ['Virat Kohli','Sachin Tendulkar','Rohit Sharma','MS Dhoni','Ravindra Jadeja','Hardik Pandya','Jasprit Bumrah','Mohammed Shami','Anil Kumble','Rishabh Pant','Yuvraj Singh'];
  const fielders = named.map(find);
  const attack = squad.selectBowlingAttack(fielders);
  assert.ok(attack.length >= 5 && attack.length <= 6);
  assert.ok(attack.every(squad.isBowlingOption));
  assert.ok(!attack.some(p => p.role === 'Wicketkeeper'));
  const xi = fielders.map(p => p.id);
  const team = { id: 0, name: 'Test', xi, impact: find('KL Rahul').id, city: 'City', venue: 'Ground', pitch: 'Balanced' };
  const updated = sim.effectiveXI(team).map(players.playerById);
  assert.equal(updated.length, 11);
  assert.ok(updated.some(p => p.role === 'Wicketkeeper'));
  assert.ok(updated.filter(squad.isBowlingOption).length >= 5);
  assert.equal(new Set(updated.map(p => p.id)).size, 11);
});

test('legal five-bowler XIs complete innings without keepers bowling or consecutive overs', () => {
  const getIds = (names) => names.map(name => players.PLAYERS.find(p => p.name === name).id);
  const xiA = getIds(['Virat Kohli','Sachin Tendulkar','Rohit Sharma','MS Dhoni','Shubman Gill','Ravindra Jadeja','Hardik Pandya','Jasprit Bumrah','Mohammed Shami','Anil Kumble','Yuvraj Singh']);
  const xiB = getIds(['KL Rahul','Rishabh Pant','Yashasvi Jaiswal','Suryakumar Yadav','Shreyas Iyer','Axar Patel','Irfan Pathan','Ravichandran Ashwin','Zaheer Khan','Kuldeep Yadav','Sanju Samson']);
  const sides = [xiA,xiB].map((xi,id) => ({ id, name: `Team ${id}`, xi, impact: null, city: 'City', venue: 'Ground', pitch: 'Balanced' }));
  for (let seed=0;seed<250;seed++) {
    const match = sim.simulateMatch(sides, { id: 'bowling-test', stage: 'league', round: 1, home: 0, away: 1 }, String(seed));
    for (const [idx, inn] of match.innings.entries()) {
      assert.ok(inn.bowling.every(row => squad.isBowlingOption(players.playerById(row.playerId)) && row.balls <= 24));
      if (inn.wickets < 10 && !(idx === 1 && inn.runs > match.innings[0].runs)) assert.equal(inn.balls, 120, `short innings for seed ${seed}`);
      const overs = [];
      let legal=0;
      for(const d of inn.deliveries) { if(!d.extra && legal % 6 === 0) overs.push(d.bowlerId); if(!d.extra) legal++; }
      for(let i=1;i<overs.length;i++) assert.notEqual(overs[i], overs[i-1]);
    }
  }
});

test('match pulse is based only on the last three revealed overs', async () => {
  const { recentMomentum } = await vite.ssrLoadModule('/src/lib/matchcentre.ts');
  const flow = [{ inOver: 99, wktsInOver: 0 }, { inOver: 2, wktsInOver: 1 }, { inOver: 3, wktsInOver: 1 }, { inOver: 4, wktsInOver: 0 }];
  assert.deepEqual(recentMomentum(flow), { runs: 9, wickets: 2, overs: 3, label: 'WICKETS TUMBLING' });
  assert.equal(recentMomentum([{ inOver: 12, wktsInOver: 0 }]).label, 'BOUNDARY SURGE');
});

test('live simulation chooses bowling options for a legal XI', async () => {
  const live = await vite.ssrLoadModule('/src/lib/live.ts');
  const toIds = (names) => names.map(name => players.PLAYERS.find(p => p.name === name).id);
  const xi = toIds(['Virat Kohli','Sachin Tendulkar','Rohit Sharma','MS Dhoni','Shubman Gill','Ravindra Jadeja','Hardik Pandya','Jasprit Bumrah','Mohammed Shami','Anil Kumble','Yuvraj Singh']);
  const sides = [0,1].map(id => ({id,name:`Team ${id}`,xi,impact:null,city:'City',venue:'Ground',pitch:'Balanced'}));
  let state = live.createLive({id:'live-bowling',stage:'league',round:1,home:0,away:1},sides,'live-test',0);
  state = live.callToss(state,'heads');
  if (state.phase === 'decide') state = live.decideToss(state,'bat');
  assert.equal(state.phase,'play');
  assert.ok(state.attack.length >= 5);
  assert.ok(state.attack.every(id => squad.isBowlingOption(players.playerById(id))));
  assert.ok(live.availableBowlers(state).every(squad.isBowlingOption));
});

test('duel collision awards each team one card for its own bid and hides bids from guests', async () => {
  const duel = await vite.ssrLoadModule('/src/lib/duel.ts');
  const room = await vite.ssrLoadModule('/src/lib/room.ts');
  let state = auction.createGame({ teams: [0,1,2].map(teams.emptyTeam), purse: 120, maxSquad:15, mode:'duel', showRatings:true, pool:'goated', bidTimer:10 });
  const cards = duel.duelCards(state);
  state = duel.duelBid(state, 0, cards[0], 10);
  state = duel.duelBid(state, 1, cards[0], 8);
  state = duel.duelBid(state, 2, cards[1], 2);
  const guest = room.forGuests(state, 1);
  assert.equal(guest.duelBids[0], null);
  assert.deepEqual(guest.duelBids[1], {playerId:cards[0],amount:8});
  assert.equal(guest.duelBids[2], null);
  const forged = structuredClone(guest);
  forged.duelBids[0] = {playerId: cards[1], amount:100};
  forged.duelBids[1] = {playerId: cards[2], amount:7};
  const applied = room.applyDuelGuestAction(state, 1, forged);
  assert.deepEqual(applied.duelBids[0], state.duelBids[0]);
  assert.deepEqual(applied.duelBids[1], forged.duelBids[1]);
  const result = duel.revealDuel(state);
  assert.deepEqual(result.duelResults.map(r => [r.playerId,r.amount,r.fallback]), [[cards[0],10,false],[cards[2],8,true],[cards[1],2,false]]);
  assert.deepEqual(result.purses,[110,112,118]);
  assert.equal(duel.revealDuel(result), result);
  assert.equal(duel.duelBid(state, 1, cards[0], 999), state);
  assert.equal(duel.duelBid(state, 1, 'fake', 1), state);
});

test('duel drafts twelve legal squads with one unique player per team per round in all pools', async () => {
  const duel = await vite.ssrLoadModule('/src/lib/duel.ts');
  for (const pool of ['goated','mixed','current','legends']) for (const count of [2,3]) for (let seed=0;seed<15;seed++) {
    let state=auction.createGame({ teams:Array.from({length:count},(_,i)=>teams.emptyTeam(i)), purse:20, maxSquad:15, mode:'duel', showRatings:true, pool, bidTimer:10 });
    assert.equal(state.lots.length,count*12);
    assert.equal(new Set(state.lots).size,state.lots.length);
    for (let round=0;round<12;round++) {
      const cards=duel.duelCards(state);
      if(round<4) assert.ok(cards.every(id=>players.playerById(id).role==='Bowler'));
      for(let i=0;i<count;i++) state=duel.duelBid(state,i,cards[0],i===0 ? duel.duelMax(state,i) : 0.5);
      assert.ok(duel.duelReady(state));
      state=duel.revealDuel(state);
      assert.equal(new Set(state.duelResults.map(r=>r.playerId)).size,count);
      assert.ok(state.purses.every(p=>p>=0));
      state=duel.nextDuel(state);
    }
    assert.equal(state.phase,'squads');
    for (const ids of state.squads) {
      const st=squad.squadStats(ids), lineup=squad.pickLineup(ids);
      assert.equal(st.size,12);assert.ok(st.indian>=8 && st.keepers>=1 && st.bowling>=5);assert.equal(lineup.xi.length,11);
      assert.deepEqual(squad.squadNeeds(ids),[]);
    }
  }
});

test('duel ties follow rotating team priority and fallback cards are allocated after direct wins', async () => {
  const d=await vite.ssrLoadModule('/src/lib/duel.ts');
  let s=auction.createGame({teams:[0,1,2].map(teams.emptyTeam),purse:120,maxSquad:12,mode:'duel',pool:'mixed',showRatings:true,bidTimer:10});
  const c=d.duelCards(s);s=d.duelBid(s,0,c[0],5);s=d.duelBid(s,1,c[0],5);s=d.duelBid(s,2,c[0],5);
  s=d.revealDuel(s);assert.equal(s.duelResults.find(x=>x.playerId===c[0]).teamId,s.order[0]);
  s=d.nextDuel(s);const c2=d.duelCards(s);for(let i=0;i<3;i++)s=d.duelBid(s,i,c2[0],5);
  s=d.revealDuel(s);assert.equal(s.duelResults.find(x=>x.playerId===c2[0]).teamId,s.order[1]);
});

test('duel three-way collision gives second-highest the first remaining card at their own price', async () => {
  const d=await vite.ssrLoadModule('/src/lib/duel.ts');
  let s=auction.createGame({teams:[0,1,2].map(teams.emptyTeam),purse:120,maxSquad:12,mode:'duel',pool:'mixed',showRatings:true,bidTimer:10});
  const c=d.duelCards(s);
  s=d.duelBid(s,0,c[0],14);s=d.duelBid(s,1,c[0],10.5);s=d.duelBid(s,2,c[0],13);
  s=d.revealDuel(s);
  assert.deepEqual(s.duelResults.map(r=>[r.playerId,r.amount]),[[c[0],14],[c[2],10.5],[c[1],13]]);
});

test('duel timer rejects late bids, allocates missing seats last at reserve and advances with persistent deadlines', async () => {
  const d=await vite.ssrLoadModule('/src/lib/duel.ts');
  const clock=await vite.ssrLoadModule('/src/lib/auction-clock.ts');
  let s=auction.createGame({teams:[0,1,2].map(teams.emptyTeam),purse:120,maxSquad:12,mode:'duel',pool:'mixed',showRatings:true,bidTimer:10,duelSeconds:10});
  s=d.setDuelSeconds(s,20,1000);assert.equal(s.duelDeadlineMs,21000);assert.equal(d.setDuelSeconds(s,15,1000),s);
  let c=d.duelCards(s);s=d.duelBid(s,0,c[0],14,2000);s=d.duelBid(s,1,c[0],13,2000);
  assert.equal(d.duelBid(s,2,c[2],5,21000),s);assert.equal(d.expireDuel(s,20999),s);
  const translated=clock.guestClockSnapshot(s,1000,5000);assert.equal(translated.duelDeadlineMs,25000);
  s=d.expireDuel(s,21000);assert.deepEqual(s.duelResults.map(r=>[r.playerId,r.amount,Boolean(r.auto)]),[[c[0],14,false],[c[1],13,false],[c[2],0.5,true]]);
  assert.equal(s.duelNextMs,27000);assert.equal(clock.guestClockSnapshot(s,1000,5000).duelNextMs,31000);
  s=d.nextDuel(s,27000);assert.equal(s.duelDeadlineMs,47000);assert.equal(s.duelNextMs,undefined);assert.equal(s.lotIndex,3);
});

test('Vaibhav Suryavanshi is available in current and mixed auctions without changing GOATED 60', () => {
  const vaibhav = players.PLAYERS.find(p => p.name === 'Vaibhav Suryavanshi');
  assert.ok(vaibhav); assert.equal(vaibhav.country,'India'); assert.equal(vaibhav.role,'Batter'); assert.equal(vaibhav.battingHand,'Left');
  assert.ok(players.playersForPool('mixed').some(p=>p.id===vaibhav.id));
  assert.ok(players.playersForPool('current').some(p=>p.id===vaibhav.id));
  assert.equal(players.playersForPool('goated').length,60);
});

test('duel card roles arrive in bowler, all-rounder, keeper, batter sequence', async () => {
  for (const pool of ['goated','mixed','current','legends']) for (const count of [2,3]) {
    const state=auction.createGame({teams:Array.from({length:count},(_,i)=>teams.emptyTeam(i)),purse:120,maxSquad:12,mode:'duel',pool,showRatings:true,bidTimer:10});
    const roles=['Bowler','Bowler','Bowler','Bowler','All-rounder','All-rounder','Wicketkeeper','Batter','Batter','Batter','Batter','Batter'];
    roles.forEach((role,round)=>assert.ok(state.lots.slice(round*count,(round+1)*count).every(id=>players.playerById(id).role===role),`${pool} ${round}`));
  }
});

test('highlight ball labels reflect actual legal delivery including wides and partial final overs', async () => {
  const { deliveryBallLabel, recentMatchEvents } = await vite.ssrLoadModule('/src/lib/match-events.ts');
  const { inningsFlow } = await vite.ssrLoadModule('/src/lib/overs.ts');
  const d=(runs,extra=null)=>({batterId:'a',bowlerId:'b',runs,extra,wicket:false});
  const snap={innings:0,teamId:0,over:15,balls:90,runs:0,wickets:0,inOver:0,wktsInOver:0,last:false,deliveries:[d(0),d(1,'wide'),d(4),d(6)]};
  assert.deepEqual([0,1,2,3].map(i=>deliveryBallLabel(snap,i)),['14.1','14.1 wd','14.2','14.3']);
  assert.equal(recentMatchEvents([snap])[0].label,'1st · 14.3');
  const partial=inningsFlow('partial',0,{teamId:0,runs:1,wickets:0,balls:0,deliveries:[d(1,'wide')]});
  assert.equal(partial[0].over,1);assert.equal(deliveryBallLabel(partial[0],0),'0.0 wd');
  const nextOver=inningsFlow('partial',0,{teamId:0,runs:1,wickets:0,balls:6,deliveries:[...Array.from({length:6},()=>d(0)),d(1,'wide')]});
  assert.equal(nextOver[1].over,2);assert.equal(deliveryBallLabel(nextOver[1],0),'1.0 wd');
});

test('GOATED IPL pool has 60 IPL cards including Vaibhav while regular ratings stay all-format', () => {
  const pool=players.playersForPool('goated');
  assert.equal(pool.length,60);assert.equal(pool.filter(p=>p.country==='India').length,40);
  assert.ok(pool.some(p=>p.name==='Vaibhav Suryavanshi'));
  assert.ok(pool.every(p=>p.id.endsWith('-ipl')));
  assert.notEqual(pool.find(p=>p.name==='Yuvraj Singh').t20,players.PLAYERS.find(p=>p.name==='Yuvraj Singh').t20);
  assert.equal(players.playerById('virat-kohli').t20,100);assert.equal(players.playerById('virat-kohli-ipl').t20,100);
});

test('keep-or-give draft runs 12 matched pairs, six turns each and two legal XIs for all choices', async () => {
  const d=await vite.ssrLoadModule('/src/lib/draft.ts');
  for(let run=0;run<100;run++){
    let s=auction.createGame({teams:[teams.emptyTeam(0),teams.emptyTeam(1)],purse:120,maxSquad:15,mode:'draft',pool:'goated',showRatings:true,bidTimer:10});
    const turns=[0,0],ids=new Set();
    assert.equal(s.lots.length,24);assert.equal(s.maxSquad,12);
    while(s.phase==='auction'){
      const turn=d.draftTurn(s),cards=d.draftCards(s),[a,b]=cards.map(players.playerById);
      assert.equal(a.role,b.role);assert.equal(a.country==='India',b.country==='India');
      assert.equal(d.draftChoose(s,1-turn,cards[0]),s);assert.equal(d.draftChoose(s,turn,'invalid'),s);
      const chosen=cards[(run+turn+s.lotIndex)%2],other=cards.find(id=>id!==chosen),before=s.squads.map(x=>x.length);
      s=d.draftChoose(s,turn,chosen);turns[turn]++;
      assert.equal(s.squads[turn][before[turn]],chosen);assert.equal(s.squads[1-turn][before[1-turn]],other);
      assert.ok(!ids.has(chosen)&&!ids.has(other));ids.add(chosen);ids.add(other);
    }
    assert.deepEqual(turns,[6,6]);assert.equal(s.history.length,24);
    for(const roster of s.squads){const st=squad.squadStats(roster),xi=squad.pickLineup(roster);assert.equal(st.size,12);assert.equal(st.indian,8);assert.ok(st.keepers>=1&&st.bowling>=5);assert.deepEqual(squad.xiReport(xi.xi).warnings,[]);assert.ok(xi.impact);}
  }
});

test('online draft rejects out-of-turn, forged and stale choices', async () => {
  const d=await vite.ssrLoadModule('/src/lib/draft.ts'), room=await vite.ssrLoadModule('/src/lib/room.ts');
  let s=auction.createGame({teams:[teams.emptyTeam(0),teams.emptyTeam(1)],purse:120,maxSquad:12,mode:'draft',pool:'goated',showRatings:true,bidTimer:10});
  let turn=d.draftTurn(s),card=d.draftCards(s)[0];
  let incoming={...s,draftChoice:{teamId:turn,playerId:card,lotIndex:s.lotIndex}};
  assert.equal(room.applyDraftGuestAction(s,1-turn,incoming),s);
  assert.equal(room.applyDraftGuestAction(s,turn,{...incoming,draftChoice:{...incoming.draftChoice,lotIndex:2}}),s);
  assert.equal(room.applyDraftGuestAction(s,turn,{...incoming,draftChoice:{...incoming.draftChoice,playerId:'fake'}}),s);
  const next=room.applyDraftGuestAction(s,turn,incoming);assert.equal(next.lotIndex,2);assert.equal(next.squads[turn][0],card);assert.equal(next.draftChoice,undefined);
  assert.equal(room.applyDraftGuestAction(next,turn,incoming),next);
});

test('saved legacy GOATED auction fills from its original card roster after the IPL upgrade', () => {
  let state=auction.createGame({teams:[teams.emptyTeam(0),teams.emptyTeam(1)],purse:120,maxSquad:12,mode:'open',pool:'goated',showRatings:true,bidTimer:10});
  state.lots=players.legacyGoatedPlayers().map(p=>p.id);state.sets=[{name:'Legacy',from:0,to:state.lots.length}];
  while(state.phase==='auction')state=auction.skipSet(state);
  assert.ok(state.squads.flat().every(id=>!id.endsWith('-ipl')));
  assert.ok(state.squads.every(ids=>squad.squadNeeds(ids).length===0));
});

test('invited guest picks a free team, receives state only after claiming it, and can reconnect', async () => {
  const { EventEmitter } = await import('node:events');
  const { createHost, joinRoom } = await vite.ssrLoadModule('/src/lib/room.ts');
  const peers = new Map(); let seq = 0;
  class Link extends EventEmitter {
    constructor(peer) { super(); this.peer = peer; this.open = false; }
    send(data) { queueMicrotask(() => this.other.emit('data', data)); }
    close() { if (!this.open) return; this.open = this.other.open = false; this.emit('close'); this.other.emit('close'); }
  }
  class FakePeer extends EventEmitter {
    constructor(id) { super(); this.id = id || `guest-${++seq}`; peers.set(this.id, this); queueMicrotask(() => this.emit('open', this.id)); }
    connect(id) {
      const host = peers.get(id); assert.ok(host);
      const local = new Link(id), remote = new Link(this.id); local.other = remote; remote.other = local;
      queueMicrotask(() => { host.emit('connection', remote); local.open = remote.open = true; remote.emit('open'); local.emit('open'); });
      return local;
    }
    destroy() { peers.delete(this.id); }
  }
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  let hostLobby, lobby, incoming = [], denied = [], hostUpdates = [];
  const host = await createHost([{name:'Mumbai',color:'#111'}, {name:'Chennai',color:'#222'}], {hostTeam:0,hostName:'Host',onLobby:l => hostLobby=l,onState:s=>hostUpdates.push(s),onError:m=>assert.fail(m)}, undefined, id => new FakePeer(id));
  const handlers = {onLobby:l=>lobby=l,onState:s=>incoming.push(s),onError:m=>assert.fail(m),onDeny:m=>denied.push(m),onClose:()=>{}};
  const guest = joinRoom(host.code, 'Friend', handlers, () => new FakePeer());
  await tick();
  assert.equal(lobby.me, null); assert.equal(lobby.teams[1].player, null); assert.equal(hostLobby.pending, 1);
  guest.pick(1); await tick();
  assert.equal(lobby.me, 1); assert.equal(hostLobby.pending, 0); assert.deepEqual(host.seats(), [{team:1,name:'Friend'}]);
  const state = auction.createGame({ teams:[teams.emptyTeam(0),teams.emptyTeam(1)],purse:120,maxSquad:12,mode:'draft',pool:'goated',showRatings:true,bidTimer:10 });
  host.broadcast(state); await tick(); assert.equal(incoming.length,1);
  const seasonLib = await vite.ssrLoadModule('/src/lib/season.ts');
  const sides = state.teams.map((t,id)=>({id,name:t.name,xi:[],impact:null,city:t.city,venue:t.venue,pitch:t.pitch}));
  const playing = {...state,phase:'season',season:seasonLib.createSeason(sides,'network-test','quick'),matchPlayback:{matchId:'M1',step:5,view:'cinema',auto:false}};
  host.broadcast(playing); await tick(); assert.deepEqual(incoming.at(-1).matchPlayback,playing.matchPlayback);
  guest.send({...incoming.at(-1),matchPlayback:{matchId:'M1',step:20,view:'fast',auto:true}}); await tick();
  assert.equal(hostUpdates.length,0,'guest cannot change the host broadcast');
  // A late unclaimed guest must never see the current game as though they own a team.
  let lateLobby, lateStates = [], lateDenials = [];
  const late = joinRoom(host.code, 'Late', {...handlers,onLobby:l=>lateLobby=l,onState:s=>lateStates.push(s),onDeny:m=>lateDenials.push(m)}, () => new FakePeer());
  await tick(); assert.equal(lateLobby.me,null); assert.equal(lateStates.length,0); assert.match(lateDenials[0],/already started/i);
  late.pick(1); await tick(); assert.equal(lateStates.length,0);
  // A reloaded guest may arrive before the old connection has disappeared.
  let earlyLobby, earlyStates = [];
  const early = joinRoom(host.code, 'Friend', {...handlers,onLobby:l=>earlyLobby=l,onState:s=>earlyStates.push(s)}, () => new FakePeer());
  await tick(); assert.equal(earlyLobby.me, null);
  guest.leave(); await tick();
  assert.equal(earlyLobby.me, 1); assert.equal(earlyStates.length, 1);
  early.leave(); await tick();
  let reclaimedLobby, reclaimedStates = [];
  const rejoined = joinRoom(host.code, 'Friend', {...handlers,onLobby:l=>reclaimedLobby=l,onState:s=>reclaimedStates.push(s)}, () => new FakePeer());
  await tick(); assert.equal(reclaimedLobby.me,1); assert.equal(reclaimedStates.length,1);
  rejoined.leave(); late.leave(); host.close();
});

test('stalled joins stop and can be retried instead of staying on Joining forever', async (t) => {
  const { EventEmitter } = await import('node:events');
  const { joinRoom } = await vite.ssrLoadModule('/src/lib/room.ts');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  class SilentPeer extends EventEmitter {
    destroy() { this.destroyed = true; }
  }
  const peer = new SilentPeer();
  const errors = [];
  const room = joinRoom('ABCD', 'Friend', {onLobby:()=>assert.fail(),onState:()=>assert.fail(),onError:m=>errors.push(m),onDeny:()=>assert.fail(),onClose:()=>assert.fail()}, () => peer);
  t.mock.timers.tick(19999);
  assert.equal(errors.length, 0);
  t.mock.timers.tick(1);
  assert.match(errors[0], /timed out/i);
  assert.equal(peer.destroyed, true);
  room.leave();
  peer.emit('error', {type:'network'});
  assert.equal(errors.length, 1);
});

test('impact substitutes enter at innings break and affect the second innings in simulation and live play', async () => {
  const live = await vite.ssrLoadModule('/src/lib/live.ts');
  const get = n => players.PLAYERS.find(p => p.name === n).id;
  const xi = ['Virat Kohli','Sachin Tendulkar','Rohit Sharma','MS Dhoni','Shubman Gill','Ravindra Jadeja','Hardik Pandya','Jasprit Bumrah','Mohammed Shami','Anil Kumble','Yuvraj Singh'].map(get);
  const sides = [0,1].map(id => ({id,name:`Team ${id}`,xi:[...xi],impact:id===0?get('KL Rahul'):null,city:'City',venue:'Ground',pitch:'Balanced'}));
  const effective = sim.effectiveXI(sides[0]);
  assert.ok(effective.includes(get('KL Rahul'))); assert.equal(effective.filter(x=>!xi.includes(x)).length,1);
  const removed = xi.find(x=>!effective.includes(x));
  const fixture = {id:'impact-test',stage:'league',round:1,home:0,away:1};
  let sawImpactBat = false;
  for (let seed=0;seed<60;seed++) {
    const match=sim.simulateMatch(sides,fixture,String(seed));
    assert.deepEqual(match.impactSubs,[{teamId:0,playerIn:get('KL Rahul'),playerOut:removed}]);
    const first=match.innings[0], second=match.innings[1];
    assert.ok(!first.batting.some(row=>row.playerId===get('KL Rahul')));
    assert.ok(!first.bowling.some(row=>row.playerId===get('KL Rahul')));
    if(second.teamId===0) {
      assert.ok(!second.batting.some(row=>row.playerId===removed));
      if(second.batting.some(row=>row.playerId===get('KL Rahul'))) sawImpactBat=true;
    } else assert.ok(!second.bowling.some(row=>row.playerId===removed));
  }
  assert.ok(sawImpactBat, 'impact batter can bat in the chase');
  let state=live.createLive(fixture,sides,'impact-live',0); state=live.callToss(state,'heads'); if(state.phase==='decide') state=live.decideToss(state,'bat');
  assert.equal(state.phase,'play');
  if(state.batTeam===0) assert.ok(!state.order.includes(get('KL Rahul')));
  state=live.simRest(state); assert.equal(state.phase,'break'); state=live.startChase(state);
  if(state.batTeam===0) assert.ok(state.order.includes(get('KL Rahul')));
  assert.ok(state.notes.some(n=>n.text.includes('Impact substitute')));
  state=live.simRest(state); assert.equal(state.phase,'done'); assert.deepEqual(live.toMatch(state).impactSubs,[{teamId:0,playerIn:get('KL Rahul'),playerOut:removed}]);
});

test('final impact can only be changed to a legal squad substitute during preparation', async () => {
  const prep = await vite.ssrLoadModule('/src/lib/final-prep.ts');
  const seasonLib = await vite.ssrLoadModule('/src/lib/season.ts');
  let state=auction.createGame({teams:[0,1].map(teams.emptyTeam),purse:120,maxSquad:15,mode:'open',pool:'mixed',showRatings:true,bidTimer:10});
  while(state.phase==='auction') state=auction.skipSet(state);
  state.lineups=state.squads.map(squad.pickLineup);
  const sides=state.teams.map((t,id)=>({id,name:t.name,...state.lineups[id],city:t.city,venue:t.venue,pitch:t.pitch}));
  let season=seasonLib.createSeason(sides,'impact-final','quick');
  season=seasonLib.recordMatch(season,sim.simulateMatch(sides,seasonLib.nextFixture(season),season.seed));
  season=prep.startFinalPrep(season,1000); state={...state,phase:'season',season};
  const team=seasonLib.nextFixture(season).home, lineup=state.lineups[team];
  const candidate=players.PLAYERS.find(p=>!state.squads.flat().includes(p.id) && !squad.isOverseas(p)).id;
  state.squads[team].push(candidate);
  const changed=prep.applyFinalImpact(state,team,candidate,2000);
  assert.equal(changed.lineups[team].impact,candidate); assert.equal(changed.season.teams[team].impact,candidate);
  assert.ok(sim.effectiveXI(changed.season.teams[team]).includes(candidate));
  assert.equal(prep.applyFinalImpact(state,team,candidate,61000),state);
  assert.equal(prep.applyFinalImpact(state,team,lineup.xi[0],2000),state);
  assert.equal(prep.applyFinalImpact(state,team,'not-a-squad-player',2000),state);
});

test('encrypted server relay supports simultaneous friends without revealing private bids', async () => {
  const { RelayPeer } = await vite.ssrLoadModule('/src/lib/relay.ts');
  const { createHost, joinRoom } = await vite.ssrLoadModule('/src/lib/room.ts');
  const groups = new Map(), wires = [];
  class Channel {
    constructor(topic, opts) { this.topic=topic; this.id=opts.config.presence.key; this.listeners=[]; this.state=null; }
    on(kind, filter, cb) { this.listeners.push({kind,filter,cb}); return this; }
    fire(kind, name, value) { this.listeners.filter(x=>x.kind===kind&&(x.filter.event===name)).forEach(x=>x.cb(value)); }
    subscribe(cb) { this.status=cb; queueMicrotask(()=>{ if(!groups.has(this.topic))groups.set(this.topic,new Set()); groups.get(this.topic).add(this); cb('SUBSCRIBED'); this.sync(); }); return this; }
    sync() { for(const ch of groups.get(this.topic) ?? [])queueMicrotask(()=>ch.fire('presence','sync',{})); }
    async track(data) { this.state=data; this.sync(); return 'ok'; }
    presenceState() { const states={};for(const c of groups.get(this.topic) ?? [])if(c.state)states[c.id]=[c.state];return states; }
    async send({event,payload}) { wires.push(payload); for(const ch of groups.get(this.topic) ?? [])if(ch!==this)queueMicrotask(()=>ch.fire('broadcast',event,{payload})); return 'ok'; }
    remove() { groups.get(this.topic)?.delete(this);this.sync(); }
  }
  const client = () => ({channel:(topic,opts)=>new Channel(topic,opts),removeChannel:async ch=>{ch.remove();return 'ok'}});
  const wait = async (fn, why) => { for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail(why); };
  const teamList=Array.from({length:5},(_,i)=>({name:`Team ${i}`,color:'#aaa'}));
  let hostLobby, errs=[];
  const host=await createHost(teamList,{hostTeam:0,hostName:'Host',onLobby:l=>hostLobby=l,onState:()=>{},onError:e=>errs.push(e)},undefined,id=>new RelayPeer(id,true,client()));
  const guests=Array.from({length:4},(_,i)=>{let state={lobby:null,received:[]};let room=joinRoom(host.code,`Friend${i}`,{onLobby:l=>state.lobby=l,onState:s=>state.received.push(s),onError:e=>errs.push(e),onDeny:e=>errs.push(e),onClose:()=>{}},()=>new RelayPeer('iplarena26-'+host.code,false,client()));return {state,room};});
  await wait(()=>guests.every(g=>g.state.lobby), 'all guests receive lobby');
  for(let i=0;i<4;i++)guests[i].room.pick(i+1);
  await wait(()=>host.seats().length===4 && guests.every(g=>g.state.lobby?.me!==null), 'all four guests claim teams');
  let state=auction.createGame({teams:Array.from({length:5},(_,i)=>teams.emptyTeam(i)),purse:120,maxSquad:12,mode:'sealed',pool:'mixed',showRatings:true,bidTimer:10});
  state={...state,sealedBids:{1:9,2:10},revealed:false};
  host.broadcast(state);
  await wait(()=>guests.every(g=>g.state.received.length===1), 'all four guests receive game');
  assert.equal(guests[0].state.received[0].sealedBids[1],9);
  assert.equal(guests[0].state.received[0].sealedBids[2],-1);
  assert.ok(wires.filter(x=>x.t==='data').every(x=>typeof x.payload==='string'&&!JSON.stringify(x).includes('sealedBids')));
  const large = {...state, largeTestValue:'हेलो 🏏'.repeat(40000)};
  host.broadcast(large);
  await wait(()=>guests.every(g=>g.state.received.length===2), 'large snapshots arrive in ordered chunks');
  assert.equal(guests[0].state.received[1].largeTestValue, large.largeTestValue);
  assert.ok(wires.filter(x=>x.t==='data').every(x=>JSON.stringify(x).length < 70000));
  assert.deepEqual(errs,[]); assert.equal(hostLobby.pending,0);
  guests.forEach(g=>g.room.leave());host.close();
});
