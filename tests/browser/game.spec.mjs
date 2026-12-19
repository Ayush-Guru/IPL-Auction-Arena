import { test, expect } from '@playwright/test';

async function seedAuction(page, mode = 'open') {
  await page.goto('/');
  await page.evaluate(async (mode) => {
    localStorage.clear();
    localStorage.setItem('ipl-auction-guide-v1', '1');
    const a = await import('/src/lib/auction.ts'), teams = await import('/src/data/teams.ts');
    const sides = [0, 1].map(teams.emptyTeam); sides.forEach(team => { team.bot = false; });
    const game = a.createGame({ teams: sides, purse: 120, maxSquad: 12, mode, pool: 'mixed', showRatings: true, bidTimer: 30, duelSeconds: 30 });
    if (mode === 'open') game.openClock = { deadlineMs: null, remainingMs: 30000 };
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  }, mode);
  await page.reload();
}

async function seedMatch(page) {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear(); localStorage.setItem('ipl-auction-guide-v1', '1');
    const a = await import('/src/lib/auction.ts'), teams = await import('/src/data/teams.ts'), sq = await import('/src/lib/squad.ts'), sl = await import('/src/lib/season.ts'), sim = await import('/src/lib/sim.ts');
    let game = a.createGame({ teams: [0, 1].map(teams.emptyTeam), purse: 120, maxSquad: 12, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 10 });
    while (game.phase === 'auction') game = a.skipSet(game);
    game.lineups = game.squads.map(sq.pickLineup);
    const sides = game.teams.map((t, id) => ({ id, name: t.name, ...game.lineups[id], city: t.city, venue: t.venue, pitch: t.pitch }));
    let season = sl.createSeason(sides, 'browser-season', 'classic');
    season = sl.recordMatch(season, sim.simulateMatch(sides, sl.nextFixture(season), season.seed));
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify({ ...game, phase: 'season', season }));
  });
  await page.reload();
}

async function noOverflowOrSmallButtons(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const small = await page.locator('button:visible').evaluateAll(buttons => buttons.map(button => ({ name: (button.innerText || button.getAttribute('aria-label') || '').trim(), width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })).filter(b => b.width < 43.5 || b.height < 43.5));
  expect(small).toEqual([]);
}

test('open auction has one bid path, accessible sheets and real pass undo', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await seedAuction(page);
  const controls = page.getByLabel('Your bid controls');
  await expect(controls.locator('.simplified-primary')).toHaveCount(1);
  await noOverflowOrSmallButtons(page);
  await controls.getByRole('button', { name: 'Change bid increment' }).click();
  await controls.getByRole('button', { name: '+1', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('ipl-bid-increment'))).toBe('1');
  await controls.getByRole('button', { name: 'Custom' }).click();
  const custom = page.getByRole('dialog', { name: 'Custom bid' });
  await custom.getByLabel('Exact total').fill('3');
  await expect(custom.getByLabel('Bid purse preview')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(custom).toHaveCount(0);
  await expect(controls.getByRole('button', { name: 'Custom' })).toBeFocused();
  await controls.getByRole('button', { name: 'Pass', exact: true }).click();
  await controls.getByRole('button', { name: 'Undo' }).click();
  await expect(controls.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await controls.locator('.simplified-primary').dblclick({ delay: 10, force: true }).catch(() => {});
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).openBidHistory.length)).toBe(1);
  expect(errors).toEqual([]);
});

for (const mode of ['sealed', 'duel']) test(`${mode} maximum bid is confirmed privately`, async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await seedAuction(page, mode);
  if (mode === 'duel') await page.locator('.duel-card').first().click();
  await noOverflowOrSmallButtons(page);
  await page.getByRole('button', { name: /^Max ·/ }).click();
  const dialog = page.getByRole('dialog', { name: mode === 'duel' ? 'Confirm maximum secret bid' : 'Confirm maximum bid' });
  await expect(dialog.getByLabel('Bid purse preview')).toBeVisible();
  await dialog.getByRole('button', { name: /^Confirm/ }).click();
  await expect.poll(() => page.evaluate(mode => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); return mode === 'duel' ? Boolean(s.duelBids?.[0]) : s.sealedBids?.[0] !== undefined; }, mode)).toBe(true);
  expect(errors).toEqual([]);
});

