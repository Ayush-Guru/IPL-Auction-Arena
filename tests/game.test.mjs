import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createServer } from "vite";

let vite, auction, players, ratings, squad, teams, sim;
before(async () => {
  vite = await createServer({
    configFile: false,
    server: { middlewareMode: true },
    appType: "custom",
  });
  [auction, players, ratings, squad, teams, sim] = await Promise.all(
    [
      "/src/lib/auction.ts",
      "/src/lib/players.ts",
      "/src/lib/ratings.ts",
      "/src/lib/squad.ts",
      "/src/data/teams.ts",
      "/src/lib/sim.ts",
    ].map((path) => vite.ssrLoadModule(path)),
  );
});
after(async () => vite?.close());

test("TEAM_ASSETS resolves all ten exported PNG crests with no missing files", async () => {
  const manifest = await vite.ssrLoadModule("/src/data/arena-assets.ts");
  const crestModule = await vite.ssrLoadModule("/src/components/Crest.tsx");
  const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
  assert.equal(Object.keys(manifest.TEAM_ASSETS).length, 10);
  assert.equal(manifest.ARENA_ASSETS.teams[6].code, "SRH");
  for (const assetPath of Object.values(manifest.TEAM_ASSETS)) {
    const file = path.join(publicDir, assetPath.slice(1));
    assert.equal(existsSync(file), true, `${assetPath} exists`);
    const png = readFileSync(file);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png[25], 6, `${assetPath} retains alpha transparency for dark-background badges`);
  }
  assert.equal(crestModule.teamLogoUrl("Sunrisers Hyderabad"), "/assets/teams/sh-v2.png");
  assert.equal(crestModule.teamLogoUrl("SRH"), "/assets/teams/sh-v2.png");
  for (const code of ["mi", "csk", "rcb", "kkr", "dc", "rr", "sh", "pk", "gt", "lsg"]) {
    const jersey = path.join(publicDir, "assets", "teams", `${code}-jersey.png`);
    assert.equal(existsSync(jersey), true, `${code} jersey artwork exists`);
    assert.equal(readFileSync(jersey).subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
});

test("IPL ratings curate Virat at 100 and retain his career sample", () => {
  const player = players.PLAYERS.find((p) => p.name === "Virat Kohli");
  assert.equal(player.t20, 100);
  assert.ok(ratings.iplCareer("Virat Kohli").batBalls > 1000);
});

test("skill-led OVR overrides are applied to the next 35 player cards", () => {
  const expected = {
    'Virender Sehwag': 94, 'Rahul Dravid': 90, 'Sourav Ganguly': 90, 'Ishan Kishan': 88, 'Dinesh Karthik': 91,
    'Faf du Plessis': 92, 'Kane Williamson': 92, 'Steve Smith': 92, 'Adam Gilchrist': 96, 'Shikhar Dhawan': 92,
    'Vaibhav Suryavanshi': 90, 'Prithvi Shaw': 84, 'Mayank Agarwal': 82, 'Ajinkya Rahane': 82, 'Devdutt Padikkal': 82,
    'Tilak Varma': 87, 'Riyan Parag': 86, 'Shivam Dube': 87, 'Washington Sundar': 89, 'Krunal Pandya': 84,
    'Bhuvneshwar Kumar': 97, 'Yuzvendra Chahal': 97, 'Kuldeep Yadav': 94, 'Harbhajan Singh': 95, 'Zaheer Khan': 94,
    'Irfan Pathan': 90, 'Deepak Chahar': 92, 'Arshdeep Singh': 94, 'Sandeep Sharma': 91, 'Varun Chakravarthy': 95,
    'Pat Cummins': 97, 'Mitchell Starc': 96, 'Josh Hazlewood': 94, 'Kagiso Rabada': 95, 'Dale Steyn': 96,
  };
  for (const [name, ovr] of Object.entries(expected)) {
    assert.equal(players.PLAYERS.find((p) => p.name === name)?.t20, ovr, `${name} OVR`);
  }
});

test("Rinku editorial balance is consistent wherever his player ID is used", async () => {
  const { skillBreakdown } = await vite.ssrLoadModule('/src/lib/skill-breakdown.ts');
  const p = players.playerById('rinku-singh');
  assert.deepEqual([p.t20, p.batting, p.bowling, p.fielding], [85, 84, 10, 78]);
  assert.deepEqual(skillBreakdown(p), {
    batting: { technique: 84, power: 85, consistency: 85 },
    bowling: { pace: 3, spin: 10, variation: 10 },
    fielding: { catching: 78, throwing: 78, agility: 78 },
  });
  for (const pool of ['mixed', 'current', 'legends']) {
    const match = players.playersForPool(pool).find(player => player.id === p.id);
    if (match) assert.equal(match.t20, 85, pool);
  }
});

test("player skills are bounded career adjustments, with editorial fielding and stable IDs", async () => {
  const raw = (await import("../src/data/players.json", { with: { type: "json" } })).default;
  for (const source of raw) {
    const p = players.PLAYERS.find(player => player.name === source.name);
    assert.ok(p, source.name);
    assert.ok(Math.abs(p.batting - source.batting) <= 6, `${source.name} batting adjustment`);
    assert.ok(Math.abs(p.bowling - source.bowling) <= 6, `${source.name} bowling adjustment`);
    assert.equal(p.fielding, source.fielding, `${source.name} fielding is editorial`);
    for (const skill of [p.batting, p.bowling, p.fielding, p.t20]) assert.ok(Number.isInteger(skill) && skill >= 1 && skill <= 100, source.name);
    const ipl = players.GOATED_IPL_PLAYERS.find(player => player.name === source.name);
    if (ipl) {
      assert.deepEqual([ipl.batting, ipl.bowling, ipl.fielding, ipl.t20], [p.batting, p.bowling, p.fielding, p.t20], `${source.name} variants`);
      assert.equal(players.playerById(ipl.id), ipl);
    }
    if (!ratings.iplCareer(source.name)) assert.equal(p.batting, source.batting, `${source.name} has no career sample`);
  }
  const virat = players.PLAYERS.find(p => p.name === "Virat Kohli");
  assert.deepEqual([virat.t20, virat.batting, virat.bowling, virat.fielding], [100, 90, 37, 85]);
});

test("ten rated posters match live values and are never available in blind mode", async () => {
  const { ratedCardPoster } = await vite.ssrLoadModule('/src/lib/rated-card-poster.ts');
  const names = ['virat-kohli', 'rohit-sharma', 'ms-dhoni', 'jasprit-bumrah', 'ravindra-jadeja', 'hardik-pandya', 'suryakumar-yadav', 'shubman-gill', 'kl-rahul', 'rishabh-pant'];
  for (const id of names) {
    const player = players.playerById(id);
    const url = `/images/player-cards/${id}-rated.webp`;
    assert.equal(ratedCardPoster(player, true), url, id);
    assert.equal(ratedCardPoster(player, false), undefined, id);
    assert.equal(ratedCardPoster({ ...player, basePrice: 3 }, true), undefined, id);
    assert.equal(ratedCardPoster({ ...player, batting: player.batting + 1 }, true), undefined, id);
    const variant = players.GOATED_IPL_PLAYERS.find(p => p.id === `${id}-ipl`);
    if (variant) assert.equal(ratedCardPoster(variant, true), url, variant.id);
  }
});

test("every player has deterministic, bounded display-only skill estimates", async () => {
  const { skillBreakdown } = await vite.ssrLoadModule('/src/lib/skill-breakdown.ts');
  for (const p of players.PLAYERS) {
    const before = structuredClone(p);
    const a = skillBreakdown(p);
    assert.deepEqual(a, skillBreakdown(p), `${p.name} is deterministic`);
    assert.deepEqual(p, before, `${p.name} is not mutated`);
    for (const group of Object.values(a)) for (const value of Object.values(group)) {
      assert.ok(Number.isInteger(value) && value >= 0 && value <= 100, `${p.name}: ${value}`);
    }
    assert.deepEqual(Object.values(a.fielding), [p.fielding, p.fielding, p.fielding]);
    const variant = players.GOATED_IPL_PLAYERS.find(q => q.name === p.name);
    if (variant) assert.deepEqual(skillBreakdown(variant), a, `${p.name} card variants`);
  }
  const kohli = skillBreakdown(players.PLAYERS.find(p => p.name === 'Virat Kohli'));
  assert.equal(kohli.batting.technique, 90);
  assert.equal(kohli.bowling.pace, 37);
  assert.equal(kohli.bowling.spin, 9);
  assert.deepEqual(kohli.fielding, { catching: 85, throwing: 85, agility: 85 });
  const bumrah = skillBreakdown(players.PLAYERS.find(p => p.name === 'Jasprit Bumrah'));
  assert.ok(bumrah.bowling.pace > bumrah.bowling.spin);
  const jadeja = skillBreakdown(players.PLAYERS.find(p => p.name === 'Ravindra Jadeja'));
  assert.ok(jadeja.bowling.spin > jadeja.bowling.pace);
  const noSample = players.PLAYERS.find(p => !ratings.iplCareer(p.name));
  const fallback = skillBreakdown(noSample);
  assert.equal(fallback.batting.power, noSample.batting);
  assert.equal(fallback.batting.consistency, noSample.batting);
});

test("skipped auction fills a valid XI and impact for each team", () => {
  let state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 5,
  });
  while (state.phase === "auction") state = auction.skipSet(state);
  for (const ids of state.squads) {
    const stats = squad.squadStats(ids),
      lineup = squad.pickLineup(ids);
    assert.ok(stats.indian >= 8);
    assert.equal(lineup.xi.length, 11);
    assert.ok(lineup.impact);
    assert.ok(
      squad.xiReport(lineup.xi).overseas < 4 ||
        !squad.isOverseas(players.playerById(lineup.impact)),
    );
  }
});

test("a full ten-team auction produces valid playing squads", () => {
  let state = auction.createGame({
    teams: Array.from({ length: 10 }, (_, i) => teams.emptyTeam(i)),
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 5,
  });
  while (state.phase === "auction") state = auction.skipSet(state);
  for (const ids of state.squads) {
    const stats = squad.squadStats(ids),
      lineup = squad.pickLineup(ids);
    assert.ok(stats.indian >= 8, `Only ${stats.indian} Indian players`);
    assert.ok(stats.keepers >= 1 && stats.bowling >= 5);
    assert.equal(lineup.xi.length, 11);
    assert.ok(lineup.impact);
    assert.ok(
      squad.xiReport(lineup.xi).overseas < 4 ||
        !squad.isOverseas(players.playerById(lineup.impact)),
    );
  }
});

