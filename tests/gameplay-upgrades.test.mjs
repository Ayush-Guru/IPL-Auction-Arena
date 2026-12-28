import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let vite, development, auction, teams, players, bot, season, sim, career, reactions;
before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
  [development, auction, teams, players, bot, season, sim, career, reactions] = await Promise.all([
    'team-development', 'auction', '../data/teams', 'players', 'bot', 'season', 'sim', 'career', 'reactions',
  ].map(name => vite.ssrLoadModule(name.startsWith('../') ? '/src/data/teams.ts' : `/src/lib/${name}.ts`)));
});
after(async () => vite?.close());

function game(mode = 'open', count = 2) {
  return auction.createGame({ teams: Array.from({ length: count }, (_, i) => teams.emptyTeam(i)),
    purse: 120, maxSquad: 15, mode, pool: 'mixed', showRatings: false, bidTimer: 15 });
}

test('rivalries count contested lots once and sealed amounts stay private until reveal', () => {
  let state = game();
  const base = auction.currentLot(state).basePrice;
  state = auction.placeOpenTotal(state, 0, base);
  state = auction.placeOpenTotal(state, 1, base + .5);
  state = auction.placeOpenTotal(state, 0, base + 1);
  assert.equal(state.rivalries[0].contests, 1);
  assert.equal(development.addContest(state.rivalries, 1, 0, 2)[0].contests, 2);
  let sealed = game('sealed');
  const price = auction.currentLot(sealed).basePrice;
  sealed = auction.submitSealed(sealed, 0, price);
  sealed = auction.submitSealed(sealed, 1, price + .5);
  assert.equal(sealed.rivalries, undefined);
  assert.equal(auction.revealSealed(sealed).rivalries[0].contests, 1);
});

test('four bot styles and draft selections are deterministic and bounded to offered cards', () => {
  const state = game('open', 4);
  assert.equal(new Set(state.teams.map((_, i) => bot.botStyle(state, i))).size, 4);
  const choices = state.lots.slice(0, 4);
  const chosen = bot.chooseDraftPlayer(state, 1, choices);
  assert.ok(choices.includes(chosen));
  assert.equal(bot.chooseDraftPlayer(state, 1, choices), chosen);
  assert.equal(bot.chooseDraftPlayer(state, 1, []), undefined);
});

test('chemistry and recent form are bounded and carried to the next match', () => {
  const ids = players.PLAYERS.slice(0, 22).map(p => p.id);
  const sides = [0, 1].map(id => ({ id, name: `Team ${id}`, xi: ids.slice(id * 11, id * 11 + 11),
    city: 'City', venue: 'Ground', pitch: 'Balanced', impact: null }));
  const chemistry = development.teamChemistry(sides[0].xi);
  assert.ok(chemistry.score >= 0 && chemistry.score <= 100);
  assert.deepEqual(chemistry, development.teamChemistry(sides[0].xi));
  let current = season.createSeason(sides, 'form-test', 'quick', false, 5);
  const fixture = season.nextFixture(current);
  const match = sim.simulateMatch(sides, fixture, current.seed, 5);
  current = season.recordMatch(current, match);
  const values = current.teams.flatMap(t => Object.values(t.form));
  assert.ok(values.length > 0 && values.every(v => Math.abs(v) <= .025));
  const side = current.teams[0];
  const multiplier = development.skillMultiplier({ ...side, form: { [side.xi[0]]: 99 } }, side.xi[0], 'batting');
  assert.ok(multiplier <= 1.041);
  assert.deepEqual(development.seasonForm(side, []), {});
});

test('career records deduplicate a replay and track trophies and awards locally', () => {
  const storage = new Map();
  const old = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  try {
    const state = game();
    state.teams.forEach(t => { t.bot = false; });
    state.season = { seed: 'career', champion: 0, teams: [{ id: 0, xi: state.lots.slice(0, 11) }],
      matches: [{ home: 0, away: 1, winner: 0 }] };
    const entry = career.careerEntry(state, 0);
    assert.equal(entry.champion, true);
    assert.ok(entry.awards.includes('Champion'));
    career.recordCareer(entry);
    career.recordCareer(entry);
    assert.equal(career.loadCareer().length, 1);
    assert.equal(career.careerEntry(state, 1).champion, false);
  } finally {
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  }
});

test('room reactions are limited to the available choices', () => {
  for (const kind of reactions.REACTIONS) assert.equal(reactions.isReaction(kind), true);
  for (const value of [null, '', 'unknown', {}]) assert.equal(reactions.isReaction(value), false);
});