test('ball-by-ball broadcast caches the ground, supports replay, analysis and poster download', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__groundPaints = 0;
    const original = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas?.dataset?.layer === 'ground') window.__groundPaints++;
      return original.apply(this, args);
    };
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
  });
  await seedMatch(page);
  await page.getByRole('button', { name: 'Cinema', exact: true }).click();
  await expect(page.locator('.broadcast-delivery').first()).toBeVisible();
  await page.getByRole('button', { name: '❚❚ Pause' }).click();
  await page.waitForTimeout(150); // allow the initial ResizeObserver notification to finish
  const canvas = page.locator('canvas[data-layer="ground"]');
  await expect(canvas).toHaveCount(1);
  const paints = await page.evaluate(() => window.__groundPaints);
  await page.getByRole('button', { name: 'Next ball →' }).click();
  await page.getByRole('button', { name: 'Next ball →' }).click();
  expect(await page.evaluate(() => window.__groundPaints)).toBe(paints);
  for (let i = 0; i < 40 && !await page.locator('.match-turning-points button').count(); i++) await page.getByRole('button', { name: 'Next ball →' }).click();
  await page.locator('.match-turning-points button').first().click();
  const replay = page.getByRole('dialog', { name: 'Highlight replay' });
  await expect(replay.locator('canvas')).toHaveCount(2);
  await page.keyboard.press('Escape'); await expect(replay).toHaveCount(0);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('ipl-match-rate'))).toBe('4');
  await page.getByRole('button', { name: 'Broadcast', exact: true }).click();
  await expect(page.locator('.canvas-stadium')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lite', exact: true }).click();
  await expect(canvas).toHaveCount(1);
  await noOverflowOrSmallButtons(page);
  await page.getByRole('button', { name: 'Skip to result ↗' }).click();
  await page.getByRole('button', { name: /VIEW FULL SCORECARD/ }).click();
  const scorecard = page.getByRole('dialog', { name: 'Match scorecard' });
  await scorecard.getByRole('tab', { name: 'Analysis' }).click();
  await expect(scorecard.getByRole('table', { name: 'Over-by-over data' })).toBeVisible();
  await expect(scorecard.locator('svg.analysis-chart')).toHaveCount(3);
  await scorecard.getByRole('tab', { name: 'Analysis' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(scorecard.getByRole('tab', { name: 'Scorecard' })).toHaveAttribute('aria-selected', 'true');
  const downloadPromise = page.waitForEvent('download');
  await scorecard.getByRole('button', { name: 'Share match poster' }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream(); const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const png = Buffer.concat(chunks);
  expect(png.readUInt32BE(16)).toBe(1080); expect(png.readUInt32BE(20)).toBe(1350);
  expect(errors).toEqual([]);
});

test('guide and result tabs support keyboard focus at 320px', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ipl-auction-guide-v1', '1'); });
  await page.reload();
  const help = page.getByRole('button', { name: 'How to play' });
  await help.click();
  const guide = page.getByRole('dialog', { name: 'How to play' });
  await expect(guide).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  expect(await guide.evaluate(root => root.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape'); await expect(guide).toHaveCount(0); await expect(help).toBeFocused();
  await page.evaluate(async () => {
    const a = await import('/src/lib/auction.ts'), t = await import('/src/data/teams.ts'), sq = await import('/src/lib/squad.ts'), sl = await import('/src/lib/season.ts'), sim = await import('/src/lib/sim.ts');
    let state = a.createGame({ teams: [0,1].map(t.emptyTeam), purse: 120, maxSquad: 12, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 30 });
    while (state.phase === 'auction') state = a.skipSet(state);
    const sides = state.teams.map((team, id) => ({ id, name: team.name, ...sq.pickLineup(state.squads[id]), city: team.city, venue: team.venue, pitch: team.pitch }));
    let season = sl.createSeason(sides, 'result-accessibility', 'classic', true);
    season = sl.recordMatch(season, sim.simulateMatch(sides, sl.nextFixture(season), season.seed));
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify({ ...state, phase: 'results', season }));
  });
  await page.reload();
  const overview = page.getByRole('tab', { name: 'Overview' }), past = page.getByRole('tab', { name: 'Past performance' });
  await overview.focus(); await page.keyboard.press('ArrowRight'); await expect(past).toBeFocused(); await expect(past).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Matches' }).focus(); await page.keyboard.press('Home');
  await page.getByRole('button', { name: /VIEW SCORECARD/ }).first().click();
  const scorecard = page.getByRole('dialog', { name: 'Match scorecard' });
  await expect(scorecard).toBeVisible(); await page.keyboard.press('Tab');
  expect(await scorecard.evaluate(root => root.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape'); await expect(scorecard).toHaveCount(0);
  await noOverflowOrSmallButtons(page); expect(errors).toEqual([]);
});

test('playable live match renders a ball with reduced motion', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear(); localStorage.setItem('ipl-auction-guide-v1', '1');
    const a = await import('/src/lib/auction.ts'), t = await import('/src/data/teams.ts'), sq = await import('/src/lib/squad.ts'), sl = await import('/src/lib/season.ts');
    let state = a.createGame({ teams: [0,1].map(t.emptyTeam), purse: 120, maxSquad: 12, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 10 });
    while (state.phase === 'auction') state = a.skipSet(state);
    state.lineups = state.squads.map(sq.pickLineup);
    const sides = state.teams.map((team, id) => ({ id, name: team.name, ...state.lineups[id], city: team.city, venue: team.venue, pitch: team.pitch }));
    const season = sl.createSeason(sides, 'browser-live', 'classic');
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify({ ...state, phase: 'season', season }));
  });
  await page.reload(); await page.getByRole('button', { name: 'Pause simulation' }).click();
  if (await page.getByRole('button', { name: 'Skip to result ↗' }).count()) await page.getByRole('button', { name: 'Skip to result ↗' }).click();
  await page.getByRole('button', { name: /Play (your match|the final) live/ }).click();
  await page.getByRole('button', { name: 'Heads', exact: true }).click();
  await expect.poll(async () => await page.locator('.canvas-stadium').count() + await page.getByRole('button', { name: /Bat first|Bowl first/i }).count()).toBeGreaterThan(0);
  const choose = page.getByRole('button', { name: /Bat first|Bowl first/i });
  if (await choose.count()) await choose.first().click();
  await expect(page.locator('.canvas-stadium canvas')).toHaveCount(2);
  if (await page.locator('.intent-btn.rotate').count()) await page.locator('.intent-btn.rotate').click();
  else { await page.locator('.bowler-card').first().click(); await page.getByRole('button', { name: 'Bowl one ball' }).click(); }
  await expect(page.locator('.live-balls .ball-chip').first()).toBeVisible();
  await noOverflowOrSmallButtons(page); expect(errors).toEqual([]);
});

test('replay animation suspends in hidden tabs and follows reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    window.__replayFrames = 0;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas?.dataset?.layer === 'actors' && this.canvas.closest('.replay-dialog')) window.__replayFrames++;
      return clear.apply(this, args);
    };
  });
  await seedMatch(page);
  await page.getByRole('button', { name: 'Cinema', exact: true }).click();
  await page.getByRole('button', { name: '❚❚ Pause' }).click();
  for (let i = 0; i < 40 && !await page.locator('.match-turning-points button').count(); i++) await page.getByRole('button', { name: 'Next ball →' }).click();
  await page.locator('.match-turning-points button').first().click();
  const replay = page.getByRole('dialog', { name: 'Highlight replay' }); await expect(replay).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const hiddenFrames = await page.evaluate(() => window.__replayFrames);
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__replayFrames)).toBe(hiddenFrames);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => page.evaluate(() => window.__replayFrames)).toBeGreaterThan(hiddenFrames + 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(80);
  const reducedFrames = await page.evaluate(() => window.__replayFrames);
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__replayFrames)).toBe(reducedFrames);
  await page.keyboard.press('Escape'); await expect(replay).toHaveCount(0);
});