test("sealed reveal awards the highest bid or records unsold with no bids", () => {
  const options = {
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "sealed",
    showRatings: true,
    pool: "mixed",
    bidTimer: 5,
  };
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

test("simulation respects a custom batting order", () => {
  const first = players.PLAYERS.slice(0, 11)
    .map((p) => p.id)
    .reverse();
  const second = players.PLAYERS.slice(11, 22)
    .map((p) => p.id)
    .reverse();
  const makeTeam = (id, xi) => ({
    id,
    name: `Team ${id}`,
    xi,
    impact: null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  });
  const sides = [makeTeam(0, first), makeTeam(1, second)];
  const match = sim.simulateMatch(
    sides,
    { id: "test", stage: "league", round: 1, home: 0, away: 1 },
    "order-test",
  );
  for (const innings of match.innings)
    assert.equal(innings.batting[0].playerId, sides[innings.teamId].xi[0]);
});

test("simulated deliveries, over replay and scorecards stay consistent", async () => {
  const overs = await vite.ssrLoadModule("/src/lib/overs.ts");
  const seasonLib = await vite.ssrLoadModule("/src/lib/season.ts");
  const makeTeam = (id, start) => ({
    id,
    name: `Team ${id}`,
    xi: players.PLAYERS.slice(start, start + 11).map((p) => p.id),
    impact: null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  });
  const sides = [makeTeam(0, 0), makeTeam(1, 11)];
  const fixture = { id: "replay", stage: "league", round: 1, home: 0, away: 1 };
  let wides = 0;
  for (let seed = 0; seed < 120; seed++) {
    const match = sim.simulateMatch(sides, fixture, String(seed));
    assert.deepEqual(
      match,
      sim.simulateMatch(sides, fixture, String(seed)),
      "same seed should replay identically",
    );
    for (const [index, inn] of match.innings.entries()) {
      const d = inn.deliveries;
      const legal = d.filter((b) => !b.extra);
      wides += inn.extras;
      assert.equal(legal.length, inn.balls);
      assert.equal(
        d.reduce((n, b) => n + b.runs, 0),
        inn.runs,
      );
      assert.equal(d.filter((b) => b.wicket).length, inn.wickets);
      assert.equal(d.filter((b) => b.extra === "wide").length, inn.extras);
      assert.equal(
        inn.batting.reduce((n, b) => n + b.runs, 0) + inn.extras,
        inn.runs,
      );
      assert.equal(
        inn.batting.reduce((n, b) => n + b.balls, 0),
        inn.balls,
      );
      assert.equal(
        inn.bowling.reduce((n, b) => n + b.runs, 0),
        inn.runs,
      );
      assert.equal(
        inn.bowling.reduce((n, b) => n + b.balls, 0),
        inn.balls,
      );
      assert.ok(inn.bowling.every((b) => b.balls <= 24));
      const flow = overs.inningsFlow(match.id, index, inn);
      assert.deepEqual(
        flow.flatMap((s) => s.deliveries),
        d,
      );
      assert.equal(flow.at(-1).runs, inn.runs);
      assert.equal(flow.at(-1).wickets, inn.wickets);
      assert.equal(flow.at(-1).balls, inn.balls);
      for (let i = 1; i < flow.length; i++)
        assert.notEqual(
          flow[i - 1].deliveries[0].bowlerId,
          flow[i].deliveries[0].bowlerId,
        );
      if (index === 1 && inn.runs > match.innings[0].runs + 1)
        assert.ok(
          [4, 6].includes(d.at(-1).runs),
          "only a boundary can exceed the winning target",
        );
    }
  }
  assert.ok(wides > 0, "simulation should include wides");
  const first = sim.simulateMatch(sides, fixture, "one");
  const next = sim.simulateMatch(sides, { ...fixture, id: "next" }, "two");
  let season = seasonLib.createSeason(sides, "one");
  season = seasonLib.recordMatch(season, first);
  season = seasonLib.recordMatch(season, next);
  assert.equal(season.matches[0].innings[0].deliveries, undefined);
  assert.ok(season.matches[1].innings[0].deliveries.length);
  assert.equal(season.matches[0].innings[0].runs, first.innings[0].runs);
  const oldFlow = overs.inningsFlow("old", 0, season.matches[0].innings[0]);
  assert.equal(oldFlow.at(-1).runs, first.innings[0].runs);
});

test("open bidding supports larger quick raises while respecting the purse", async () => {
  const { INCREMENTS } = await vite.ssrLoadModule("/src/lib/constants.ts");
  assert.deepEqual([...INCREMENTS], [0.25, 0.5, 1, 2, 5]);
  let state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
  const base = auction.currentLot(state).basePrice;
  assert.equal(
    auction.nextOpenBid(state, 5),
    base,
    "opening bid remains the base price",
  );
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

test("sealed bids can be edited until everyone submits or passes, then reveal lowest first", async () => {
  const room = await vite.ssrLoadModule("/src/lib/room.ts");
  let s = auction.createGame({
    teams: Array.from({ length: 4 }, (_, i) => teams.emptyTeam(i)),
    purse: 120,
    maxSquad: 15,
    mode: "sealed",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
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
  let allPass = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "sealed",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
  allPass = auction.passLot(auction.passLot(allPass, 0), 1);
  assert.ok(auction.sealedReady(allPass));
  assert.equal(auction.beginSealedReveal(allPass).history[0].teamId, null);
});

test("sealed ties reveal the priority winner last", () => {
  let s = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "sealed",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
  s = auction.submitSealed(auction.submitSealed(s, 0, 5), 1, 5);
  const expected = auction.priorityOrder(s)[0];
  const start = auction.beginSealedReveal(s);
  assert.equal(start.sealedRevealOrder.at(-1), expected);
  assert.equal(auction.revealSealed(start).bidder, expected);
});

test("host accepts only the guest seat’s valid sealed edits and never hidden rival amounts", async () => {
  const { forGuests, applySealedGuestAction } =
    await vite.ssrLoadModule("/src/lib/room.ts");
  let s = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1), teams.emptyTeam(2)],
    purse: 120,
    maxSquad: 15,
    mode: "sealed",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
  s = auction.submitSealed(s, 0, 7);
  let guest = forGuests(s, 1);
  guest = {
    ...guest,
    sealedBids: { ...guest.sealedBids, 0: 100, 1: 4, 2: 99 },
    passed: [2],
  };
  const submitted = applySealedGuestAction(s, 1, guest);
  assert.deepEqual(submitted.sealedBids, { 0: 7, 1: 4 });
  assert.deepEqual(submitted.passed, []);
  const edit = {
    ...forGuests(submitted, 1),
    sealedBids: { ...forGuests(submitted, 1).sealedBids, 1: 6 },
  };
  const edited = applySealedGuestAction(submitted, 1, edit);
  assert.equal(edited.sealedBids[1], 6);
  const invalid = { ...edit, sealedBids: { ...edit.sealedBids, 1: 9999 } };
  assert.equal(applySealedGuestAction(edited, 1, invalid), edited);
  const opening = auction.beginSealedReveal(edited);
  assert.equal(applySealedGuestAction(opening, 1, edit), opening);
});

test("editing suspends the early reveal while retaining the last confirmed bid", async () => {
  const { forGuests, applySealedGuestAction } =
    await vite.ssrLoadModule("/src/lib/room.ts");
  let s = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "sealed",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
  s = auction.submitSealed(auction.submitSealed(s, 0, 4), 1, 5);
  assert.equal(auction.sealedReady(s), true);
  const guest = { ...forGuests(s, 1), sealedEditing: [1] };
  s = applySealedGuestAction(s, 1, guest);
  assert.equal(auction.sealedReady(s), false);
  assert.equal(s.sealedBids[1], 5, "deadline uses the last confirmed amount");
  s = auction.submitSealed(s, 1, 6);
  assert.equal(auction.sealedReady(s), true);
  assert.equal(s.sealedBids[1], 6);
  assert.equal(auction.revealSealed(auction.beginSealedReveal(s)).bid, 6);
});

test("recorded auctioneer player names map to existing player assets", async () => {
  const fs = await import("node:fs");
  const voiceIds = JSON.parse(
    fs.readFileSync("src/data/voiced-players.json", "utf8"),
  );
  const speech = await vite.ssrLoadModule("/src/lib/speech.ts");
  assert.equal(new Set(voiceIds).size, voiceIds.length);
  assert.equal(voiceIds.length, 244);
  for (const id of voiceIds) {
    assert.ok(
      players.PLAYERS.some((p) => p.id === id),
      `${id} is not a known player`,
    );
    assert.ok(fs.statSync(`public/audio/players/${id}.mp3`).size > 2000);
    assert.equal(speech.hasRecordedName(id), true);
  }
  assert.equal(speech.hasRecordedName("unknown-player"), false);
});

test("maximum open bid is exact on opening or raise and respects eligibility", async () => {
  let s = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 20,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 15,
  });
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
  const room = await vite.ssrLoadModule("/src/lib/room.ts");
  const incoming = { ...s, bid: max, bidder: 0, passed: [1] };
  const applied = room.applyOpenGuestAction(s, 0, incoming);
  assert.equal(applied.bid, max);
  assert.deepEqual(applied.passed, []);
  assert.equal(
    room.applyOpenGuestAction(s, 0, { ...incoming, bid: max + 1 }),
    s,
  );
});

test("live match centre reconstructs only revealed balls and strike", async () => {
  const { currentPlayers } = await vite.ssrLoadModule(
    "/src/lib/matchcentre.ts",
  );
  const inn = {
    teamId: 0,
    runs: 0,
    wickets: 0,
    balls: 0,
    batting: ["A", "B", "C"].map((playerId) => ({
      playerId,
      runs: 100,
      balls: 50,
      fours: 0,
      sixes: 0,
      out: false,
    })),
    bowling: [],
  };
  const ball = (batterId, runs, wicket = false, extra = null) => ({
    batterId,
    bowlerId: "bowler",
    runs,
    wicket,
    extra,
  });
  const deliveries = [
    ball("A", 1),
    ball("B", 4),
    ball("B", 0, true),
    ball("C", 0),
    ball("C", 1),
    ball("A", 0),
    ball("C", 1, false, "wide"),
  ];
  const snap = currentPlayers(inn, deliveries);
  assert.deepEqual(snap.batters, [
    { playerId: "C", runs: 1, balls: 2, onStrike: true },
    { playerId: "A", runs: 1, balls: 2, onStrike: false },
  ]);
  assert.deepEqual(snap.bowler, {
    playerId: "bowler",
    balls: 6,
    runs: 7,
    wickets: 1,
  });
});

test("live on-field figures match the actual delivered innings across seeded matches", async () => {
  const { currentPlayers } = await vite.ssrLoadModule(
    "/src/lib/matchcentre.ts",
  );
  const makeTeam = (id, start) => ({
    id,
    name: `Team ${id}`,
    xi: players.PLAYERS.slice(start, start + 11).map((p) => p.id),
    impact: null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  });
  const sides = [makeTeam(0, 0), makeTeam(1, 11)];
  for (let i = 0; i < 60; i++) {
    const match = sim.simulateMatch(
      sides,
      { id: "live-test", stage: "league", round: 1, home: 0, away: 1 },
      String(i),
    );
    for (const inn of match.innings) {
      const { batters, bowler } = currentPlayers(inn, inn.deliveries);
      for (const batter of batters) {
        const final = inn.batting.find(
          (row) => row.playerId === batter.playerId,
        );
        assert.equal(batter.runs, final.runs);
        assert.equal(batter.balls, final.balls);
        assert.equal(final.out, false);
      }
      const finalBowler = inn.bowling.find(
        (row) => row.playerId === bowler.playerId,
      );
      assert.equal(bowler.runs, finalBowler.runs);
      assert.equal(bowler.balls, finalBowler.balls);
      assert.equal(bowler.wickets, finalBowler.wickets);
    }
  }
});

test("live innings insights count only revealed deliveries and reset the partnership at a wicket", async () => {
  const { liveInsights } = await vite.ssrLoadModule("/src/lib/matchcentre.ts");
  const ball = (runs, extra = null, wicket = false) => ({
    batterId: "a",
    bowlerId: "b",
    runs,
    extra,
    wicket,
  });
  const events = [
    ball(4),
    ball(1, "wide"),
    ball(0),
    ball(0, null, true),
    ball(6),
    ball(1, "wide"),
    ball(1),
  ];
  assert.deepEqual(liveInsights(events.slice(0, 3)), {
    partnershipRuns: 5,
    partnershipBalls: 2,
    fours: 1,
    sixes: 0,
    dots: 1,
  });
  assert.deepEqual(liveInsights(events), {
    partnershipRuns: 8,
    partnershipBalls: 2,
    fours: 1,
    sixes: 1,
    dots: 1,
  });
  assert.deepEqual(liveInsights([]), {
    partnershipRuns: 0,
    partnershipBalls: 0,
    fours: 0,
    sixes: 0,
    dots: 0,
  });
});

test("private scouting shortlist handles invalid storage and keeps distinct player ids", async () => {
  const { loadShortlist, saveShortlist } = await vite.ssrLoadModule(
    "/src/lib/scouting.ts",
  );
  const old = globalThis.localStorage;
  let stored = "broken json";
  globalThis.localStorage = {
    getItem: () => stored,
    setItem: (_, value) => {
      stored = value;
    },
  };
  try {
    assert.deepEqual(loadShortlist(), []);
    stored = JSON.stringify(["one", "one", 4, null, "two"]);
    assert.deepEqual(loadShortlist(), ["one", "two"]);
    saveShortlist(["three"]);
    assert.deepEqual(loadShortlist(), ["three"]);
    globalThis.localStorage = {
      getItem: () => {
        throw Error("disabled");
      },
      setItem: () => {
        throw Error("disabled");
      },
    };
    assert.deepEqual(loadShortlist(), []);
    assert.doesNotThrow(() => saveShortlist(["one"]));
  } finally {
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  }
});

test("squad role filters are exclusive and never alter the roster", async () => {
  const { filterSquad, SQUAD_FILTERS } = await vite.ssrLoadModule(
    "/src/lib/squad-filter.ts",
  );
  const roles = ["Batter", "Bowler", "All-rounder", "Wicketkeeper"];
  const roster = roles.map((role, id) => ({ id: String(id), role }));
  assert.deepEqual(filterSquad(roster, "all"), roster);
  assert.deepEqual(
    SQUAD_FILTERS.map((item) => filterSquad(roster, item.id).length),
    [4, 1, 1, 1, 1],
  );
  assert.equal(filterSquad(roster, "ar")[0].role, "All-rounder");
  assert.equal(roster.length, 4);
  assert.deepEqual(filterSquad([], "wk"), []);
});

test("batting order moves preserve players and reject invalid positions", async () => {
  const { moveOrderItem } = await vite.ssrLoadModule(
    "/src/lib/batting-order.ts",
  );
  const order = ["a", "b", "c", "d"];
  assert.deepEqual(moveOrderItem(order, 0, 3), ["b", "c", "d", "a"]);
  assert.deepEqual(moveOrderItem(order, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(moveOrderItem(order, 1, 2), ["a", "c", "b", "d"]);
  assert.deepEqual(order, ["a", "b", "c", "d"]);
  assert.equal(moveOrderItem(order, -1, 1), order);
  assert.equal(moveOrderItem(order, 1, 4), order);
  assert.equal(moveOrderItem(order, 1, 1), order);
});

test("custom open totals and guest actions enforce the authoritative price and reserve", async () => {
  const room = await vite.ssrLoadModule("/src/lib/room.ts");
  const options = {
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 30,
  };
  const initial = auction.createGame(options),
    base = auction.currentLot(initial).basePrice;
  const total = base + 1.23;
  for (const bad of [
    NaN,
    Infinity,
    base - 0.01,
    base + 0.001,
    auction.maxBidFor(initial, 0) + 0.01,
  ]) {
    assert.equal(auction.placeOpenTotal(initial, 0, bad), initial);
    assert.equal(
      room.applyOpenGuestAction(initial, 0, {
        ...initial,
        bidder: 0,
        bid: bad,
      }),
      initial,
    );
  }
  const bid = room.applyOpenGuestAction(initial, 0, {
    ...initial,
    bidder: 0,
    bid: total,
  });
  assert.equal(bid.bid, total);
  assert.deepEqual(bid.bidParticipants, [0]);
  assert.equal(
    room.applyOpenGuestAction(bid, 0, { ...bid, bidder: 0, bid: total + 1 }),
    bid,
  );
  const raised = room.applyOpenGuestAction(bid, 1, {
    ...bid,
    bidder: 1,
    bid: total + 0.01,
  });
  assert.equal(raised.bid, Math.round((total + 0.01) * 100) / 100);
  assert.deepEqual(raised.bidParticipants, [0, 1]);
  const expired = {
    ...raised,
    openClock: { deadlineMs: Date.now() - 1, remainingMs: 0 },
  };
  assert.equal(auction.placeOpenTotal(expired, 0, total + 2), expired);
  assert.equal(
    room.applyOpenGuestAction(expired, 0, {
      ...expired,
      bidder: 0,
      bid: total + 2,
    }),
    expired,
  );
  assert.equal(
    room.applyOpenGuestAction(expired, 0, { ...expired, passed: [0] }),
    expired,
  );
  assert.deepEqual(auction.sellLot(raised).bidParticipants, []);
});

test("bid battle keeps only confirmed current-lot bids and resets on sale or skip", async () => {
  let state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 30,
  });
  const first = auction.currentLot(state).basePrice;
  state = auction.placeOpenTotal(state, 0, first);
  state = auction.placeOpenTotal(state, 1, first + 1);
  assert.deepEqual(state.openBidHistory, [
    { teamId: 0, amount: first },
    { teamId: 1, amount: first + 1 },
  ]);
  assert.equal(auction.placeOpenTotal(state, 0, first), state);
  assert.deepEqual(auction.sellLot(state).openBidHistory, []);
  assert.deepEqual(auction.skipSet(state).openBidHistory, []);
  const room = await vite.ssrLoadModule("/src/lib/room.ts");
  const forged = {
    ...state,
    bidder: 0,
    bid: first + 2,
    openBidHistory: [{ teamId: 1, amount: 9999 }],
  };
  const accepted = room.applyOpenGuestAction(state, 0, forged);
  assert.equal(accepted.openBidHistory.at(-1).amount, first + 2);
  assert.ok(!accepted.openBidHistory.some((b) => b.amount === 9999));
});

test("war room gives roster gaps and selected-player fit without using hidden bids", async () => {
  const { warRoom } = await vite.ssrLoadModule("/src/lib/war-room.ts");
  let state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "sealed",
    showRatings: false,
    pool: "mixed",
    bidTimer: 30,
  });
  const keeper = players.PLAYERS.find(
    (p) => p.role === "Wicketkeeper" && p.country === "India",
  );
  const bowler = players.PLAYERS.find(
    (p) => p.role === "Bowler" && p.country !== "India",
  );
  const initial = warRoom(state, 0, keeper);
  assert.equal(initial.missing.players, 12);
  assert.equal(initial.missing.keepers, 1);
  assert.equal(initial.missing.bowling, 5);
  assert.equal(initial.missing.indian, 8);
  assert.ok(initial.fit.includes("Fills keeper need"));
  assert.ok(initial.fit.includes("Adds an Indian player"));
  assert.deepEqual(
    warRoom({ ...state, sealedBids: { 1: 999 } }, 0, keeper),
    initial,
  );
  state.squads[0] = [keeper.id];
  const plan = warRoom(state, 0, bowler);
  assert.equal(plan.missing.keepers, 0);
  assert.equal(plan.missing.indian, 7);
  assert.ok(plan.fit.includes("Adds a bowling option"));
  assert.equal(warRoom(state, 10, keeper), null);
});

test("bot styles and priority players remain deterministic and respect budget", async () => {
  const bot = await vite.ssrLoadModule("/src/lib/bot.ts");
  const state = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: false,
    bidTimer: 10,
  });
  assert.equal(new Set([0, 1, 2].map((i) => bot.botStyle(state, i))).size, 3);
  for (const i of [0, 1, 2]) {
    const targets = bot.botTargets(state, i);
    assert.equal(targets.length, 2);
    assert.deepEqual(bot.botTargets({ ...state }, i), targets);
    assert.ok(targets.every((id) => state.lots.includes(id)));
    assert.ok(
      bot.botValue(state, i, players.playerById(targets[0])) <=
        auction.maxBidFor(state, i),
    );
  }
});

test("a bot that won twice consecutively becomes more cautious than after one win", async () => {
  const { botValue } = await vite.ssrLoadModule("/src/lib/bot.ts");
  const state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 30,
  });
  const player = auction.currentLot(state),
    record = { playerId: player.id, teamId: 1, price: 2, round: 1 };
  const normal = botValue(state, 1, player),
    once = botValue({ ...state, history: [record] }, 1, player),
    twice = botValue({ ...state, history: [record, record] }, 1, player);
  assert.ok(normal > once && once > twice, `${normal}, ${once}, ${twice}`);
});

test("turning points show only already-revealed highlights with exact legal-ball labels", async () => {
  const { turningPoints } = await vite.ssrLoadModule(
    "/src/lib/match-events.ts",
  );
  const bowl = { bowlerId: "bowler", batterId: "batter" };
  const over = {
    innings: 0,
    teamId: 0,
    over: 1,
    runs: 11,
    wickets: 1,
    balls: 3,
    inOver: 11,
    wktsInOver: 1,
    last: false,
    deliveries: [
      { ...bowl, runs: 1, extra: "wide", wicket: false },
      { ...bowl, runs: 4, extra: null, wicket: false },
      { ...bowl, runs: 6, extra: null, wicket: false },
      { ...bowl, runs: 0, extra: null, wicket: true },
    ],
  };
  const future = {
    ...over,
    innings: 1,
    deliveries: [{ ...bowl, runs: 6, extra: null, wicket: false }],
  };
  const events = turningPoints([over]);
  assert.deepEqual(
    events.map((e) => e.label),
    ["0.3", "0.2", "0.1"],
  );
  assert.deepEqual(
    events.map((e) => (e.ball.wicket ? "W" : e.ball.runs)),
    ["W", 6, 4],
  );
  assert.equal(
    events.some((e) => e.innings === 1),
    false,
  );
  assert.equal(turningPoints([over, future], 1)[0].innings, 1);
  assert.deepEqual(turningPoints([over], 0), []);
  assert.deepEqual(turningPoints([{ ...over, deliveries: undefined }]), []);
});

test("run race only uses revealed overs and compares equal legal balls", async () => {
  const story = await vite.ssrLoadModule("/src/lib/match-story.ts");
  const snap = (innings, balls, runs, wickets = 0) => ({
    innings,
    balls,
    runs,
    wickets,
    teamId: innings,
    over: Math.ceil(balls / 6),
    inOver: 0,
    wktsInOver: 0,
    last: false,
  });
  const first = [snap(0, 6, 12), snap(0, 12, 20, 1)];
  assert.deepEqual(story.revealedInningsTraces(first)[1], [
    { balls: 0, runs: 0, wickets: 0 },
  ]);
  assert.equal(story.comparisonAtSameBalls(first), null);
  const shown = [...first, snap(1, 6, 15, 1)];
  assert.deepEqual(story.comparisonAtSameBalls(shown), {
    balls: 6,
    first: 12,
    chase: 15,
    difference: 3,
  });
  assert.equal(story.revealedInningsTraces(shown)[1].at(-1).runs, 15);
  assert.equal(story.comparisonAtSameBalls([...shown, snap(1, 9, 21)]), null);
});

test("league form uses only supplied revealed league results in oldest to newest order", async () => {
  const { recentLeagueForm } = await vite.ssrLoadModule(
    "/src/lib/match-story.ts",
  );
  const make = (winner, stage = "league", tie = false) => ({
    home: 0,
    away: 1,
    winner,
    stage,
    tie,
  });
  const revealed = [
    make(0),
    make(1),
    make(null, "league", true),
    make(0, "playoff"),
  ];
  assert.deepEqual(recentLeagueForm(revealed, 0), ["W", "L", "T"]);
  assert.deepEqual(recentLeagueForm(revealed, 1, 2), ["W", "T"]);
  assert.deepEqual(recentLeagueForm(revealed, 2), []);
  assert.deepEqual(recentLeagueForm(revealed, 0, 0), []);
});

test("champion journey includes all their matches and counts tied knockouts only once", async () => {
  const story = await vite.ssrLoadModule("/src/lib/match-story.ts");
  const games = [
    { id: "1", home: 0, away: 1, winner: 0, tie: false },
    { id: "2", home: 0, away: 2, winner: 2, tie: false },
    { id: "3", home: 2, away: 1, winner: 1, tie: false },
    { id: "4", home: 1, away: 0, winner: 0, tie: true },
  ];
  const path = story.championshipJourney(games, 0);
  assert.deepEqual(
    path.games.map((m) => m.id),
    ["1", "2", "4"],
  );
  assert.equal(path.won, 1);
  assert.equal(path.lost, 1);
  assert.equal(path.tied, 1);
});

test("match hero figures come from the completed scorecard and support all-round contributions", async () => {
  const story = await vite.ssrLoadModule("/src/lib/match-story.ts");
  const match = {
    potm: "hero",
    innings: [
      {
        batting: [{ playerId: "hero", runs: 54, balls: 30, out: false }],
        bowling: [],
      },
      {
        batting: [],
        bowling: [{ playerId: "hero", wickets: 3, runs: 22, balls: 24 }],
      },
    ],
  };
  assert.deepEqual(story.playerOfMatchFigures(match), {
    batting: { runs: 54, balls: 30, out: false },
    bowling: { wickets: 3, runs: 22, balls: 24 },
  });
  assert.equal(story.playerOfMatchFigures({ ...match, potm: "" }), null);
});

test("awards never credit a zero-ball bowler or zero-wicket batter as all-rounder", () => {
  const stat = (id, runs, wickets, ballsBowled) => ({
    playerId: id,
    teamId: 0,
    runs,
    balls: runs ? 10 : 0,
    fours: 0,
    sixes: 0,
    wickets,
    ballsBowled,
    runsConceded: 0,
    potm: 0,
  });
  const list = [
    stat("batter", 150, 0, 0),
    stat("bowler", 0, 0, 12),
    stat("allrounder", 5, 1, 6),
  ];
  const result = sim.computeAwards(list);
  assert.equal(result.bestBowler, "allrounder");
  assert.equal(result.bestAllRounder, "allrounder");
  const noBowling = sim.computeAwards([list[0]]);
  assert.equal(noBowling.bestBowler, "");
  assert.equal(noBowling.bestAllRounder, "");
});

test("first innings attacks after 12 overs while preserving wickets when seven down", async () => {
  const { autoIntent } = await vite.ssrLoadModule("/src/lib/live.ts");
  assert.equal(autoIntent({ target: null, balls: 71, wickets: 1 }), "rotate");
  assert.equal(autoIntent({ target: null, balls: 72, wickets: 1 }), "attack");
  assert.equal(autoIntent({ target: null, balls: 72, wickets: 7 }), "rotate");
  assert.equal(autoIntent({ target: null, balls: 96, wickets: 7 }), "attack");
});

test("shared ball baseline produces bounded wicket chances and valid scores", async () => {
  const { ballSkills, wicketProbability, baseRunWeights, sampleRuns } =
    await vite.ssrLoadModule("/src/lib/ball-model.ts");
  const skill = ballSkills(players.PLAYERS[0], players.PLAYERS[1], false, true);
  assert.ok(skill.batting >= 0 && skill.batting <= 1);
  assert.ok(skill.bowling >= 0 && skill.bowling <= 1);
  assert.ok(
    wicketProbability(1, 1, skill.batting, skill.bowling, 1, 1, 0.14) >= 0.012,
  );
  assert.ok(
    wicketProbability(1, 1, skill.batting, skill.bowling, 1, 100, 0.14) <= 0.14,
  );
  const weights = baseRunWeights(skill.batting, skill.bowling, 1);
  assert.equal(weights.length, 6);
  assert.ok(weights.every((x) => x > 0));
  assert.equal(
    sampleRuns(weights, () => 0),
    0,
  );
  assert.equal(
    sampleRuns(weights, () => 0.999999),
    6,
  );
});

test("live delivery totals, wides and chase accounting agree with scorecards", async () => {
  const live = await vite.ssrLoadModule("/src/lib/live.ts");
  const ids = (names) =>
    names.map((name) => players.PLAYERS.find((p) => p.name === name).id);
  const xiA = ids([
    "Virat Kohli",
    "Sachin Tendulkar",
    "Rohit Sharma",
    "MS Dhoni",
    "Shubman Gill",
    "Ravindra Jadeja",
    "Hardik Pandya",
    "Jasprit Bumrah",
    "Mohammed Shami",
    "Anil Kumble",
    "Yuvraj Singh",
  ]);
  const xiB = ids([
    "KL Rahul",
    "Rishabh Pant",
    "Yashasvi Jaiswal",
    "Suryakumar Yadav",
    "Shreyas Iyer",
    "Axar Patel",
    "Irfan Pathan",
    "Ravichandran Ashwin",
    "Zaheer Khan",
    "Kuldeep Yadav",
    "Sanju Samson",
  ]);
  const sides = [xiA, xiB].map((xi, id) => ({
    id,
    name: `Side ${id}`,
    xi,
    impact: null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  let wides = 0;
  for (let seed = 0; seed < 30; seed++) {
    let s = live.createLive(
      { id: "F", stage: "final", round: 1, home: 0, away: 1 },
      sides,
      String(seed),
      0,
    );
    s = live.callToss(s, "heads");
    if (s.phase === "decide") s = live.decideToss(s, "bat");
    s = live.simRest(s);
    assert.equal(s.phase, "break");
    s = live.startChase(s);
    s = live.simRest(s);
    const match = live.toMatch(s);
    assert.ok(match);
    for (const inn of match.innings) {
      assert.equal(
        inn.deliveries.reduce((n, d) => n + d.runs, 0),
        inn.runs,
      );
      assert.equal(inn.deliveries.filter((d) => !d.extra).length, inn.balls);
      assert.equal(
        inn.deliveries.filter((d) => d.extra === "wide").length,
        inn.extras,
      );
      assert.equal(
        inn.batting.reduce((n, p) => n + p.runs, 0) + inn.extras,
        inn.runs,
      );
      assert.equal(
        inn.bowling.reduce((n, p) => n + p.runs, 0),
        inn.runs,
      );
      wides += inn.extras;
    }
  }
  assert.ok(wides > 0);
});

test("duel season starts at a direct final with shorter final preparation", async () => {
  const { createSeason, nextFixture, recordMatch } =
    await vite.ssrLoadModule("/src/lib/season.ts");
  const prep = await vite.ssrLoadModule("/src/lib/final-prep.ts");
  const sides = [0, 1].map((id) => ({
    id,
    name: `Team ${id}`,
    xi: [],
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  let season = createSeason(sides, "direct-final", "classic", true);
  assert.equal(season.format, "final-only");
  assert.equal(season.fixtures.length, 1);
  assert.equal(nextFixture(season).stage, "final");
  const chosenFinalOnly = createSeason(sides, "chosen-final", "final-only", false);
  assert.equal(chosenFinalOnly.format, "final-only");
  assert.equal(chosenFinalOnly.fixtures.length, 1);
  season = prep.startFinalPrep(season, 1000);
  assert.equal(prep.finalCanStart(season, 20999), false);
  assert.equal(prep.finalCanStart(season, 21000), true);
  const inn = (id) => ({
    teamId: id,
    runs: 120,
    wickets: 3,
    balls: 120,
    batting: [],
    bowling: [],
  });
  const result = {
    id: "FINAL",
    stage: "final",
    round: 1,
    home: 0,
    away: 1,
    innings: [inn(0), inn(1)],
    winner: null,
    tie: true,
    result: "Match tied",
    potm: "",
  };
  const done = recordMatch(season, result);
  assert.equal(done.matches.length, 1);
  assert.equal(done.fixtures.length, 1);
  assert.ok([0, 1].includes(done.champion));
  assert.match(done.matches[0].result, /tiebreak draw/);
  assert.equal(nextFixture(done), null);
});

test("face lookup retries transient HTTP failures instead of caching them", async () => {
  const oldFetch = globalThis.fetch,
    oldStorage = globalThis.localStorage;
  let calls = 0;
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
  };
  try {
    const faces = await vite.ssrLoadModule("/src/lib/faces.ts");
    globalThis.fetch = async () => {
      calls++;
      return calls === 1
        ? { ok: false, status: 503 }
        : {
            ok: true,
            json: async () => ({
              query: {
                pages: {
                  1: {
                    title: "Retry Person (cricketer)",
                    description: "Cricketer",
                    thumbnail: {
                      source: "https://upload.wikimedia.org/portrait.jpg",
                    },
                  },
                },
              },
            }),
          };
    };
    assert.equal(await faces.faceUrl("Retry Person"), null);
    assert.equal(
      await faces.faceUrl("Retry Person"),
      "https://upload.wikimedia.org/portrait.jpg",
    );
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldStorage;
  }
});

test("host sessions expire after a week and are cleared after results", async () => {
  const old = globalThis.localStorage,
    store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  try {
    const storage = await vite.ssrLoadModule("/src/lib/storage.ts");
    const session = {
      code: "ABCD",
      team: 0,
      name: "Host",
      opts: { teams: [{}, {}] },
      state: null,
      seats: [],
    };
    storage.saveRoomSession(session);
    assert.ok(storage.loadRoomSession());
    storage.saveRoomSession({ ...session, code: "123456" });
    assert.equal(storage.loadRoomSession()?.code, "123456");
    storage.saveRoomSession({ ...session, code: "12345678" });
    assert.equal(storage.loadRoomSession()?.code, "12345678");
    storage.saveRoomSession(session);
    const data = JSON.parse(store.get("ipl-auction-room-v1"));
    data.savedAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
    store.set("ipl-auction-room-v1", JSON.stringify(data));
    assert.equal(storage.loadRoomSession(), null);
    assert.equal(store.size, 0);
    storage.saveRoomSession({ ...session, state: { phase: "results" } });
    assert.equal(storage.loadRoomSession(), null);
  } finally {
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  }
});

test("franchise selection can replace any non-host slot without duplicates", async () => {
  const { pinTeam, replaceTeam } = await vite.ssrLoadModule(
    "/src/lib/team-selection.ts",
  );
  const pinned = pinTeam([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 9);
  assert.equal(pinned[0], 9);
  const swapped = replaceTeam(pinned, 2, 1, 7);
  assert.deepEqual(swapped.slice(0, 2), [9, 7]);
  assert.equal(new Set(swapped).size, 10);
  assert.equal(replaceTeam(swapped, 2, 0, 1), swapped);
  assert.equal(replaceTeam(swapped, 2, 1, 9), swapped);
  assert.equal(replaceTeam(swapped, 2, 1, 42), swapped);
});

test("cartoon treatment preserves alpha, has deterministic soft color and inks strong edges", async () => {
  const { cartoonPixels } = await vite.ssrLoadModule("/src/lib/cartoon.ts");
  const pixel = new Uint8ClampedArray([100, 120, 140, 127]);
  const original = pixel.slice();
  const output = cartoonPixels(pixel, 1, 1);
  assert.deepEqual(pixel, original);
  assert.equal(output[3], 127);
  assert.notDeepEqual(output, pixel);
  assert.deepEqual(cartoonPixels(pixel, 1, 1), output);
  const edges = new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255,
  ]);
  const ink = cartoonPixels(edges, 3, 1);
  assert.ok(ink[4] < 255);
  assert.equal(ink[7], 255);
  assert.throws(() => cartoonPixels(pixel, 2, 2), /Invalid/);
});

test("all franchises stay selectable while the host chooses the requested team count", async () => {
  const { pinTeam, toggleTeam } = await vite.ssrLoadModule(
    "/src/lib/team-selection.ts",
  );
  let order = pinTeam([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 6),
    activeCount = 5;
  let next = toggleTeam(order, activeCount, 5, 1);
  order = next.order;
  activeCount = next.activeCount;
  assert.equal(activeCount, 4);
  next = toggleTeam(order, activeCount, 5, 9);
  order = next.order;
  activeCount = next.activeCount;
  assert.deepEqual(order.slice(0, 5), [6, 0, 2, 3, 9]);
  assert.equal(new Set(order).size, 10);
  assert.equal(toggleTeam(order, 5, 5, 8), null);
  assert.equal(toggleTeam(order, 5, 5, 6), null);
  next = toggleTeam(order, 5, 5, 9);
  assert.equal(next.activeCount, 4);
  next = toggleTeam(next.order, 4, 5, 1);
  assert.ok(next.order.slice(0, 5).includes(1));
});

test("friends can select any untaken franchise, replace only free slots and reconnect", async () => {
  const { EventEmitter } = await import("node:events");
  const { createHost, joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  const { TEAM_PRESETS } = await vite.ssrLoadModule("/src/data/teams.ts");
  const peers = new Map();
  let sequence = 0;
  class Link extends EventEmitter {
    constructor(peer) {
      super();
      this.peer = peer;
      this.open = false;
    }
    send(data) {
      queueMicrotask(() => this.other.emit("data", data));
    }
    close() {
      if (!this.open) return;
      this.open = this.other.open = false;
      this.emit("close");
      this.other.emit("close");
    }
  }
  class Peer extends EventEmitter {
    constructor(id) {
      super();
      this.id = id || `g${++sequence}`;
      peers.set(this.id, this);
      queueMicrotask(() => this.emit("open", this.id));
    }
    connect(id) {
      const a = new Link(id),
        b = new Link(this.id);
      a.other = b;
      b.other = a;
      queueMicrotask(() => {
        peers.get(id).emit("connection", b);
        a.open = b.open = true;
        b.emit("open");
        a.emit("open");
      });
      return a;
    }
    destroy() {
      peers.delete(this.id);
    }
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  let hostLobby,
    changes = [];
  const room = await createHost(
    [0, 5, 9].map((i) => ({
      name: TEAM_PRESETS[i].name,
      color: TEAM_PRESETS[i].color,
      preset: i,
    })),
    {
      hostTeam: 0,
      hostName: "Host",
      onLobby: (l) => (hostLobby = l),
      onState: () => {},
      onError: (e) => assert.fail(e),
      onFranchiseChange: (seat, preset) => changes.push([seat, preset]),
    },
    undefined,
    (id) => new Peer(id),
  );
  let firstLobby,
    secondLobby,
    denials = [];
  const handlers = (onLobby) => ({
    onLobby,
    onState: () => {},
    onError: (e) => assert.fail(e),
    onDeny: (e) => denials.push(e),
    onClose: () => {},
  });
  const first = joinRoom(
    room.code,
    "One",
    handlers((l) => (firstLobby = l)),
    () => new Peer(),
  );
  const second = joinRoom(
    room.code,
    "Two",
    handlers((l) => (secondLobby = l)),
    () => new Peer(),
  );
  await tick();
  first.pickFranchise(8);
  await tick();
  assert.equal(firstLobby.me, 1);
  assert.equal(hostLobby.teams[1].name, TEAM_PRESETS[8].name);
  assert.deepEqual(changes, [[1, 8]]);
  second.pickFranchise(8);
  await tick();
  assert.match(denials.at(-1), /already picked/i);
  assert.equal(secondLobby.me, null);
  second.pickFranchise(0);
  await tick();
  assert.match(denials.at(-1), /already picked/i);
  second.pickFranchise(9);
  await tick();
  assert.equal(secondLobby.me, 2);
  assert.equal(hostLobby.teams.length, 3);
  first.pickFranchise(7);
  await tick();
  assert.equal(firstLobby.me, 1);
  assert.equal(hostLobby.teams[1].name, TEAM_PRESETS[7].name);
  assert.equal(secondLobby.me, 2);
  assert.equal(hostLobby.teams[0].name, TEAM_PRESETS[0].name);
  first.leave();
  await tick();
  let rejoinedLobby;
  const again = joinRoom(
    room.code,
    "One",
    handlers((l) => (rejoinedLobby = l)),
    () => new Peer(),
  );
  await tick();
  assert.equal(rejoinedLobby.me, 1);
  assert.equal(rejoinedLobby.teams[1].preset, 7);
  again.leave();
  second.leave();
  room.close();

  // New slot-based lobby: the host keeps their chosen franchise, while a guest
  // must choose before claiming a manager slot; the host draw locks random fills.
  let stagedLobby;
  const staged = await createHost(
    [
      { name: TEAM_PRESETS[0].name, color: TEAM_PRESETS[0].color, preset: 0 },
      { name: "", color: "#718096" },
      { name: "", color: "#718096" },
    ],
    { hostTeam: 0, hostName: "Host", onLobby: (l) => (stagedLobby = l), onState: () => {}, onError: (e) => assert.fail(e) },
    undefined,
    (id) => new Peer(id),
  );
  let stagedGuestLobby, stagedDenials = [];
  const stagedGuest = joinRoom(staged.code, "Picker", handlers((l) => (stagedGuestLobby = l)), () => new Peer());
  await tick();
  assert.equal(stagedGuestLobby.me, null, "guest has no slot before choosing a franchise");
  stagedGuest.pickFranchise(1);
  await tick();
  assert.equal(stagedGuestLobby.me, 1);
  assert.equal(stagedLobby.teams[1].preset, 1);
  const lateGuest = joinRoom(staged.code, "Late", { ...handlers((l) => {}), onDeny: (m) => stagedDenials.push(m) }, () => new Peer());
  await tick();
  lateGuest.pickFranchise(1);
  await tick();
  assert.match(stagedDenials.at(-1), /already picked/i);
  assert.equal(staged.drawTeams([{ slot: 2, preset: 2 }], [2,3,4,5,6,7,8,9], Date.now()), true);
  assert.equal(stagedLobby.draw.assignments[0].preset, 2);
  assert.equal(stagedLobby.teams[2].preset, 2);
  stagedGuest.pickFranchise(2);
  await tick();
  assert.match(denials.at(-1), /draw has started/i);
  lateGuest.leave(); stagedGuest.leave(); staged.close();
});

test("guest lineups merge per seat and reject invalid or altered roster data", async () => {
  const { applyLineupGuestAction } =
    await vite.ssrLoadModule("/src/lib/room.ts");
  const { pickLineup } = await vite.ssrLoadModule("/src/lib/squad.ts");
  let base = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  while (base.phase === "auction") base = auction.skipSet(base);
  assert.equal(base.phase, "squads");
  const a = pickLineup(base.squads[0]),
    b = pickLineup(base.squads[1]);
  const proposal = {
    ...base,
    lineups: [a, null],
    bid: 999,
    bidder: 1,
    log: ["forged"],
  };
  const next = applyLineupGuestAction(base, 0, proposal);
  assert.deepEqual(next.lineups[0], a);
  assert.equal(next.bid, base.bid);
  assert.equal(next.bidder, base.bidder);
  assert.deepEqual(next.log, base.log);
  const merged = applyLineupGuestAction(next, 1, {
    ...base,
    lineups: [null, b],
  });
  assert.deepEqual(merged.lineups, [a, b]);
  const invalid = (lineup) => ({ ...base, lineups: [lineup, null] });
  assert.equal(
    applyLineupGuestAction(
      base,
      0,
      invalid({ ...a, xi: [...a.xi.slice(0, 10), a.xi[0]] }),
    ),
    base,
  );
  assert.equal(
    applyLineupGuestAction(base, 0, invalid({ ...a, impact: a.xi[0] })),
    base,
  );
  assert.equal(
    applyLineupGuestAction(base, 0, invalid({ ...a, impact: null })),
    base,
  );
  assert.equal(
    applyLineupGuestAction(
      base,
      0,
      invalid({ ...a, xi: [...a.xi.slice(0, 10), "not-a-player"] }),
    ),
    base,
  );
  assert.equal(
    applyLineupGuestAction({ ...base, roomPausedAt: 123 }, 0, proposal)
      .lineups[0],
    null,
  );
});

test("host outage freezes authoritative clocks and restores remaining time in every mode", async () => {
  const { pauseRoomForOutage, resumeRoomAfterOutage } =
    await vite.ssrLoadModule("/src/lib/room-pause.ts");
  const clock = await vite.ssrLoadModule("/src/lib/auction-clock.ts");
  const duel = await vite.ssrLoadModule("/src/lib/duel.ts");
  const draft = await vite.ssrLoadModule("/src/lib/draft.ts");
  const options = {
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  };
  let state = auction.createGame(options);
  state = {
    ...state,
    openClock: { deadlineMs: 11000, remainingMs: 10000 },
    sealedClock: { lotIndex: 0, deadlineMs: 12000 },
    duelDeadlineMs: 13000,
    duelNextMs: 14000,
    season: { finalPrep: { fixtureId: "FINAL", deadlineMs: 15000 } },
  };
  const paused = pauseRoomForOutage(state, 4000);
  assert.equal(paused.roomPausedAt, 4000);
  assert.equal(pauseRoomForOutage(paused, 5000), paused);
  assert.equal(clock.openClockRemaining(paused, 20000), 7000);
  assert.equal(clock.openClockExpired(paused, 20000), false);
  assert.equal(
    auction.placeOpenTotal(paused, 0, auction.currentLot(paused).basePrice),
    paused,
  );
  assert.equal(auction.passLot(paused, 0), paused);
  const resumed = resumeRoomAfterOutage(paused, 14000);
  assert.equal(resumed.roomPausedAt, undefined);
  assert.equal(resumed.openClock.deadlineMs, 21000);
  assert.equal(resumed.sealedClock.deadlineMs, 22000);
  assert.equal(resumed.duelDeadlineMs, 23000);
  assert.equal(resumed.duelNextMs, 24000);
  assert.equal(resumed.season.finalPrep.deadlineMs, 25000);
  assert.equal(clock.openClockRemaining(resumed, 14000), 7000);
  assert.equal(resumeRoomAfterOutage(resumed, 15000), resumed);
  const manual = {
    ...state,
    openClock: { deadlineMs: null, remainingMs: 3000 },
  };
  assert.equal(
    resumeRoomAfterOutage(pauseRoomForOutage(manual, 4000), 14000).openClock
      .deadlineMs,
    null,
  );
  const guest = clock.guestClockSnapshot(paused, 4000, 100000);
  assert.equal(guest.roomPausedAt, 100000);
  assert.equal(clock.openClockRemaining(guest, 110000), 7000);
  let sealed = auction.createGame({ ...options, mode: "sealed" });
  sealed = pauseRoomForOutage(sealed, 4000);
  assert.equal(auction.submitSealed(sealed, 0, 3), sealed);
  assert.match(auction.sealedBidBlockReason(sealed, 0), /reconnecting/i);
  let d = auction.createGame({ ...options, mode: "duel", duelSeconds: 30 });
  d = pauseRoomForOutage(d, Date.now());
  assert.equal(duel.duelBid(d, 0, duel.duelCards(d)[0], 2), d);
  let choice = auction.createGame({
    ...options,
    mode: "draft",
    pool: "goated",
  });
  choice = pauseRoomForOutage(choice, Date.now());
  assert.equal(
    draft.draftChoose(
      choice,
      draft.draftTurn(choice),
      draft.draftCards(choice)[0],
    ),
    choice,
  );
});

test("open clock pauses, resets on action and translates the host deadline for guests", async () => {
  const clock = await vite.ssrLoadModule("/src/lib/auction-clock.ts");
  let state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "mixed",
    bidTimer: 30,
  });
  state.openClock = clock.newOpenClock(30, 1000);
  const paused = clock.setOpenClockPaused(state, true, 6000);
  assert.equal(clock.openClockRemaining(paused, 100000), 25000);
  const resumed = clock.setOpenClockPaused(paused, false, 100000);
  assert.equal(resumed.openClock.deadlineMs, 125000);
  let sealedState = auction.createGame({ teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15, mode: "sealed", showRatings: true, pool: "mixed", bidTimer: 30 });
  sealedState.sealedClock = { lotIndex: sealedState.lotIndex, deadlineMs: 31000 };
  const sealedPaused = clock.setSealedClockPaused(sealedState, true, 11000);
  assert.deepEqual(sealedPaused.sealedClock, { lotIndex: sealedState.lotIndex, deadlineMs: null, remainingMs: 20000 });
  assert.equal(clock.setSealedClockPaused(sealedPaused, false, 90000).sealedClock.deadlineMs, 110000);
  const guest = clock.guestClockSnapshot(resumed, 100000, 500000);
  assert.equal(clock.openClockRemaining(guest, 500000), 25000);
  const sealed = clock.guestClockSnapshot(
    { ...resumed, sealedClock: { lotIndex: 3, deadlineMs: 115000 } },
    100000,
    500000,
  );
  assert.deepEqual(sealed.sealedClock, { lotIndex: 3, deadlineMs: 515000 });
  const fresh = { ...state, openClock: clock.newOpenClock(30) };
  const passed = auction.passLot(fresh, 0);
  assert.ok(passed.openClock.deadlineMs >= fresh.openClock.deadlineMs);
  const pausedFresh = clock.setOpenClockPaused(fresh, true);
  const bid = auction.placeOpenTotal(
    pausedFresh,
    0,
    auction.currentLot(pausedFresh).basePrice,
  );
  assert.equal(bid.openClock.deadlineMs, null);
  assert.equal(bid.openClock.remainingMs, 30000);
});

test("tournament formats schedule finals and the IPL playoff bracket correctly", async () => {
  const seasonLib = await vite.ssrLoadModule("/src/lib/season.ts");
  const all = Array.from({ length: 4 }, (_, id) => ({
    id,
    name: `Team ${id}`,
    xi: players.PLAYERS.slice(id * 11, id * 11 + 11).map((p) => p.id),
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  for (const [format, leagueCount, count] of [
    ["classic", 12, 13],
    ["quick", 6, 7],
    ["playoffs", 12, 16],
  ]) {
    let season = seasonLib.createSeason(all, "format-test", format);
    assert.equal(season.fixtures.length, leagueCount);
    while (seasonLib.nextFixture(season)) {
      const fixture = seasonLib.nextFixture(season);
      season = seasonLib.recordMatch(
        season,
        sim.simulateMatch(all, fixture, season.seed),
      );
      assert.ok(season.matches.length <= count);
    }
    assert.equal(season.matches.length, count);
    assert.ok(season.champion >= 0);
    assert.notEqual(season.champion, season.runnerUp);
    assert.equal(
      season.table.reduce((sum, row) => sum + row.played, 0),
      leagueCount * 2,
    );
    if (format === "playoffs") {
      const find = (id) => season.matches.find((m) => m.id === id);
      const q1 = find("Q1"),
        elim = find("ELIM"),
        q2 = find("Q2"),
        final = find("FINAL");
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
  assert.equal(
    seasonLib.createSeason(all.slice(0, 2), "test", "playoffs").format,
    "classic",
  );
});

test("tied playoff advances the higher league seed", async () => {
  const { createSeason, nextFixture, recordMatch } =
    await vite.ssrLoadModule("/src/lib/season.ts");
  const sides = Array.from({ length: 4 }, (_, id) => ({
    id,
    name: `Team ${id}`,
    xi: players.PLAYERS.slice(id * 11, id * 11 + 11).map((p) => p.id),
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  let season = createSeason(sides, "tied-playoff", "playoffs");
  while (nextFixture(season).stage === "league")
    season = recordMatch(
      season,
      sim.simulateMatch(sides, nextFixture(season), season.seed),
    );
  const fixture = nextFixture(season);
  const match = sim.simulateMatch(sides, fixture, season.seed);
  season = recordMatch(season, { ...match, tie: true, winner: null });
  assert.equal(season.matches.at(-1).winner, season.table[0].teamId);
  assert.match(season.matches.at(-1).result, /league position/);
});

test("stadium events contain only revealed overs and distinguish innings and wides", async () => {
  const { recentMatchEvents } = await vite.ssrLoadModule(
    "/src/lib/match-events.ts",
  );
  const delivery = (runs, extra = null, wicket = false) => ({
    batterId: "a",
    bowlerId: "b",
    runs,
    extra,
    wicket,
  });
  const over = (innings, deliveries) => ({
    innings,
    teamId: innings,
    over: 1,
    runs: 5,
    wickets: 0,
    balls: 2,
    inOver: 5,
    wktsInOver: 0,
    last: false,
    deliveries,
  });
  const first = over(0, [delivery(0), delivery(1, "wide"), delivery(4)]);
  const second = over(1, [delivery(6)]);
  const revealed = recentMatchEvents([first]);
  assert.deepEqual(
    revealed.map((e) => e.label),
    ["1st · 0.2", "1st · 0.1 wd", "1st · 0.1"],
  );
  assert.deepEqual(
    revealed.map((e) => e.outcome),
    ["FOUR!", "Wide ball", "Dot ball"],
  );
  assert.equal(recentMatchEvents([first, second])[0].label, "2nd · 0.1");
  const legacy = recentMatchEvents([{ ...first, deliveries: undefined }]);
  assert.equal(legacy[0].detail, null);
  assert.equal(legacy[0].label, "1st · 1 ov");
});

test("GOATED 60 contains exactly 60 unique players and builds five playable squads", () => {
  const pool = players.playersForPool("goated");
  assert.equal(pool.length, 60);
  assert.equal(new Set(pool.map((p) => p.id)).size, 60);
  assert.equal(pool.filter((p) => p.country === "India").length, 40);
  assert.equal(pool.find((p) => p.name === "Virat Kohli").t20, 100);
  const opts = {
    teams: Array.from({ length: 5 }, (_, i) => teams.emptyTeam(i)),
    purse: 120,
    maxSquad: 15,
    mode: "open",
    showRatings: true,
    pool: "goated",
    bidTimer: 10,
  };
  assert.throws(
    () =>
      auction.createGame({
        ...opts,
        teams: [...opts.teams, teams.emptyTeam(5)],
      }),
    /2–5 teams/,
  );
  let state = auction.createGame(opts);
  assert.equal(state.maxSquad, 12);
  assert.equal(state.lots.length, 60);
  while (state.phase === "auction") state = auction.skipSet(state);
  assert.equal(new Set(state.squads.flat()).size, 60);
  for (const ids of state.squads) {
    const stats = squad.squadStats(ids),
      lineup = squad.pickLineup(ids);
    assert.equal(stats.size, 12);
    assert.equal(stats.indian, 8);
    assert.ok(stats.keepers >= 1 && stats.bowling >= 5);
    assert.equal(lineup.xi.length, 11);
    assert.ok(lineup.impact);
    assert.equal(squad.xiReport(lineup.xi).warnings.length, 0);
  }
});

test("sealed GOATED skip auto-fill never exceeds 12 players or double-counts pool history", () => {
  let state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)], purse: 120, maxSquad: 15,
    mode: "sealed", showRatings: true, pool: "goated", bidTimer: 10,
    tournamentFormat: "quick",
  });
  while (state.phase === "auction") state = auction.skipSet(state);
  assert.deepEqual(state.squads.map((ids) => ids.length), [12, 12]);
  assert.ok(state.squads.every((ids) => ids.length <= state.maxSquad));
  assert.equal(state.history.length, 60);
  assert.equal(new Set(state.history.map((entry) => entry.playerId)).size, 60);
  assert.equal(state.history.filter((entry) => entry.auto).length, 24);
  assert.ok(state.purses.every((purse) => purse >= 0));
});

test("auction roster groups every player once by role and bowling style", async () => {
  const { squadGroup, SQUAD_GROUPS } = await vite.ssrLoadModule(
    "/src/lib/squad-groups.ts",
  );
  const find = (name) => players.PLAYERS.find((p) => p.name === name);
  assert.equal(squadGroup(find("Virat Kohli")), "bat");
  assert.equal(squadGroup(find("MS Dhoni")), "wk");
  assert.equal(squadGroup(find("Ravindra Jadeja")), "all");
  assert.equal(squadGroup(find("Jasprit Bumrah")), "pace");
  assert.equal(squadGroup(find("Ravichandran Ashwin")), "spin");
  assert.equal(SQUAD_GROUPS.length, 5);
});

test("GOATED auction allocations and auto-fill keep five XIs legal across mixed sales", () => {
  let random = 1;
  const next = () => {
    random = (random * 1664525 + 1013904223) >>> 0;
    return random / 4294967296;
  };
  for (let run = 0; run < 50; run++) {
    let state = auction.createGame({
      teams: Array.from({ length: 5 }, (_, i) => teams.emptyTeam(i)),
      purse: 120,
      maxSquad: 12,
      mode: "open",
      showRatings: true,
      pool: "goated",
      bidTimer: 120,
    });
    while (state.phase === "auction") {
      const lot = auction.currentLot(state);
      const options = state.teams
        .map((_, i) => i)
        .filter((i) => auction.canOpenBid(state, i, 0.5));
      if (options.length && next() > 0.15) {
        state = auction.placeOpenTotal(
          state,
          options[Math.floor(next() * options.length)],
          lot.basePrice,
        );
        state = auction.sellLot(state);
      } else state = auction.unsoldLot(state);
    }
    assert.equal(
      new Set(state.squads.flat()).size,
      60,
      `duplicate or incomplete squad in run ${run}`,
    );
    for (const ids of state.squads) {
      const stats = squad.squadStats(ids),
        lineup = squad.pickLineup(ids);
      assert.equal(stats.size, 12, `squad size in run ${run}`);
      assert.ok(
        stats.indian >= 8 && stats.keepers >= 1 && stats.bowling >= 5,
        `roles in run ${run}`,
      );
      assert.equal(lineup.xi.length, 11);
      assert.ok(lineup.impact);
      assert.deepEqual(squad.xiReport(lineup.xi).warnings, []);
    }
  }
});

test("automatic batting order puts batters and keepers above all-rounders and bowlers", () => {
  const names = [
    "Jasprit Bumrah",
    "Ravindra Jadeja",
    "Sachin Tendulkar",
    "MS Dhoni",
    "Yuvraj Singh",
    "Anil Kumble",
    "Virat Kohli",
  ];
  const ids = names.map(
    (name) => players.PLAYERS.find((p) => p.name === name).id,
  );
  const copy = [...ids],
    arranged = squad.autoBattingOrder(ids);
  assert.deepEqual(ids, copy);
  assert.equal(new Set(arranged).size, ids.length);
  const ranks = arranged.map((id) => {
    const r = players.playerById(id).role;
    return r === "Bowler" ? 2 : r === "All-rounder" ? 1 : 0;
  });
  assert.deepEqual(ranks, [...ranks].sort());
  assert.equal(
    arranged[0],
    players.PLAYERS.find((p) => p.name === "Virat Kohli").id,
  );
  assert.ok(
    arranged.slice(-2).every((id) => players.playerById(id).role === "Bowler"),
  );
});

test("final preparation starts once, locks the final for 20 seconds and validates order changes", async () => {
  const prep = await vite.ssrLoadModule("/src/lib/final-prep.ts");
  const seasonLib = await vite.ssrLoadModule("/src/lib/season.ts");
  const clocks = await vite.ssrLoadModule("/src/lib/auction-clock.ts");
  let state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1), teams.emptyTeam(2)],
    purse: 120,
    maxSquad: 15,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  while (state.phase === "auction") state = auction.skipSet(state);
  state.lineups = state.squads.map(squad.pickLineup);
  const sides = state.teams.map((t, id) => ({
    id,
    name: t.name,
    ...state.lineups[id],
    city: t.city,
    venue: t.venue,
    pitch: t.pitch,
  }));
  let season = seasonLib.createSeason(sides, "final-prep-check", "quick");
  assert.equal(prep.startFinalPrep(season, 1000), season);
  while (seasonLib.nextFixture(season)?.stage === "league") {
    const fixture = seasonLib.nextFixture(season);
    season = seasonLib.recordMatch(
      season,
      sim.simulateMatch(sides, fixture, season.seed),
    );
  }
  const final = seasonLib.nextFixture(season);
  assert.equal(final.stage, "final");
  assert.equal(prep.finalCanStart(season, 1000), false);
  season = prep.startFinalPrep(season, 1000);
  assert.equal(season.finalPrep.deadlineMs, 21000);
  assert.equal(prep.startFinalPrep(season, 2000), season);
  assert.equal(prep.finalCanStart(season, 20999), false);
  assert.equal(prep.finalCanStart(season, 21000), true);
  state = { ...state, phase: "season", season };
  const team = final.home,
    original = season.teams[team].xi,
    order = [...original].reverse();
  const changed = prep.applyFinalOrder(state, team, order, 3000);
  assert.deepEqual(changed.season.teams[team].xi, order);
  assert.deepEqual(changed.lineups[team].xi, order);
  assert.deepEqual(state.season.teams[team].xi, original);
  assert.equal(
    prep.applyFinalOrder(state, team, [...order.slice(0, 10), order[0]], 3000),
    state,
  );
  assert.equal(prep.applyFinalOrder(state, team, order, 21000), state);
  const pausedFinal = { ...state, roomPausedAt: 2000 };
  assert.equal(
    prep.applyFinalOrder(pausedFinal, team, order, 3000),
    pausedFinal,
  );
  const eliminated = [0, 1, 2].find(
    (i) => i !== final.home && i !== final.away,
  );
  assert.equal(
    prep.applyFinalOrder(
      state,
      eliminated,
      state.season.teams[eliminated].xi.slice().reverse(),
      3000,
    ),
    state,
  );
  const translated = clocks.guestClockSnapshot(state, 1000, 9000);
  assert.equal(translated.season.finalPrep.deadlineMs, 29000);
});

test("cinema shows every recorded wicket and boundary with varied deterministic paths", async () => {
  const cinema = await vite.ssrLoadModule("/src/lib/cinematic.ts");
  const ball = (runs, wicket = false, extra = null) => ({
    batterId: "virat",
    bowlerId: "bumrah",
    runs,
    wicket,
    extra,
  });
  const snap = {
    innings: 0,
    teamId: 0,
    over: 5,
    runs: 20,
    wickets: 1,
    balls: 30,
    inOver: 11,
    wktsInOver: 1,
    last: false,
    deliveries: [
      ball(0),
      ball(4),
      ball(1, false, "wide"),
      ball(6),
      ball(0, true),
      ball(1),
    ],
  };
  const highlights = cinema.overHighlights(snap);
  assert.deepEqual(
    highlights.map((h) => h.index),
    [1, 3, 4],
  );
  assert.deepEqual(
    highlights.map((h) => (h.ball.wicket ? "wicket" : h.ball.runs)),
    [4, 6, "wicket"],
  );
  assert.ok(
    cinema.cinemaOverDuration(snap) >= 3 * cinema.HIGHLIGHT_DURATION_MS,
  );
  assert.equal(
    cinema.overHighlights({ ...snap, deliveries: undefined }).length,
    0,
  );
  assert.equal(
    cinema.overHighlights({ ...snap, deliveries: [ball(0), ball(2)] }).length,
    0,
  );
  const paths = Array.from({ length: 30 }, (_, i) =>
    JSON.stringify(cinema.shotDirection({ ...snap, over: i + 1 }, ball(4), 1)),
  );
  assert.ok(new Set(paths).size >= 4);
  assert.deepEqual(
    cinema.shotDirection(snap, snap.deliveries[1], 1),
    cinema.shotDirection(snap, snap.deliveries[1], 1),
  );
});

test("proper bowlers are selected ahead of keepers and impact does not break team rules", () => {
  const find = (name) => players.PLAYERS.find((p) => p.name === name);
  const named = [
    "Virat Kohli",
    "Sachin Tendulkar",
    "Rohit Sharma",
    "MS Dhoni",
    "Ravindra Jadeja",
    "Hardik Pandya",
    "Jasprit Bumrah",
    "Mohammed Shami",
    "Anil Kumble",
    "Rishabh Pant",
    "Yuvraj Singh",
  ];
  const fielders = named.map(find);
  const attack = squad.selectBowlingAttack(fielders);
  assert.ok(attack.length >= 5 && attack.length <= 6);
  assert.ok(attack.every(squad.isBowlingOption));
  assert.ok(!attack.some((p) => p.role === "Wicketkeeper"));
  const xi = fielders.map((p) => p.id);
  const team = {
    id: 0,
    name: "Test",
    xi,
    impact: find("KL Rahul").id,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  };
  const updated = sim.effectiveXI(team).map(players.playerById);
  assert.equal(updated.length, 11);
  assert.ok(updated.some((p) => p.role === "Wicketkeeper"));
  assert.ok(updated.filter(squad.isBowlingOption).length >= 5);
  assert.equal(new Set(updated.map((p) => p.id)).size, 11);
});

test("legal five-bowler XIs complete innings without keepers bowling or consecutive overs", () => {
  const getIds = (names) =>
    names.map((name) => players.PLAYERS.find((p) => p.name === name).id);
  const xiA = getIds([
    "Virat Kohli",
    "Sachin Tendulkar",
    "Rohit Sharma",
    "MS Dhoni",
    "Shubman Gill",
    "Ravindra Jadeja",
    "Hardik Pandya",
    "Jasprit Bumrah",
    "Mohammed Shami",
    "Anil Kumble",
    "Yuvraj Singh",
  ]);
  const xiB = getIds([
    "KL Rahul",
    "Rishabh Pant",
    "Yashasvi Jaiswal",
    "Suryakumar Yadav",
    "Shreyas Iyer",
    "Axar Patel",
    "Irfan Pathan",
    "Ravichandran Ashwin",
    "Zaheer Khan",
    "Kuldeep Yadav",
    "Sanju Samson",
  ]);
  const sides = [xiA, xiB].map((xi, id) => ({
    id,
    name: `Team ${id}`,
    xi,
    impact: null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  for (let seed = 0; seed < 250; seed++) {
    const match = sim.simulateMatch(
      sides,
      { id: "bowling-test", stage: "league", round: 1, home: 0, away: 1 },
      String(seed),
    );
    for (const [idx, inn] of match.innings.entries()) {
      assert.ok(
        inn.bowling.every(
          (row) =>
            squad.isBowlingOption(players.playerById(row.playerId)) &&
            row.balls <= 24,
        ),
      );
      if (inn.wickets < 10 && !(idx === 1 && inn.runs > match.innings[0].runs))
        assert.equal(inn.balls, 120, `short innings for seed ${seed}`);
      const overs = [];
      let legal = 0;
      for (const d of inn.deliveries) {
        if (!d.extra && legal % 6 === 0) overs.push(d.bowlerId);
        if (!d.extra) legal++;
      }
      for (let i = 1; i < overs.length; i++)
        assert.notEqual(overs[i], overs[i - 1]);
    }
  }
});

test("match pulse is based only on the last three revealed overs", async () => {
  const { recentMomentum } = await vite.ssrLoadModule(
    "/src/lib/matchcentre.ts",
  );
  const flow = [
    { inOver: 99, wktsInOver: 0 },
    { inOver: 2, wktsInOver: 1 },
    { inOver: 3, wktsInOver: 1 },
    { inOver: 4, wktsInOver: 0 },
  ];
  assert.deepEqual(recentMomentum(flow), {
    runs: 9,
    wickets: 2,
    overs: 3,
    label: "WICKETS TUMBLING",
  });
  assert.equal(
    recentMomentum([{ inOver: 12, wktsInOver: 0 }]).label,
    "BOUNDARY SURGE",
  );
});

test("live simulation chooses bowling options for a legal XI", async () => {
  const live = await vite.ssrLoadModule("/src/lib/live.ts");
  const toIds = (names) =>
    names.map((name) => players.PLAYERS.find((p) => p.name === name).id);
  const xi = toIds([
    "Virat Kohli",
    "Sachin Tendulkar",
    "Rohit Sharma",
    "MS Dhoni",
    "Shubman Gill",
    "Ravindra Jadeja",
    "Hardik Pandya",
    "Jasprit Bumrah",
    "Mohammed Shami",
    "Anil Kumble",
    "Yuvraj Singh",
  ]);
  const sides = [0, 1].map((id) => ({
    id,
    name: `Team ${id}`,
    xi,
    impact: null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  let state = live.createLive(
    { id: "live-bowling", stage: "league", round: 1, home: 0, away: 1 },
    sides,
    "live-test",
    0,
  );
  state = live.callToss(state, "heads");
  if (state.phase === "decide") state = live.decideToss(state, "bat");
  assert.equal(state.phase, "play");
  assert.ok(state.attack.length >= 5);
  assert.ok(
    state.attack.every((id) => squad.isBowlingOption(players.playerById(id))),
  );
  assert.ok(live.availableBowlers(state).every(squad.isBowlingOption));
});

test("duel collision awards each team one card for its own bid and hides bids from guests", async () => {
  const duel = await vite.ssrLoadModule("/src/lib/duel.ts");
  const room = await vite.ssrLoadModule("/src/lib/room.ts");
  let state = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 15,
    mode: "duel",
    showRatings: true,
    pool: "goated",
    bidTimer: 10,
  });
  const cards = duel.duelCards(state);
  state = duel.duelBid(state, 0, cards[0], 10);
  state = duel.duelBid(state, 1, cards[0], 8);
  state = duel.duelBid(state, 2, cards[1], 2);
  const guest = room.forGuests(state, 1);
  assert.equal(guest.duelBids[0], null);
  assert.deepEqual(guest.duelBids[1], { playerId: cards[0], amount: 8 });
  assert.equal(guest.duelBids[2], null);
  const forged = structuredClone(guest);
  forged.duelBids[0] = { playerId: cards[1], amount: 100 };
  forged.duelBids[1] = { playerId: cards[2], amount: 7 };
  const applied = room.applyDuelGuestAction(state, 1, forged);
  assert.deepEqual(applied.duelBids[0], state.duelBids[0]);
  assert.deepEqual(applied.duelBids[1], forged.duelBids[1]);
  const result = duel.revealDuel(state);
  assert.deepEqual(
    result.duelResults.map((r) => [r.playerId, r.amount, r.fallback]),
    [
      [cards[0], 10, false],
      [cards[2], 8, true],
      [cards[1], 2, false],
    ],
  );
  assert.deepEqual(result.purses, [110, 112, 118]);
  assert.equal(duel.revealDuel(result), result);
  assert.equal(duel.duelBid(state, 1, cards[0], 999), state);
  assert.equal(duel.duelBid(state, 1, "fake", 1), state);
});

test("duel drafts twelve legal squads with one unique player per team per round in all pools", async () => {
  const duel = await vite.ssrLoadModule("/src/lib/duel.ts");
  for (const pool of ["goated", "mixed", "current", "legends"])
    for (const count of [2, 3])
      for (let seed = 0; seed < 15; seed++) {
        let state = auction.createGame({
          teams: Array.from({ length: count }, (_, i) => teams.emptyTeam(i)),
          purse: 20,
          maxSquad: 15,
          mode: "duel",
          showRatings: true,
          pool,
          bidTimer: 10,
        });
        assert.equal(state.lots.length, count * 12);
        assert.equal(new Set(state.lots).size, state.lots.length);
        for (let round = 0; round < 12; round++) {
          const cards = duel.duelCards(state);
          if (round < 4)
            assert.ok(
              cards.every((id) => players.playerById(id).role === "Bowler"),
            );
          for (let i = 0; i < count; i++)
            state = duel.duelBid(
              state,
              i,
              cards[0],
              i === 0 ? duel.duelMax(state, i) : 0.5,
            );
          assert.ok(duel.duelReady(state));
          state = duel.revealDuel(state);
          assert.equal(
            new Set(state.duelResults.map((r) => r.playerId)).size,
            count,
          );
          assert.ok(state.purses.every((p) => p >= 0));
          state = duel.nextDuel(state);
        }
        assert.equal(state.phase, "squads");
        for (const ids of state.squads) {
          const st = squad.squadStats(ids),
            lineup = squad.pickLineup(ids);
          assert.equal(st.size, 12);
          assert.ok(st.indian >= 8 && st.keepers >= 1 && st.bowling >= 5);
          assert.equal(lineup.xi.length, 11);
          assert.deepEqual(squad.squadNeeds(ids), []);
        }
      }
});

test("duel ties follow rotating team priority and fallback cards are allocated after direct wins", async () => {
  const d = await vite.ssrLoadModule("/src/lib/duel.ts");
  let s = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "duel",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  const c = d.duelCards(s);
  s = d.duelBid(s, 0, c[0], 5);
  s = d.duelBid(s, 1, c[0], 5);
  s = d.duelBid(s, 2, c[0], 5);
  s = d.revealDuel(s);
  assert.equal(
    s.duelResults.find((x) => x.playerId === c[0]).teamId,
    s.order[0],
  );
  s = d.nextDuel(s);
  const c2 = d.duelCards(s);
  for (let i = 0; i < 3; i++) s = d.duelBid(s, i, c2[0], 5);
  s = d.revealDuel(s);
  assert.equal(
    s.duelResults.find((x) => x.playerId === c2[0]).teamId,
    s.order[1],
  );
});

test("duel three-way collision gives second-highest the first remaining card at their own price", async () => {
  const d = await vite.ssrLoadModule("/src/lib/duel.ts");
  let s = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "duel",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  const c = d.duelCards(s);
  s = d.duelBid(s, 0, c[0], 14);
  s = d.duelBid(s, 1, c[0], 10.5);
  s = d.duelBid(s, 2, c[0], 13);
  s = d.revealDuel(s);
  assert.deepEqual(
    s.duelResults.map((r) => [r.playerId, r.amount]),
    [
      [c[0], 14],
      [c[2], 10.5],
      [c[1], 13],
    ],
  );
});

test("duel timer rejects late bids, allocates missing seats last at reserve and advances with persistent deadlines", async () => {
  const d = await vite.ssrLoadModule("/src/lib/duel.ts");
  const clock = await vite.ssrLoadModule("/src/lib/auction-clock.ts");
  let s = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "duel",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
    duelSeconds: 10,
  });
  s = d.setDuelSeconds(s, 20, 1000);
  assert.equal(s.duelDeadlineMs, 21000);
  assert.equal(d.setDuelSeconds(s, 15, 1000), s);
  let c = d.duelCards(s);
  s = d.duelBid(s, 0, c[0], 14, 2000);
  s = d.duelBid(s, 1, c[0], 13, 2000);
  assert.equal(d.duelBid(s, 2, c[2], 5, 21000), s);
  assert.equal(d.expireDuel(s, 20999), s);
  const translated = clock.guestClockSnapshot(s, 1000, 5000);
  assert.equal(translated.duelDeadlineMs, 25000);
  s = d.expireDuel(s, 21000);
  assert.deepEqual(
    s.duelResults.map((r) => [r.playerId, r.amount, Boolean(r.auto)]),
    [
      [c[0], 14, false],
      [c[1], 13, false],
      [c[2], 0.5, true],
    ],
  );
  assert.equal(s.duelNextMs, 33000);
  assert.equal(clock.guestClockSnapshot(s, 1000, 5000).duelNextMs, 37000);
  s = d.nextDuel(s, 33000);
  assert.equal(s.duelDeadlineMs, 53000);
  assert.equal(s.duelNextMs, undefined);
  assert.equal(s.lotIndex, 3);
});

test("Vaibhav Suryavanshi is available in current and mixed auctions without changing GOATED 60", () => {
  const vaibhav = players.PLAYERS.find((p) => p.name === "Vaibhav Suryavanshi");
  assert.ok(vaibhav);
  assert.equal(vaibhav.country, "India");
  assert.equal(vaibhav.role, "Batter");
  assert.equal(vaibhav.battingHand, "Left");
  assert.ok(players.playersForPool("mixed").some((p) => p.id === vaibhav.id));
  assert.ok(players.playersForPool("current").some((p) => p.id === vaibhav.id));
  assert.equal(players.playersForPool("goated").length, 60);
});

test("duel card roles arrive in bowler, all-rounder, keeper, batter sequence", async () => {
  for (const pool of ["goated", "mixed", "current", "legends"])
    for (const count of [2, 3]) {
      const state = auction.createGame({
        teams: Array.from({ length: count }, (_, i) => teams.emptyTeam(i)),
        purse: 120,
        maxSquad: 12,
        mode: "duel",
        pool,
        showRatings: true,
        bidTimer: 10,
      });
      const roles = [
        "Bowler",
        "Bowler",
        "Bowler",
        "Bowler",
        "All-rounder",
        "All-rounder",
        "Wicketkeeper",
        "Batter",
        "Batter",
        "Batter",
        "Batter",
        "Batter",
      ];
      roles.forEach((role, round) =>
        assert.ok(
          state.lots
            .slice(round * count, (round + 1) * count)
            .every((id) => players.playerById(id).role === role),
          `${pool} ${round}`,
        ),
      );
    }
});

test("highlight ball labels reflect actual legal delivery including wides and partial final overs", async () => {
  const { deliveryBallLabel, recentMatchEvents } = await vite.ssrLoadModule(
    "/src/lib/match-events.ts",
  );
  const { inningsFlow } = await vite.ssrLoadModule("/src/lib/overs.ts");
  const d = (runs, extra = null) => ({
    batterId: "a",
    bowlerId: "b",
    runs,
    extra,
    wicket: false,
  });
  const snap = {
    innings: 0,
    teamId: 0,
    over: 15,
    balls: 90,
    runs: 0,
    wickets: 0,
    inOver: 0,
    wktsInOver: 0,
    last: false,
    deliveries: [d(0), d(1, "wide"), d(4), d(6)],
  };
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => deliveryBallLabel(snap, i)),
    ["14.1", "14.1 wd", "14.2", "14.3"],
  );
  assert.equal(recentMatchEvents([snap])[0].label, "1st · 14.3");
  const partial = inningsFlow("partial", 0, {
    teamId: 0,
    runs: 1,
    wickets: 0,
    balls: 0,
    deliveries: [d(1, "wide")],
  });
  assert.equal(partial[0].over, 1);
  assert.equal(deliveryBallLabel(partial[0], 0), "0.0 wd");
  const nextOver = inningsFlow("partial", 0, {
    teamId: 0,
    runs: 1,
    wickets: 0,
    balls: 6,
    deliveries: [...Array.from({ length: 6 }, () => d(0)), d(1, "wide")],
  });
  assert.equal(nextOver[1].over, 2);
  assert.equal(deliveryBallLabel(nextOver[1], 0), "1.0 wd");
});

test("GOATED IPL pool uses 60 IPL cards while retaining legacy card IDs", () => {
  const pool = players.playersForPool("goated");
  assert.equal(pool.length, 60);
  assert.equal(pool.filter((p) => p.country === "India").length, 40);
  assert.ok(pool.some((p) => p.name === "Vaibhav Suryavanshi"));
  assert.ok(pool.every((p) => p.id.endsWith("-ipl")));
  assert.equal(
    pool.find((p) => p.name === "Yuvraj Singh").t20,
    players.PLAYERS.find((p) => p.name === "Yuvraj Singh").t20,
  );
  for (const name of [
    "Kieron Pollard",
    "Nicholas Pooran",
    "Trent Boult",
    "Travis Head",
  ])
    assert.ok(pool.some((p) => p.name === name));
  for (const id of [
    "ricky-ponting-ipl",
    "kumar-sangakkara-ipl",
    "jacques-kallis-ipl",
    "glenn-mcgrath-ipl",
  ])
    assert.ok(players.playerById(id));
  assert.equal(players.playerById("virat-kohli").t20, 100);
  assert.equal(players.playerById("virat-kohli-ipl").t20, 100);
});

test("keep-or-give draft runs 12 matched pairs, six turns each and two legal XIs for all choices", async () => {
  const d = await vite.ssrLoadModule("/src/lib/draft.ts");
  for (let run = 0; run < 100; run++) {
    let s = auction.createGame({
      teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
      purse: 120,
      maxSquad: 15,
      mode: "draft",
      pool: "goated",
      showRatings: true,
      bidTimer: 10,
    });
    const turns = [0, 0],
      ids = new Set();
    assert.equal(s.lots.length, 24);
    assert.equal(s.maxSquad, 12);
    while (s.phase === "auction") {
      const turn = d.draftTurn(s),
        cards = d.draftCards(s),
        [a, b] = cards.map(players.playerById);
      assert.equal(a.role, b.role);
      assert.equal(a.country === "India", b.country === "India");
      assert.equal(d.draftChoose(s, 1 - turn, cards[0]), s);
      assert.equal(d.draftChoose(s, turn, "invalid"), s);
      const chosen = cards[(run + turn + s.lotIndex) % 2],
        other = cards.find((id) => id !== chosen),
        before = s.squads.map((x) => x.length);
      s = d.draftChoose(s, turn, chosen);
      turns[turn]++;
      assert.equal(s.squads[turn][before[turn]], chosen);
      assert.equal(s.squads[1 - turn][before[1 - turn]], other);
      assert.ok(!ids.has(chosen) && !ids.has(other));
      ids.add(chosen);
      ids.add(other);
    }
    assert.deepEqual(turns, [6, 6]);
    assert.equal(s.history.length, 24);
    for (const roster of s.squads) {
      const st = squad.squadStats(roster),
        xi = squad.pickLineup(roster);
      assert.equal(st.size, 12);
      assert.equal(st.indian, 8);
      assert.ok(st.keepers >= 1 && st.bowling >= 5);
      assert.deepEqual(squad.xiReport(xi.xi).warnings, []);
      assert.ok(xi.impact);
    }
  }
});

test("online draft rejects out-of-turn, forged and stale choices", async () => {
  const d = await vite.ssrLoadModule("/src/lib/draft.ts"),
    room = await vite.ssrLoadModule("/src/lib/room.ts");
  let s = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 12,
    mode: "draft",
    pool: "goated",
    showRatings: true,
    bidTimer: 10,
  });
  let turn = d.draftTurn(s),
    card = d.draftCards(s)[0];
  let incoming = {
    ...s,
    draftChoice: { teamId: turn, playerId: card, lotIndex: s.lotIndex },
  };
  assert.equal(room.applyDraftGuestAction(s, 1 - turn, incoming), s);
  assert.equal(
    room.applyDraftGuestAction(s, turn, {
      ...incoming,
      draftChoice: { ...incoming.draftChoice, lotIndex: 2 },
    }),
    s,
  );
  assert.equal(
    room.applyDraftGuestAction(s, turn, {
      ...incoming,
      draftChoice: { ...incoming.draftChoice, playerId: "fake" },
    }),
    s,
  );
  const next = room.applyDraftGuestAction(s, turn, incoming);
  assert.equal(next.lotIndex, 2);
  assert.equal(next.squads[turn][0], card);
  assert.equal(next.draftChoice, undefined);
  assert.equal(room.applyDraftGuestAction(next, turn, incoming), next);
});

test("saved legacy GOATED auction fills from its original card roster after the IPL upgrade", () => {
  let state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "goated",
    showRatings: true,
    bidTimer: 10,
  });
  state.lots = players.legacyGoatedPlayers().map((p) => p.id);
  state.sets = [{ name: "Legacy", from: 0, to: state.lots.length }];
  while (state.phase === "auction") state = auction.skipSet(state);
  assert.ok(state.squads.flat().every((id) => !id.endsWith("-ipl")));
  assert.ok(state.squads.every((ids) => squad.squadNeeds(ids).length === 0));
});

test("invited guest picks a free team, receives state only after claiming it, and can reconnect", async () => {
  const { EventEmitter } = await import("node:events");
  const { createHost, joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  const peers = new Map();
  let seq = 0;
  class Link extends EventEmitter {
    constructor(peer) {
      super();
      this.peer = peer;
      this.open = false;
    }
    send(data) {
      queueMicrotask(() => this.other.emit("data", data));
    }
    close() {
      if (!this.open) return;
      this.open = this.other.open = false;
      this.emit("close");
      this.other.emit("close");
    }
  }
  class FakePeer extends EventEmitter {
    constructor(id) {
      super();
      this.id = id || `guest-${++seq}`;
      peers.set(this.id, this);
      queueMicrotask(() => this.emit("open", this.id));
    }
    connect(id) {
      const host = peers.get(id);
      assert.ok(host);
      const local = new Link(id),
        remote = new Link(this.id);
      local.other = remote;
      remote.other = local;
      queueMicrotask(() => {
        host.emit("connection", remote);
        local.open = remote.open = true;
        remote.emit("open");
        local.emit("open");
      });
      return local;
    }
    destroy() {
      peers.delete(this.id);
    }
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  let hostLobby,
    lobby,
    incoming = [],
    denied = [],
    hostUpdates = [],
    hostReactions = [],
    guestReactions = [];
  const host = await createHost(
    [
      { name: "Mumbai", color: "#111" },
      { name: "Chennai", color: "#222" },
    ],
    {
      hostTeam: 0,
      hostName: "Host",
      onLobby: (l) => (hostLobby = l),
      onState: (s) => hostUpdates.push(s),
      onReaction: (r) => hostReactions.push(r),
      onError: (m) => assert.fail(m),
    },
    undefined,
    (id) => new FakePeer(id),
  );
  const handlers = {
    onLobby: (l) => (lobby = l),
    onState: (s) => incoming.push(s),
    onReaction: (r) => guestReactions.push(r),
    onError: (m) => assert.fail(m),
    onDeny: (m) => denied.push(m),
    onClose: () => {},
  };
  const guest = joinRoom(host.code, "Friend", handlers, () => new FakePeer());
  await tick();
  assert.equal(lobby.me, null);
  assert.equal(lobby.teams[1].player, null);
  assert.equal(hostLobby.pending, 1);
  guest.pick(1);
  await tick();
  assert.equal(lobby.me, 1);
  assert.equal(hostLobby.pending, 0);
  assert.deepEqual(host.seats(), [{ team: 1, name: "Friend" }]);
  const state = auction.createGame({
    teams: [teams.emptyTeam(0), teams.emptyTeam(1)],
    purse: 120,
    maxSquad: 12,
    mode: "draft",
    pool: "goated",
    showRatings: true,
    bidTimer: 10,
  });
  host.broadcast(state);
  await tick();
  assert.equal(incoming.length, 1);
  guest.react("Applause");
  await tick();
  assert.equal(hostReactions.at(-1).team, 1);
  assert.equal(guestReactions.at(-1).kind, "Applause");
  guest.react("Fire");
  await tick();
  assert.equal(hostReactions.length, 1, "rapid reactions are coalesced");
  host.react("Respect");
  await tick();
  assert.equal(guestReactions.at(-1).team, 0);
  const seasonLib = await vite.ssrLoadModule("/src/lib/season.ts");
  const sides = state.teams.map((t, id) => ({
    id,
    name: t.name,
    xi: [],
    impact: null,
    city: t.city,
    venue: t.venue,
    pitch: t.pitch,
  }));
  const playing = {
    ...state,
    phase: "season",
    season: seasonLib.createSeason(sides, "network-test", "quick"),
    matchPlayback: { matchId: "M1", step: 5, view: "cinema", auto: false },
  };
  host.broadcast(playing);
  await tick();
  assert.deepEqual(incoming.at(-1).matchPlayback, playing.matchPlayback);
  const nextPlaying = {
    ...playing,
    matchPlayback: { ...playing.matchPlayback, step: 6 },
  };
  host.broadcast(nextPlaying);
  await tick();
  assert.equal(incoming.at(-1).matchPlayback.step, 6);
  assert.equal(
    incoming.at(-1).season,
    incoming.at(-2).season,
    "playback does not resend full season",
  );
  guest.send({
    ...incoming.at(-1),
    matchPlayback: { matchId: "M1", step: 20, view: "fast", auto: true },
  });
  await tick();
  assert.equal(hostUpdates.length, 0, "guest cannot change the host broadcast");
  // A late unclaimed guest must never see the current game as though they own a team.
  let lateLobby,
    lateStates = [],
    lateDenials = [];
  const late = joinRoom(
    host.code,
    "Late",
    {
      ...handlers,
      onLobby: (l) => (lateLobby = l),
      onState: (s) => lateStates.push(s),
      onDeny: (m) => lateDenials.push(m),
    },
    () => new FakePeer(),
  );
  await tick();
  assert.equal(lateLobby.me, null);
  assert.equal(lateStates.length, 0);
  assert.match(lateDenials[0], /already started/i);
  late.pick(1);
  await tick();
  assert.equal(lateStates.length, 0);
  // A reloaded guest may arrive before the old connection has disappeared.
  let earlyLobby,
    earlyStates = [];
  const early = joinRoom(
    host.code,
    "Friend",
    {
      ...handlers,
      onLobby: (l) => (earlyLobby = l),
      onState: (s) => earlyStates.push(s),
    },
    () => new FakePeer(),
  );
  await tick();
  assert.equal(earlyLobby.me, null);
  guest.leave();
  await tick();
  assert.equal(earlyLobby.me, 1);
  assert.equal(earlyStates.length, 1);
  early.leave();
  await tick();
  let reclaimedLobby,
    reclaimedStates = [];
  const rejoined = joinRoom(
    host.code,
    "Friend",
    {
      ...handlers,
      onLobby: (l) => (reclaimedLobby = l),
      onState: (s) => reclaimedStates.push(s),
    },
    () => new FakePeer(),
  );
  await tick();
  assert.equal(reclaimedLobby.me, 1);
  assert.equal(reclaimedStates.length, 1);
  rejoined.leave();
  late.leave();
  host.close();
});

test("host approval gates team choice, state and same-name reconnects", async () => {
  const { EventEmitter } = await import("node:events");
  const { createHost, joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  const peers = new Map();
  let sequence = 0;
  class Link extends EventEmitter {
    constructor(peer) {
      super();
      this.peer = peer;
      this.open = false;
    }
    send(data) {
      queueMicrotask(() => this.other.emit("data", data));
    }
    close() {
      if (!this.open) return;
      this.open = this.other.open = false;
      this.emit("close");
      this.other.emit("close");
    }
  }
  class Peer extends EventEmitter {
    constructor(id) {
      super();
      this.id = id || `approval-${++sequence}`;
      peers.set(this.id, this);
      queueMicrotask(() => this.emit("open", this.id));
    }
    connect(id) {
      const host = peers.get(id),
        local = new Link(id),
        remote = new Link(this.id);
      local.other = remote;
      remote.other = local;
      queueMicrotask(() => {
        host.emit("connection", remote);
        local.open = remote.open = true;
        remote.emit("open");
        local.emit("open");
      });
      return local;
    }
    destroy() {
      peers.delete(this.id);
    }
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  let hostLobby, lobby;
  const states = [];
  const hostStates = [];
  const host = await createHost(
    [0, 1].map((i) => ({ name: `T${i}`, color: "#111" })),
    {
      hostTeam: 0,
      hostName: "Host",
      requireApproval: true,
      onLobby: (l) => (hostLobby = l),
      onState: (s) => hostStates.push(s),
      onError: (e) => assert.fail(e),
    },
    undefined,
    (id) => new Peer(id),
  );
  const handlers = {
    onLobby: (l) => (lobby = l),
    onState: (s) => states.push(s),
    onError: (e) => assert.fail(e),
    onDeny: () => {},
    onClose: () => {},
  };
  const guest = joinRoom(host.code, "Friend", handlers, () => new Peer());
  await tick();
  assert.equal(lobby.awaitingApproval, true);
  assert.equal(hostLobby.requests[0].name, "Friend");
  guest.pick(1);
  await tick();
  assert.equal(host.seats().length, 0);
  host.approve(hostLobby.requests[0].peer);
  await tick();
  assert.equal(lobby.awaitingApproval, false);
  guest.pick(1);
  await tick();
  assert.equal(host.seats()[0].name, "Friend");
  const game = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  host.broadcast(game);
  await tick();
  assert.equal(states.length, 1);
  guest.leave();
  await tick();
  assert.equal(hostStates.at(-1).roomPausedAt !== undefined, true, "a dropped guest pauses the host game");
  const rejoined = joinRoom(host.code, "Friend", handlers, () => new Peer());
  await tick();
  assert.equal(lobby.awaitingApproval, true);
  assert.equal(states.length, 1);
  host.approve(hostLobby.requests[0].peer);
  await tick();
  assert.equal(lobby.me, 1);
  assert.equal(states.length, 2);
  assert.equal(hostStates.at(-1).roomPausedAt, undefined, "approved same-name reconnect restores the saved seat and resumes");
  rejoined.leave();
  host.close();
});

test("simultaneous sealed bids on the same lot are validated without discarding a stale snapshot", async () => {
  const { EventEmitter } = await import("node:events");
  const { createHost, joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  const peers = new Map();
  let sequence = 0;
  class Link extends EventEmitter {
    constructor(peer) {
      super();
      this.peer = peer;
      this.open = false;
    }
    send(data) {
      queueMicrotask(() => this.other.emit("data", data));
    }
    close() {
      if (!this.open) return;
      this.open = this.other.open = false;
      this.emit("close");
      this.other.emit("close");
    }
  }
  class Peer extends EventEmitter {
    constructor(id) {
      super();
      this.id = id || `g-${++sequence}`;
      peers.set(this.id, this);
      queueMicrotask(() => this.emit("open", this.id));
    }
    connect(id) {
      let host = peers.get(id),
        a = new Link(id),
        b = new Link(this.id);
      a.other = b;
      b.other = a;
      queueMicrotask(() => {
        host.emit("connection", b);
        a.open = b.open = true;
        b.emit("open");
        a.emit("open");
      });
      return a;
    }
    destroy() {
      peers.delete(this.id);
    }
  }
  const tick = () => new Promise((r) => setTimeout(r, 0));
  let latest;
  const host = await createHost(
    [0, 1, 2].map((i) => ({ name: `T${i}`, color: "#111" })),
    {
      hostTeam: 0,
      hostName: "Host",
      onLobby: () => {},
      onState: (s) => (latest = s),
      onError: (e) => assert.fail(e),
    },
    undefined,
    (id) => new Peer(id),
  );
  const gs = [1, 2].map((i) => {
    let seen;
    const statuses = [];
    const room = joinRoom(
      host.code,
      `Friend${i}`,
      {
        onLobby: () => {},
        onState: (s) => (seen = s),
        onActionStatus: (status, message) => statuses.push({ status, message }),
        onError: (e) => assert.fail(e),
        onDeny: () => {},
        onClose: () => {},
      },
      () => new Peer(),
    );
    return {
      room,
      statuses,
      get state() {
        return seen;
      },
    };
  });
  await tick();
  gs.forEach((g, i) => g.room.pick(i + 1));
  await tick();
  const state = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "sealed",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  host.broadcast(state);
  await tick();
  const first = auction.submitSealed(gs[0].state, 1, 2),
    second = auction.submitSealed(gs[1].state, 2, 3);
  gs[0].room.send(first);
  gs[1].room.send(second);
  await tick();
  assert.equal(latest.sealedBids[1], 2);
  assert.equal(latest.sealedBids[2], 3);
  assert.equal(gs[0].state.sealedBids[2], -1);
  assert.equal(gs[1].state.sealedBids[1], -1);
  assert.equal(gs[0].statuses.at(-1).status, "confirmed");
  assert.equal(gs[1].statuses.at(-1).status, "confirmed");
  // An invalid bid must never be reported as confirmed.
  gs[0].room.send({
    ...gs[0].state,
    sealedBids: { ...gs[0].state.sealedBids, 1: 9999 },
  });
  await tick();
  assert.equal(gs[0].statuses.at(-1).status, "rejected");
  assert.equal(latest.sealedBids[1], 2);
  const duel = await vite.ssrLoadModule("/src/lib/duel.ts");
  let d = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "duel",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
    duelSeconds: 30,
  });
  host.broadcast(d);
  await tick();
  gs[0].room.send(duel.duelBid(gs[0].state, 1, duel.duelCards(d)[0], 2));
  gs[1].room.send(duel.duelBid(gs[1].state, 2, duel.duelCards(d)[1], 3));
  await tick();
  assert.equal(latest.duelBids[1].amount, 2);
  assert.equal(latest.duelBids[2].amount, 3);
  assert.equal(gs[0].statuses.at(-1).status, "confirmed");
  assert.equal(gs[1].statuses.at(-1).status, "confirmed");
  let open = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 30,
  });
  host.broadcast(open);
  await tick();
  const firstOpen = auction.placeOpenTotal(gs[0].state, 1, 2),
    staleHigher = auction.placeOpenTotal(gs[1].state, 2, 5);
  gs[0].room.send(firstOpen);
  gs[1].room.send(staleHigher);
  await tick();
  assert.equal(gs[0].statuses.at(-1).status, "confirmed");
  assert.equal(latest.bidder, 2);
  assert.equal(latest.bid, 5);
  assert.equal(gs[1].statuses.at(-1).status, "confirmed");
  const draft = await vite.ssrLoadModule("/src/lib/draft.ts");
  let choice = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "draft",
    pool: "goated",
    showRatings: true,
    bidTimer: 10,
  });
  choice.order = [1, 0];
  host.broadcast(choice);
  await tick();
  gs[0].room.send({
    ...gs[0].state,
    draftChoice: {
      teamId: 1,
      playerId: draft.draftCards(choice)[0],
      lotIndex: choice.lotIndex,
    },
  });
  await tick();
  assert.equal(latest.lotIndex, 2);
  assert.equal(gs[0].statuses.at(-1).status, "confirmed");
  // Both guests can confirm from the same stale snapshot without losing either XI.
  let selecting = auction.createGame({
    teams: [0, 1, 2].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  while (selecting.phase === "auction") selecting = auction.skipSet(selecting);
  host.broadcast(selecting);
  await tick();
  for (const [i, g] of gs.entries()) {
    const seat = i + 1,
      lineups = [...g.state.lineups];
    lineups[seat] = squad.pickLineup(selecting.squads[seat]);
    g.room.send({ ...g.state, lineups });
  }
  await tick();
  assert.ok(latest.lineups[1]);
  assert.ok(latest.lineups[2]);
  assert.equal(gs[0].statuses.at(-1).status, "confirmed");
  assert.equal(gs[1].statuses.at(-1).status, "confirmed");
  gs.forEach((g) => g.room.leave());
  host.close();
});

test("host acknowledgement waits for the matching authoritative snapshot", async (t) => {
  const { EventEmitter } = await import("node:events");
  const { joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  class Link extends EventEmitter {
    constructor() {
      super();
      this.open = true;
      this.sent = [];
    }
    send(s) {
      this.sent.push(JSON.parse(s));
    }
    close() {
      this.open = false;
    }
  }
  class Peer extends EventEmitter {
    connect() {
      return link;
    }
    destroy() {}
  }
  const link = new Link(),
    peer = new Peer(),
    statuses = [],
    states = [];
  const room = joinRoom(
    "ABCD",
    "Guest",
    {
      onLobby: () => {},
      onState: (s) => states.push(s),
      onError: () => assert.fail(),
      onDeny: () => assert.fail(),
      onClose: () => assert.fail(),
      onActionStatus: (status, message) => statuses.push({ status, message }),
    },
    () => peer,
  );
  peer.emit("open");
  link.emit("open");
  link.emit(
    "data",
    JSON.stringify({ t: "lobby", lobby: { teams: [], me: 1, pending: 0 } }),
  );
  const state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  link.emit("data", JSON.stringify({ t: "state", v: 1, state }));
  room.send(state);
  link.emit("data", JSON.stringify({ t: "ack", v: 2, actionId: 1, ok: true }));
  assert.equal(statuses.at(-1).status, "sending");
  assert.match(statuses.at(-1).message, /syncing/i);
  assert.equal(link.sent.at(-1).t, "resync");
  const sent = link.sent.length;
  room.send(state);
  assert.equal(link.sent.length, sent);
  link.emit("data", JSON.stringify({ t: "state", v: 1, state }));
  assert.equal(statuses.at(-1).status, "sending");
  link.emit(
    "data",
    JSON.stringify({
      t: "state",
      v: 2,
      state: { ...state, bid: 2, bidder: 1 },
    }),
  );
  assert.equal(statuses.at(-1).status, "confirmed");
  assert.equal(states.at(-1).bid, 2);
  room.send(state);
  link.emit("data", JSON.stringify({ t: "state", v: 3, state }));
  link.emit("data", JSON.stringify({ t: "ack", v: 3, actionId: 2, ok: true }));
  assert.equal(statuses.at(-1).status, "confirmed");
  room.send(state);
  link.emit("data", JSON.stringify({ t: "ack", v: 4, actionId: 3, ok: true }));
  t.mock.timers.tick(8000);
  assert.equal(statuses.at(-1).status, "rejected");
  assert.match(statuses.at(-1).message, /host accepted.*state/i);
  room.leave();
});

test("bid purse previews respect the exact total, reserve, precision and affordability", async () => {
  const { bidPreview } = await vite.ssrLoadModule("/src/lib/bid-preview.ts");
  assert.deepEqual(bidPreview(120, 114.5, 7.25), {
    amount: 7.25,
    after: 112.75,
    reserve: 5.5,
    usedPercent: (7.25 / 120) * 100,
  });
  assert.equal(bidPreview(5, 4, 4.01), null);
  assert.equal(bidPreview(5, 4, 1.001), null);
  assert.equal(bidPreview(5, 4, NaN), null);
  let sealed = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "sealed",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  assert.equal(auction.submitSealed(sealed, 0, 3.001), sealed);
  assert.equal(auction.submitSealed(sealed, 0, 3.25).sealedBids[0], 3.25);
});

test("unconfirmed auction actions time out and playback gaps request a full snapshot", async (t) => {
  const { EventEmitter } = await import("node:events");
  const { joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  class Link extends EventEmitter {
    constructor() {
      super();
      this.open = true;
      this.sent = [];
    }
    send(s) {
      this.sent.push(JSON.parse(s));
    }
    close() {
      this.open = false;
    }
  }
  class Peer extends EventEmitter {
    connect() {
      return link;
    }
    destroy() {}
  }
  const link = new Link(),
    peer = new Peer(),
    statuses = [],
    seen = [];
  const room = joinRoom(
    "ABCD",
    "Guest",
    {
      onLobby: () => {},
      onState: (s) => seen.push(s),
      onError: () => assert.fail(),
      onDeny: () => assert.fail(),
      onClose: () => assert.fail(),
      onActionStatus: (status, message) => statuses.push({ status, message }),
    },
    () => peer,
  );
  peer.emit("open");
  link.emit("open");
  link.emit(
    "data",
    JSON.stringify({ t: "lobby", lobby: { teams: [], me: 1, pending: 0 } }),
  );
  const state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  link.emit("data", JSON.stringify({ t: "state", v: 1, state }));
  room.send(state);
  assert.equal(statuses.at(-1).status, "sending");
  const sentBefore = link.sent.length;
  room.send(state);
  assert.equal(link.sent.length, sentBefore);
  assert.match(statuses.at(-1).message, /previous action/i);
  t.mock.timers.tick(8000);
  assert.match(statuses.at(-1).message, /check your current bid/i);
  link.emit("data", JSON.stringify({ t: "ack", actionId: 1, ok: true }));
  assert.equal(statuses.at(-1).status, "rejected");
  const season = { ...state, phase: "season" };
  link.emit("data", JSON.stringify({ t: "state", v: 2, state: season }));
  link.emit(
    "data",
    JSON.stringify({
      t: "playback",
      v: 4,
      playback: { matchId: "final", step: 2, view: "cinema", auto: false },
    }),
  );
  assert.equal(link.sent.at(-1).t, "resync");
  assert.equal(seen.at(-1).matchPlayback, undefined);
  const requests = link.sent.length;
  link.emit(
    "data",
    JSON.stringify({
      t: "playback",
      v: 5,
      playback: { matchId: "final", step: 3, view: "cinema", auto: false },
    }),
  );
  assert.equal(
    link.sent.length,
    requests,
    "one full-state request while resync is pending",
  );
  link.emit(
    "data",
    JSON.stringify({
      t: "state",
      v: 4,
      state: {
        ...season,
        matchPlayback: {
          matchId: "final",
          step: 2,
          view: "cinema",
          auto: false,
        },
      },
    }),
  );
  assert.equal(seen.at(-1).matchPlayback.step, 2);
  room.leave();
});

test("a channel outage blocks actions and reconnects the guest before resuming", async (t) => {
  const { EventEmitter } = await import("node:events");
  const { joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const links = [],
    statuses = [],
    actions = [];
  class Link extends EventEmitter {
    constructor() {
      super();
      this.open = true;
      this.sent = [];
    }
    send(s) {
      this.sent.push(JSON.parse(s));
    }
    close() {
      if (this.open) {
        this.open = false;
        this.emit("close");
      }
    }
  }
  class Peer extends EventEmitter {
    connect() {
      const link = new Link();
      links.push(link);
      return link;
    }
    destroy() {}
  }
  const peer = new Peer();
  const room = joinRoom(
    "ABCD",
    "Guest",
    {
      onLobby: () => {},
      onState: () => {},
      onError: () => {},
      onDeny: () => {},
      onClose: () => assert.fail(),
      onStatus: (s) => statuses.push(s),
      onActionStatus: (s, m) => actions.push({ s, m }),
    },
    () => peer,
  );
  peer.emit("open");
  links[0].emit("open");
  links[0].emit(
    "data",
    JSON.stringify({ t: "lobby", lobby: { teams: [], me: 1, pending: 0 } }),
  );
  const state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 12,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  peer.emit("status", "reconnecting");
  assert.equal(links[0].open, false);
  assert.equal(statuses.at(-1), "reconnecting");
  room.send(state);
  assert.match(actions.at(-1).m, /not connected/i);
  peer.emit("status", "connected");
  t.mock.timers.tick(1600);
  assert.equal(links.length, 2);
  links[1].emit("open");
  assert.equal(statuses.at(-1), "reconnecting");
  links[1].emit("data", JSON.stringify({ t: "state", v: 0, state }));
  assert.equal(statuses.at(-1), "connected");
  room.send(state);
  assert.equal(actions.at(-1).s, "sending");
  room.leave();
});

test("stalled joins stop and can be retried instead of staying on Joining forever", async (t) => {
  const { EventEmitter } = await import("node:events");
  const { joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  class SilentPeer extends EventEmitter {
    destroy() {
      this.destroyed = true;
    }
  }
  const peer = new SilentPeer();
  const errors = [];
  const room = joinRoom(
    "ABCD",
    "Friend",
    {
      onLobby: () => assert.fail(),
      onState: () => assert.fail(),
      onError: (m) => errors.push(m),
      onDeny: () => assert.fail(),
      onClose: () => assert.fail(),
    },
    () => peer,
  );
  t.mock.timers.tick(19999);
  assert.equal(errors.length, 0);
  t.mock.timers.tick(1);
  assert.match(errors[0], /timed out/i);
  assert.equal(peer.destroyed, true);
  room.leave();
  peer.emit("error", { type: "network" });
  assert.equal(errors.length, 1);
});

test("impact substitutes enter at innings break and affect the second innings in simulation and live play", async () => {
  const live = await vite.ssrLoadModule("/src/lib/live.ts");
  const get = (n) => players.PLAYERS.find((p) => p.name === n).id;
  const xi = [
    "Virat Kohli",
    "Sachin Tendulkar",
    "Rohit Sharma",
    "MS Dhoni",
    "Shubman Gill",
    "Ravindra Jadeja",
    "Hardik Pandya",
    "Jasprit Bumrah",
    "Mohammed Shami",
    "Anil Kumble",
    "Yuvraj Singh",
  ].map(get);
  const sides = [0, 1].map((id) => ({
    id,
    name: `Team ${id}`,
    xi: [...xi],
    impact: id === 0 ? get("KL Rahul") : null,
    city: "City",
    venue: "Ground",
    pitch: "Balanced",
  }));
  const effective = sim.effectiveXI(sides[0]);
  assert.ok(effective.includes(get("KL Rahul")));
  assert.equal(effective.filter((x) => !xi.includes(x)).length, 1);
  const removed = xi.find((x) => !effective.includes(x));
  const fixture = {
    id: "impact-test",
    stage: "league",
    round: 1,
    home: 0,
    away: 1,
  };
  let sawImpactBat = false;
  for (let seed = 0; seed < 60; seed++) {
    const match = sim.simulateMatch(sides, fixture, String(seed));
    assert.deepEqual(match.impactSubs, [
      { teamId: 0, playerIn: get("KL Rahul"), playerOut: removed },
    ]);
    const first = match.innings[0],
      second = match.innings[1];
    assert.ok(!first.batting.some((row) => row.playerId === get("KL Rahul")));
    assert.ok(!first.bowling.some((row) => row.playerId === get("KL Rahul")));
    if (second.teamId === 0) {
      assert.ok(!second.batting.some((row) => row.playerId === removed));
      if (second.batting.some((row) => row.playerId === get("KL Rahul")))
        sawImpactBat = true;
    } else assert.ok(!second.bowling.some((row) => row.playerId === removed));
  }
  assert.ok(sawImpactBat, "impact batter can bat in the chase");
  let state = live.createLive(fixture, sides, "impact-live", 0);
  state = live.callToss(state, "heads");
  if (state.phase === "decide") state = live.decideToss(state, "bat");
  assert.equal(state.phase, "play");
  if (state.batTeam === 0) assert.ok(!state.order.includes(get("KL Rahul")));
  state = live.simRest(state);
  assert.equal(state.phase, "break");
  state = live.startChase(state);
  if (state.batTeam === 0) assert.ok(state.order.includes(get("KL Rahul")));
  assert.ok(state.notes.some((n) => n.text.includes("Impact substitute")));
  state = live.simRest(state);
  assert.equal(state.phase, "done");
  assert.deepEqual(live.toMatch(state).impactSubs, [
    { teamId: 0, playerIn: get("KL Rahul"), playerOut: removed },
  ]);
});

test("final impact can only be changed to a legal squad substitute during preparation", async () => {
  const prep = await vite.ssrLoadModule("/src/lib/final-prep.ts");
  const seasonLib = await vite.ssrLoadModule("/src/lib/season.ts");
  let state = auction.createGame({
    teams: [0, 1].map(teams.emptyTeam),
    purse: 120,
    maxSquad: 15,
    mode: "open",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  while (state.phase === "auction") state = auction.skipSet(state);
  state.lineups = state.squads.map(squad.pickLineup);
  const sides = state.teams.map((t, id) => ({
    id,
    name: t.name,
    ...state.lineups[id],
    city: t.city,
    venue: t.venue,
    pitch: t.pitch,
  }));
  let season = seasonLib.createSeason(sides, "impact-final", "quick");
  season = seasonLib.recordMatch(
    season,
    sim.simulateMatch(sides, seasonLib.nextFixture(season), season.seed),
  );
  season = prep.startFinalPrep(season, 1000);
  state = { ...state, phase: "season", season };
  const team = seasonLib.nextFixture(season).home,
    lineup = state.lineups[team];
  const candidate = players.PLAYERS.find(
    (p) => !state.squads.flat().includes(p.id) && !squad.isOverseas(p),
  ).id;
  state.squads[team].push(candidate);
  const changed = prep.applyFinalImpact(state, team, candidate, 2000);
  assert.equal(changed.lineups[team].impact, candidate);
  assert.equal(changed.season.teams[team].impact, candidate);
  assert.ok(sim.effectiveXI(changed.season.teams[team]).includes(candidate));
  assert.equal(prep.applyFinalImpact(state, team, candidate, 61000), state);
  const paused = { ...state, roomPausedAt: 1000 };
  assert.equal(prep.applyFinalImpact(paused, team, candidate, 2000), paused);
  assert.equal(prep.applyFinalImpact(state, team, lineup.xi[0], 2000), state);
  assert.equal(
    prep.applyFinalImpact(state, team, "not-a-squad-player", 2000),
    state,
  );
});

test("relay reports channel outages and presence-track failures without an unhandled rejection", async () => {
  const { RelayPeer } = await vite.ssrLoadModule("/src/lib/relay.ts");
  let channel;
  class Channel {
    on() {
      return this;
    }
    subscribe(cb) {
      this.callback = cb;
      return this;
    }
    track() {
      return Promise.reject(new Error("offline"));
    }
  }
  const client = {
    channel() {
      return (channel = new Channel());
    },
    removeChannel: async () => {},
  };
  const peer = new RelayPeer("test-room", false, client),
    statuses = [],
    errors = [];
  peer.on("status", (s) => statuses.push(s));
  peer.on("error", (e) => errors.push(e));
  channel.callback("SUBSCRIBED");
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(statuses, ["connected", "reconnecting"]);
  assert.equal(errors[0].type, "network");
  channel.callback("CHANNEL_ERROR");
  assert.equal(statuses.at(-1), "reconnecting");
  peer.destroy();
});

test("delivery timeline reveals exactly one recorded ball at a time and supports old saves", async () => {
  const { matchTimeline, revealedTimeline, oldOverStep } = await vite.ssrLoadModule("/src/lib/match-timeline.ts");
  const { matchFlow } = await vite.ssrLoadModule("/src/lib/overs.ts");
  const ball = (runs, extra = null) => ({ batterId: players.PLAYERS[0].id, bowlerId: players.PLAYERS[11].id, runs, extra, wicket: false });
  const make = (teamId) => ({ teamId, runs: 120, wickets: 0, balls: 120, batting: [], bowling: [], deliveries: Array.from({ length: 120 }, () => ball(1)) });
  const match = { id: 'timeline', innings: [make(0), make(1)] };
  const flow = matchTimeline(match);
  assert.equal(flow.length, 240);
  for (let step = 0; step <= 240; step++) {
    const shown = revealedTimeline(flow, step);
    assert.equal(shown.flatMap(o => o.deliveries ?? []).length, step);
    if (step) assert.equal(shown.at(-1).runs, step <= 120 ? step : step - 120);
  }
  assert.equal(oldOverStep(match, 1), 6);
  assert.equal(oldOverStep(match, 40), 241);
  assert.equal(matchFlow(match).length, 40);
  const wide = { ...match, innings: [{ ...make(0), runs: 121, deliveries: [ball(1, 'wide'), ...make(0).deliveries] }, make(1)] };
  const wideFlow = matchTimeline(wide);
  assert.equal(wideFlow[0].balls, 0);
  assert.equal(wideFlow[1].balls, 1);
  const legacy = { ...match, innings: match.innings.map(({ deliveries, ...inn }) => inn) };
  assert.equal(matchTimeline(legacy).length, 40);
  assert.equal(oldOverStep(legacy, 40), 41);
});

test("stadium geometry stays finite and fielders remain within the ground", async () => {
  const { FIELDERS, shotTarget, ballPosition } = await vite.ssrLoadModule("/src/lib/stadium-geometry.ts");
  assert.equal(FIELDERS.length, 11);
  FIELDERS.forEach(({ x, y }) => assert.ok(((x - .5) / .45) ** 2 + ((y - .5) / .36) ** 2 <= 1));
  for (const runs of [0, 1, 2, 4, 6]) for (let i = 0; i < 100; i++) {
    const ball = { batterId: 'a', bowlerId: 'b', runs, extra: null, wicket: false };
    assert.deepEqual(shotTarget(ball, String(i)), shotTarget(ball, String(i)));
    for (const t of [0, .4, .75, 1]) { const p = ballPosition(ball, String(i), t); assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1); }
  }
});

test("HUD uses only revealed balls and counts wide extras without advancing legal balls", async () => {
  const { matchTimeline, revealedTimeline } = await vite.ssrLoadModule("/src/lib/match-timeline.ts");
  const { hudModel } = await vite.ssrLoadModule("/src/lib/hud-model.ts");
  const b = (runs, extra = null) => ({ batterId: 'a', bowlerId: 'b', runs, extra, wicket: false });
  const innings = (teamId, deliveries) => ({ teamId, runs: deliveries.reduce((n,d)=>n+d.runs,0), balls: deliveries.filter(d=>!d.extra).length, wickets: 0, batting: [], bowling: [], deliveries });
  const match = { id:'hud', innings:[innings(0,[b(1,'wide'), b(4), b(6)]), innings(1,[b(2)])] };
  const flow = matchTimeline(match);
  const first = hudModel(revealedTimeline(flow,1));
  assert.equal(first.extras,1); assert.equal(first.current.balls,0); assert.equal(first.dots[0].value,'WD');
  assert.equal(first.dots.length,1); assert.equal(first.commentary.ball.extra,'wide');
  const second = hudModel(revealedTimeline(flow,2));
  assert.equal(second.current.runs,5); assert.equal(second.current.balls,1); assert.equal(second.dots.length,2);
  assert.equal(second.commentary.ball.runs,4); assert.equal(second.dots.some(d => d.value === '6'),false);
  const fifty=Array.from({length:12},()=>b(4)).concat([b(2)]);
  const milestoneMatch={...match,innings:[innings(0,fifty),innings(1,[b(2)])]};
  assert.equal(hudModel(revealedTimeline(matchTimeline(milestoneMatch),13)).milestone.label,'reaches 50 runs');
  const wickets=Array.from({length:5},()=>({...b(0),wicket:true}));
  const wicketInn={...innings(0,wickets),wickets:5};
  const wicketMatch={...match,innings:[wicketInn,innings(1,[b(2)])]};
  assert.equal(hudModel(revealedTimeline(matchTimeline(wicketMatch),5)).milestone.label,'takes five wickets');
});

test("match analysis reconciles over totals and poster reflects the completed score", async () => {
  const { matchAnalysis } = await vite.ssrLoadModule("/src/lib/match-analysis.ts");
  const { matchPosterData } = await vite.ssrLoadModule("/src/lib/match-poster.ts");
  const makeTeam = (id, start) => ({ id, name:`Team ${id}`, xi:players.PLAYERS.slice(start,start+11).map(p=>p.id), city:'City', venue:'Ground', pitch:'Balanced' });
  const match = sim.simulateMatch([makeTeam(0,0),makeTeam(1,11)], {id:'analysis',stage:'league',round:1,home:0,away:1}, 'analysis');
  const analysis = matchAnalysis(match);
  assert.equal(analysis.legacy,false);
  for (const [i,inn] of match.innings.entries()) {
    const overs=analysis.overs.filter(o=>o.innings===i);
    assert.equal(overs.reduce((n,o)=>n+o.runs,0),inn.runs);
    assert.equal(overs.reduce((n,o)=>n+o.wickets,0),inn.wickets);
    assert.equal(overs.at(-1).cumulative,inn.runs);
  }
  analysis.shots.forEach(shot => { assert.ok(shot.x>=0&&shot.x<=1&&shot.y>=0&&shot.y<=1); });
  assert.equal(analysis.sectors.reduce((n,s)=>n+s.runs,0), analysis.shots.reduce((n,s)=>n+s.runs,0));
  assert.equal(analysis.sectors.reduce((n,s)=>n+s.shots,0), analysis.shots.length);
  match.innings.flatMap(inn=>inn.deliveries).filter(ball=>ball.shotAngleDeg !== undefined).forEach(ball=>{ assert.ok(ball.shotAngleDeg>=0&&ball.shotAngleDeg<360); assert.ok(ball.shotLength>=0&&ball.shotLength<=1); });
  assert.deepEqual(analysis,matchAnalysis(match));
  const poster=matchPosterData(match,['A','B'],['#123456','#654321']);
  assert.equal(poster.result,match.result);
  assert.equal(poster.teams[0].score,`${match.innings[0].runs}/${match.innings[0].wickets}`);
  const legacy={...match,innings:match.innings.map(({deliveries,...rest})=>rest)};
  assert.equal(matchAnalysis(legacy).legacy,true); assert.equal(matchAnalysis(legacy).shots.length,0);
});

test("completed innings archive round-trips deliveries and stays bounded across a season", async () => {
  const { archiveInnings, restoreInnings } = await vite.ssrLoadModule("/src/lib/delivery-archive.ts");
  const { matchAnalysis } = await vite.ssrLoadModule("/src/lib/match-analysis.ts");
  const seasonLib = await vite.ssrLoadModule("/src/lib/season.ts");
  const makeTeam = (id, start) => ({ id, name:`Team ${id}`, xi:players.PLAYERS.slice(start,start+11).map(p=>p.id), city:'City', venue:'Ground', pitch:'Balanced' });
  const sides = [makeTeam(0,0),makeTeam(1,11)], fixture={id:'archive',stage:'league',round:1,home:0,away:1};
  const match = sim.simulateMatch(sides,fixture,'archive');
  const archived = { ...match, innings: match.innings.map((inn,i)=>archiveInnings(inn,match.id,i)) };
  archived.innings.forEach((inn,i)=>{ assert.equal(inn.deliveries,undefined); assert.deepEqual(restoreInnings(inn,match.id,i).deliveries,match.innings[i].deliveries); });
  assert.deepEqual(matchAnalysis(archived),matchAnalysis(match));
  assert.ok(JSON.stringify(archived).length < JSON.stringify(match).length / 2);
  const broken={...archived.innings[0],deliveryArchive:'d1:???'};
  assert.equal(restoreInnings(broken,match.id,0).deliveries,undefined);
  const changed={...match.innings[0],deliveries:match.innings[0].deliveries.map((d,i)=>i ? d : {...d, custom:'keep'})};
  assert.equal(archiveInnings(changed,match.id,0),changed);
  let season=seasonLib.createSeason(sides,'archive','classic');
  const first=sim.simulateMatch(sides,seasonLib.nextFixture(season),'archive'); season=seasonLib.recordMatch(season,first);
  const second=sim.simulateMatch(sides,seasonLib.nextFixture(season),'archive'); season=seasonLib.recordMatch(season,second);
  assert.deepEqual(matchAnalysis(season.matches[0]),matchAnalysis(first));
});

test("match preferences fall back safely and restore supported settings", async () => {
  const { readMatchPreferences } = await vite.ssrLoadModule("/src/lib/match-preferences.ts");
  assert.deepEqual(readMatchPreferences(), { rate:1, lite:false, night:true, view:'watch' });
  const old=globalThis.localStorage;
  try {
    const values=new Map([['ipl-match-rate','4'],['ipl-match-lite','1'],['ipl-match-night','0'],['ipl-match-view','cinema']]);
    globalThis.localStorage={getItem:key=>values.get(key)??null};
    assert.deepEqual(readMatchPreferences(),{rate:4,lite:true,night:false,view:'cinema'});
    values.set('ipl-match-rate','999'); values.set('ipl-match-view','bad');
    assert.deepEqual(readMatchPreferences(),{rate:1,lite:true,night:false,view:'watch'});
    globalThis.localStorage={getItem(){throw Error('blocked')}};
    assert.deepEqual(readMatchPreferences(),{rate:1,lite:false,night:true,view:'watch'});
  } finally { if (old === undefined) delete globalThis.localStorage; else globalThis.localStorage=old; }
});

test("open pass can be undone only by its seat during the four-second window", async () => {
  const { applyOpenGuestAction } = await vite.ssrLoadModule("/src/lib/room.ts");
  const { guestClockSnapshot } = await vite.ssrLoadModule("/src/lib/auction-clock.ts");
  const { pauseRoomForOutage, resumeRoomAfterOutage } = await vite.ssrLoadModule("/src/lib/room-pause.ts");
  const initial = auction.createGame({ teams: [0, 1, 2].map(teams.emptyTeam), purse: 120, maxSquad: 12, mode: "open", pool: "mixed", showRatings: true, bidTimer: 10 });
  const now = Date.now();
  const passed = auction.passLot(initial, 1, now);
  assert.ok(passed.passed.includes(1));
  assert.equal(passed.passUndoUntil[1], now + 4000);
  assert.equal(auction.undoPassLot(passed, 1, now + 4000), passed);
  assert.equal(auction.undoPassLot(passed, 2, now + 1), passed);
  const undone = auction.undoPassLot(passed, 1, now + 1);
  assert.ok(!undone.passed.includes(1));
  assert.equal(undone.openClock.deadlineMs, passed.openClock.deadlineMs);
  const intent = { ...passed, undoPassRequest: { teamId: 1, lotIndex: passed.lotIndex, generation: passed.passUndoGeneration[1] } };
  assert.equal(applyOpenGuestAction(passed, 2, intent), passed);
  assert.equal(applyOpenGuestAction(passed, 1, { ...intent, undoPassRequest: { teamId: 1, lotIndex: passed.lotIndex + 1, generation: passed.passUndoGeneration[1] } }), passed);
  const accepted = applyOpenGuestAction(passed, 1, intent);
  assert.ok(!accepted.passed.includes(1));
  assert.equal(accepted.undoPassRequest, undefined);
  const passedAgain = auction.passLot(accepted, 1);
  assert.equal(applyOpenGuestAction(passedAgain, 1, intent), passedAgain);
  assert.equal(guestClockSnapshot(passed, now, now + 1000).passUndoUntil[1], now + 5000);
  assert.equal(resumeRoomAfterOutage(pauseRoomForOutage(passed, now + 500), now + 2500).passUndoUntil[1], now + 6000);
  assert.equal(auction.unsoldLot(passed).passUndoUntil, undefined);
});

test("relay discards invalid or oversized packets without closing a healthy link", async () => {
  const { RelayLink } = await vite.ssrLoadModule("/src/lib/relay.ts");
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const link = new RelayLink("friend", {
    id: "host",
    post: async () => {},
    remove: () => {},
  });
  const received = [],
    errors = [];
  link.on("data", (value) => received.push(value));
  link.on("error", (error) => errors.push(error.message));
  link.ready(key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const fields = { t: "data", from: "friend", to: "host", messageId: "one", part: 0, total: 1 };
  const additionalData = new TextEncoder().encode(JSON.stringify(['room-v3', fields.t, fields.from, fields.to, fields.messageId, fields.part, fields.total]));
  const payload = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData }, key, new TextEncoder().encode("still connected"),
  );
  const base = { ...fields, iv: Buffer.from(iv).toString("base64"), payload: Buffer.from(payload).toString("base64") };
  link.receive({ ...base, total: 25 });
  link.receive({ ...base, total: 1, payload: "not-base64!" });
  link.receive({ ...base, total: 1 });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(received, ["still connected"]);
  assert.equal(link.open, true);
  link.send("x".repeat(24 * 48_000 + 1));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(link.open, true);
  assert.match(errors[0], /too large/);
  link.end();
});

test("encrypted server relay supports simultaneous friends without revealing private bids", async () => {
  const { RelayPeer } = await vite.ssrLoadModule("/src/lib/relay.ts");
  const { createHost, joinRoom } = await vite.ssrLoadModule("/src/lib/room.ts");
  const groups = new Map(),
    wires = [],
    channels = [];
  class Channel {
    constructor(topic, opts) {
      this.topic = topic;
      this.id = opts.config.presence.key;
      this.listeners = [];
      this.state = null;
    }
    on(kind, filter, cb) {
      this.listeners.push({ kind, filter, cb });
      return this;
    }
    fire(kind, name, value) {
      this.listeners
        .filter((x) => x.kind === kind && x.filter.event === name)
        .forEach((x) => x.cb(value));
    }
    subscribe(cb) {
      this.status = cb;
      queueMicrotask(() => {
        if (!groups.has(this.topic)) groups.set(this.topic, new Set());
        groups.get(this.topic).add(this);
        cb("SUBSCRIBED");
        this.sync();
      });
      return this;
    }
    sync() {
      for (const ch of groups.get(this.topic) ?? [])
        queueMicrotask(() => ch.fire("presence", "sync", {}));
    }
    async track(data) {
      this.state = data;
      this.sync();
      return "ok";
    }
    presenceState() {
      const states = {};
      for (const c of groups.get(this.topic) ?? [])
        if (c.state) states[c.id] = [c.state];
      return states;
    }
    async send({ event, payload }) {
      wires.push(payload);
      for (const ch of groups.get(this.topic) ?? [])
        if (ch !== this)
          queueMicrotask(() => ch.fire("broadcast", event, { payload }));
      return "ok";
    }
    remove() {
      groups.get(this.topic)?.delete(this);
      this.sync();
    }
  }
  const client = () => ({
    channel: (topic, opts) => {
      const channel = new Channel(topic, opts);
      channels.push(channel);
      return channel;
    },
    removeChannel: async (ch) => {
      ch.remove();
      return "ok";
    },
  });
  const wait = async (fn, why) => {
    for (let i = 0; i < 300; i++) {
      if (fn()) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail(why);
  };
  const teamList = Array.from({ length: 5 }, (_, i) => ({
    name: `Team ${i}`,
    color: "#aaa",
  }));
  let hostLobby,
    errs = [];
  const host = await createHost(
    teamList,
    {
      hostTeam: 0,
      hostName: "Host",
      onLobby: (l) => (hostLobby = l),
      onState: () => {},
      onError: (e) => errs.push(e),
    },
    undefined,
    (id) => new RelayPeer(id, true, client()),
  );
  assert.match(host.code, /^[0-9A-HJ-NP-Z]{4}$/);
  const guests = Array.from({ length: 4 }, (_, i) => {
    let state = { lobby: null, received: [] };
    let room = joinRoom(
      host.code,
      `Friend${i}`,
      {
        onLobby: (l) => (state.lobby = l),
        onState: (s) => state.received.push(s),
        onError: (e) => errs.push(e),
        onDeny: (e) => errs.push(e),
        onClose: () => {},
      },
      () => new RelayPeer("iplarena26-" + host.code, false, client()),
    );
    return { state, room };
  });
  await wait(
    () => guests.every((g) => g.state.lobby),
    "all guests receive lobby",
  );
  for (let i = 0; i < 4; i++) guests[i].room.pick(i + 1);
  await wait(
    () =>
      host.seats().length === 4 &&
      guests.every((g) => g.state.lobby?.me !== null),
    "all four guests claim teams",
  );
  let state = auction.createGame({
    teams: Array.from({ length: 5 }, (_, i) => teams.emptyTeam(i)),
    purse: 120,
    maxSquad: 12,
    mode: "sealed",
    pool: "mixed",
    showRatings: true,
    bidTimer: 10,
  });
  state = { ...state, sealedBids: { 1: 9, 2: 10 }, revealed: false };
  host.broadcast(state);
  await wait(
    () => guests.every((g) => g.state.received.length === 1),
    "all four guests receive game",
  );
  assert.equal(guests[0].state.received[0].sealedBids[1], 9);
  assert.equal(guests[0].state.received[0].sealedBids[2], -1);
  assert.ok(
    wires
      .filter((x) => x.t === "data")
      .every(
        (x) =>
          typeof x.payload === "string" &&
          !JSON.stringify(x).includes("sealedBids"),
      ),
  );
  const large = { ...state, largeTestValue: "हेलो 🏏".repeat(40000) };
  host.broadcast(large);
  await wait(
    () => guests.every((g) => g.state.received.length === 2),
    "large snapshots arrive in ordered chunks",
  );
  assert.equal(
    guests[0].state.received[1].largeTestValue,
    large.largeTestValue,
  );
  assert.ok(
    wires
      .filter((x) => x.t === "data")
      .every((x) => JSON.stringify(x).length < 70000),
  );
  assert.deepEqual(errs, []);
  assert.equal(hostLobby.pending, 0);
  // Simulate one guest's Realtime channel dropping, then coming back. The
  // existing encrypted link must be rebuilt and the claimed seat reclaimed.
  const offline = channels[1];
  offline.state = null;
  offline.remove();
  offline.status("CHANNEL_ERROR");
  await wait(() => host.seats().length === 3, "host observes a dropped guest");
  const afterDrop = { ...state, largeTestValue: "fresh state after reconnect" };
  host.broadcast(afterDrop);
  groups.get(offline.topic).add(offline);
  offline.status("SUBSCRIBED");
  offline.sync();
  await wait(
    () =>
      host.seats().length === 4 &&
      guests[0].state.received.at(-1)?.largeTestValue ===
        "fresh state after reconnect",
    "guest reclaims seat and receives fresh snapshot",
  );
  assert.equal(guests[0].state.lobby.me, 1);
  assert.ok(errs.every((message) => /room server|internet/i.test(message)));
  guests.forEach((g) => g.room.leave());
  host.close();
});

test("playback persistence coalesces only routine ticks and flushes explicit changes", async () => {
  const { routinePlaybackTick, createPersistenceQueue } = await vite.ssrLoadModule('/src/lib/persistence-queue.ts');
  const previous = { phase: 'season', season: {}, matchPlayback: { matchId: 'm', step: 3, auto: true, rate: 1, view: 'cinema', unit: 'delivery' } };
  const next = { ...previous, matchPlayback: { ...previous.matchPlayback, step: 4 } };
  assert.equal(routinePlaybackTick(previous, next), true);
  assert.equal(routinePlaybackTick(previous, { ...next, season: {} }), false);
  assert.equal(routinePlaybackTick(previous, { ...next, matchPlayback: { ...next.matchPlayback, auto: false } }), false);
  assert.equal(routinePlaybackTick(previous, { ...next, matchPlayback: { ...next.matchPlayback, rate: 4 } }), false);
  assert.equal(routinePlaybackTick(previous, { ...next, matchPlayback: { ...next.matchPlayback, step: 8 } }), false);
  const saved = [];
  const queue = createPersistenceQueue(value => saved.push(value), 10);
  queue.submit(1, true); queue.submit(2, true);
  assert.deepEqual(saved, []);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(saved, [2]);
  queue.submit(3, true); queue.submit(4, false);
  assert.deepEqual(saved, [2, 4]);
  queue.submit(5, true); queue.flush(); queue.flush();
  assert.deepEqual(saved, [2, 4, 5]);
  queue.submit(6, true); queue.clear(); queue.flush();
  assert.deepEqual(saved, [2, 4, 5]);
});

test('relay binds chunk routing and close frames to the established link and retains interleaved messages', async () => {
  const { RelayLink } = await vite.ssrLoadModule('/src/lib/relay.ts');
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const link = new RelayLink('friend', { id: 'host', post: async () => {}, remove: () => {} });
  const received = []; link.on('data', data => received.push(data)); link.ready(key);
  const frame = async (type, id, part, total, text) => {
    const m = { t: type, from: 'friend', to: 'host', messageId: id, part, total };
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const additionalData = new TextEncoder().encode(JSON.stringify(['room-v3', m.t, m.from, m.to, m.messageId, m.part, m.total]));
    const payload = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, new TextEncoder().encode(text));
    return { ...m, iv: Buffer.from(iv).toString('base64'), payload: Buffer.from(payload).toString('base64') };
  };
  const a0 = await frame('data', 'a', 0, 2, 'first '), a1 = await frame('data', 'a', 1, 2, 'message');
  const b0 = await frame('data', 'b', 0, 2, 'second '), b1 = await frame('data', 'b', 1, 2, 'message');
  link.receive(a0); link.receive(b0); link.receive({ ...a1, messageId: 'b' });
  link.receive(a1); link.receive(b1);
  link.receive({ t: 'bye', from: 'friend', to: 'host' });
  link.receive({ ...a0, t: 'bye' });
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(received, ['first message', 'second message']);
  assert.equal(link.open, true);
  link.receive(await frame('bye', 'closing', 0, 1, 'bye'));
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(link.open, false);
});


test("frame pacing adapts without collecting data unless observed", async () => {
  const { createFramePacer, summarizeFrames, observeCanvasFrames, publishCanvasFrame, canvasFrameObserved } = await vite.ssrLoadModule('/src/lib/frame-pacer.ts');
  const pacer = createFramePacer(); assert.equal(pacer.fps, 60);
  for (let i = 0; i < 6; i++) pacer.observe(30, 2);
  assert.equal(pacer.fps, 30);
  for (let i = 0; i < 120; i++) pacer.observe(16.7, 2);
  assert.equal(pacer.fps, 60);
  assert.equal(canvasFrameObserved(), false);
  const received = [], stop = observeCanvasFrames(s => received.push(s));
  publishCanvasFrame({ at: 10, drawMs: 2, ceiling: 60 }); stop();
  assert.equal(received.length, 1); assert.equal(canvasFrameObserved(), false);
  const summary = summarizeFrames([{at:0,drawMs:2,ceiling:60},{at:16,drawMs:3,ceiling:60},{at:1016,drawMs:1,ceiling:60},{at:1049,drawMs:4,ceiling:30}]);
  assert.equal(summary.samples, 2); assert.equal(summary.medianMs, 16); assert.equal(summary.reducedCeiling, true);
});

test('established guests wait for the transport before retrying an outage', async t => {
  const { EventEmitter } = await import('node:events');
  const { joinRoom } = await vite.ssrLoadModule('/src/lib/room.ts');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const links = [];
  class Link extends EventEmitter {
    constructor() { super(); this.open = true; }
    send() {}
    close() { if (this.open) { this.open = false; this.emit('close'); } }
  }
  class Peer extends EventEmitter {
    connect() { const link = new Link(); links.push(link); return link; }
    destroy() {}
  }
  const peer = new Peer(), statuses = [];
  const room = joinRoom('ABCD', 'Guest', { onLobby() {}, onState() {}, onError() {}, onDeny() {}, onClose() { assert.fail('guest was dropped'); }, onStatus(s) { statuses.push(s); } }, () => peer);
  peer.emit('open'); links[0].emit('open');
  links[0].emit('data', JSON.stringify({ t:'lobby', lobby:{ teams:[], me:1, pending:0 } }));
  peer.emit('status', 'reconnecting');
  for (let i = 0; i < 10; i++) { t.mock.timers.tick(1600); peer.emit('status', 'reconnecting'); }
  assert.equal(links.length, 1, 'do not reconnect on an offline transport');
  peer.emit('status', 'connected'); t.mock.timers.tick(1);
  assert.equal(links.length, 2); links[1].emit('open');
  assert.equal(statuses.at(-1), 'reconnecting');
  links[1].emit('data', JSON.stringify({ t:'lobby', lobby:{ teams:[], me:1, pending:0 } }));
  assert.equal(statuses.at(-1), 'connected'); room.leave();
});

test('commentary speaks cricket money in English, Hinglish and Hindi', async () => {
  const { amountWords, bidLine, saleLine, unsoldLine, playerLine } = await vite.ssrLoadModule('/src/lib/commentary.ts');
  assert.equal(amountWords(2.4, 'en'), 'two crore forty lakh');
  assert.equal(amountWords(0.5, 'en'), 'fifty lakh');
  assert.equal(amountWords(1.25, 'en'), 'one crore twenty-five lakh');
  assert.equal(amountWords(2.4, 'hinglish'), 'do crore chalis lakh');
  assert.equal(amountWords(2.4, 'hi'), 'दो करोड़ चालीस लाख');
  assert.equal(amountWords(0.75, 'hi'), 'पचहत्तर लाख');
  assert.equal(bidLine(2.4, 'Mumbai Indians', 'en'), 'two crore forty lakh to Mumbai Indians.');
  assert.equal(bidLine(2.4, 'Mumbai Indians', 'hi'), 'दो करोड़ चालीस लाख, मुंबई इंडियंस के नाम।');
  assert.ok(saleLine(2.4, 'Mumbai Indians', 'hinglish').includes('Bik gaya Mumbai Indians ko, do crore chalis lakh mein'));
  assert.ok(saleLine(2.4, 'Mumbai Indians', 'hi').includes('बिक गया मुंबई इंडियंस को'));
  assert.equal(unsoldLine('hi'), 'अनसोल्ड! अगला खिलाड़ी।');
  assert.equal(playerLine('Virat Kohli', 'hinglish'), 'Agla khiladi, Virat Kohli.');
});

test('Drive player-card artwork is bundled for every available player card and added players stay unique', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const map = JSON.parse(fs.readFileSync('src/data/uploaded-player-card-art.json', 'utf8'));
  const assets = Object.values(map);
  assert.equal(assets.length, 293);
  assert.equal(new Set(assets).size, assets.length);
  for (const asset of assets) assert.ok(fs.existsSync(path.join('public', asset.slice(1))), `Missing uploaded card ${asset}`);
  const added = JSON.parse(fs.readFileSync('src/data/player-card-additions.json', 'utf8'));
  const addedNames = added.map(({ name }) => name);
  assert.deepEqual(addedNames.slice(0, 6), ['Harshit Rana', 'Sai Kishore', 'Shashank Singh', 'Mohit Sharma', 'Ashutosh Sharma', 'Yash Thakur']);
  assert.equal(new Set(addedNames).size, addedNames.length, 'Added player cards must have unique names');
  for (const name of ['Ayush Mhatre', 'Kartik Sharma', 'Dewald Brevis', 'Prashant Veer', 'Naman Dhir', 'AM Ghazanfar', 'Ashwani Kumar', 'Jitesh Sharma', 'Suyash Sharma', 'Finn Allen', 'Harpreet Brar', 'Shahrukh Khan', 'Rahul Tewatia', 'Ayush Badoni', 'Abdul Samad', 'Digvesh Rathi', 'Pathum Nissanka', 'Vipraj Nigam', 'Auqib Nabi', 'Lhuan-dre Pretorius', 'Tushar Deshpande', 'Nitish Kumar Reddy', 'Aniket Verma', 'Harsh Dubey']) assert.ok(addedNames.includes(name), `Missing rating card data for ${name}`);
});

test('Roulette pool has ten franchise groups with 15 unique rated players and the requested roster balance each', async () => {
  const fs = await import('node:fs');
  const pool = JSON.parse(fs.readFileSync('data/roulette-pool.json', 'utf8'));
  const additions = JSON.parse(fs.readFileSync('src/data/player-card-additions.json', 'utf8'));
  const base = JSON.parse(fs.readFileSync('src/data/players.json', 'utf8'));
  const available = new Set([...base, ...additions].map(({ name }) => name));
  assert.equal(pool.length, 150);
  assert.equal(new Set(pool.map(({ team, name }) => `${team}:${name}`)).size, 150);
  assert.equal(new Set(pool.map(({ name }) => name)).size, 150, 'a player can only appear once across the franchise wheel');
  const teams = [...new Set(pool.map(({ team }) => team))];
  assert.equal(teams.length, 10);
  for (const team of teams) {
    const group = pool.filter((entry) => entry.team === team);
    assert.equal(group.length, 15, `${team} must have 15 players`);
    assert.deepEqual(Object.fromEntries(['Wicketkeeper', 'Batter', 'All-rounder', 'Bowler'].map((role) => [role, group.filter((p) => p.role === role).length])), { Wicketkeeper: 2, Batter: 5, 'All-rounder': 3, Bowler: 5 });
    for (const player of group) {
      assert.ok(available.has(player.name), `Missing player card data: ${player.name}`);
      assert.ok(Number.isInteger(player.rating) && player.rating >= 1 && player.rating <= 100);
    }
  }
});
