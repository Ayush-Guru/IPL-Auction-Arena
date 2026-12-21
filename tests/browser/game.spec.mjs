import { test, expect } from '@playwright/test';

async function seedAuction(page, mode = 'open', showRatings = true) {
  await page.goto('/');
  await page.evaluate(async ({ mode, showRatings }) => {
    localStorage.clear();
    localStorage.setItem('ipl-auction-guide-v1', '1');
    const a = await import('/src/lib/auction.ts'), teams = await import('/src/data/teams.ts');
    const sides = [0, 1].map(teams.emptyTeam); sides.forEach(team => { team.bot = false; });
    const game = a.createGame({ teams: sides, purse: 120, maxSquad: 12, mode, pool: mode === 'draft' ? 'goated' : 'mixed', showRatings, bidTimer: 30, duelSeconds: 30 });
    if (mode === 'open') game.openClock = { deadlineMs: null, remainingMs: 30000 };
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  }, { mode, showRatings });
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

for (const width of [320, 390]) test(`open bidding bar stays in the viewport at ${width}px without covering the last content`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await seedAuction(page);
  const bar = page.getByLabel('Your bid controls');
  const assertInViewport = async () => {
    const box = await bar.evaluate(element => { const r = element.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width, height: r.height, viewport: innerHeight, position: getComputedStyle(element).position }; });
    expect(box.position).toBe('fixed');
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(box.viewport + 0.5);
    expect(box.width).toBe(width);
  };
  await assertInViewport(); // no scrolling or clicks before this assertion
  await page.waitForTimeout(500); // also verify after the entrance animation has ended
  await assertInViewport();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await assertInViewport();
  await bar.getByRole('button', { name: 'Pass', exact: true }).click();
  await expect(bar.getByRole('button', { name: 'Undo' })).toBeVisible();
  await bar.getByRole('button', { name: 'Change bid increment' }).click();
  await assertInViewport();
  await expect.poll(async () => page.evaluate(() => {
    const footer = document.querySelector('.matchroom-footer').getBoundingClientRect();
    const bar = document.querySelector('.simplified-bid-controls').getBoundingClientRect();
    return footer.bottom <= bar.top + 1;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  const liveHeader = page.locator('.matchroom-live');
  const dimensions = await liveHeader.evaluate(el => ({ client: el.clientHeight, line: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  expect(dimensions.client).toBeLessThanOrEqual(dimensions.line * 1.6);
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
});

test('320px stadium caption is legible and heading labels stay on one line', async ({ page }) => {
  await seedMatch(page); await page.getByRole('button', { name: 'Cinema', exact: true }).click();
  await expect(page.locator('.stadium-caption > b')).toBeVisible();
  const css = await page.locator('.stadium-caption > b').evaluate(el => ({ color: getComputedStyle(el).color, background: getComputedStyle(el.parentElement).backgroundColor }));
  expect(css.color).toBe('rgb(255, 241, 202)');
  expect(css.background).not.toBe('rgba(0, 0, 0, 0)');
  for (const selector of ['.stadium-heading > span', '.stadium-heading > small']) {
    const dimensions = await page.locator(selector).evaluate(el => ({ height: el.getBoundingClientRect().height, size: parseFloat(getComputedStyle(el).fontSize) }));
    expect(dimensions.height).toBeLessThan(dimensions.size * 1.8);
  }
});

test('squad formation shows the XI and opens an accessible player profile', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear(); localStorage.setItem('ipl-auction-guide-v1', '1');
    const a = await import('/src/lib/auction.ts'), teams = await import('/src/data/teams.ts');
    const sides = [0,1].map(teams.emptyTeam); sides.forEach(team => { team.bot = false; });
    let state = a.createGame({ teams: sides, purse: 120, maxSquad: 12, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 30 });
    while (state.phase === 'auction') state = a.skipSet(state);
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(state));
  });
  await page.reload();
  const pitch = page.getByRole('region', { name: 'Playing eleven formation' });
  await expect(pitch.locator('.formation-player')).toHaveCount(11);
  await expect(pitch.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '11');
  const player = pitch.locator('.formation-player').first(); await player.click();
  const sheet = page.getByRole('dialog', { name: /profile$/ }); await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape'); await expect(sheet).toHaveCount(0); await expect(player).toBeFocused();
  await noOverflowOrSmallButtons(page); expect(errors).toEqual([]);
});

test('stadium animation renders with a bounded frame cadence in headless Chromium', async ({ page }) => {
  await page.addInitScript(() => {
    window.__actorFrames = [];
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas?.dataset?.layer === 'actors' && this.canvas.closest('.replay-dialog')) window.__actorFrames.push(performance.now());
      return clear.apply(this, args);
    };
  });
  await seedMatch(page); await page.getByRole('button', { name: 'Cinema', exact: true }).click();
  await page.getByRole('button', { name: '❚❚ Pause' }).click();
  for (let i = 0; i < 40 && !await page.locator('.match-turning-points button').count(); i++) await page.getByRole('button', { name: 'Next ball →' }).click();
  await page.locator('.match-turning-points button').first().click();
  await page.waitForTimeout(900);
  const times = await page.evaluate(() => window.__actorFrames);
  const intervals = times.slice(1).map((time, i) => time - times[i]).filter(value => value > 10).sort((a, b) => a - b);
  expect(intervals.length).toBeGreaterThan(5);
  console.log(`Headless replay frame intervals: median ${intervals[Math.floor(intervals.length / 2)].toFixed(1)}ms, p95 ${intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * .95))].toFixed(1)}ms (not a phone benchmark)`);
});

test('auction player profile opens and restores focus with optional shared transition', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await seedAuction(page);
  const card = page.getByRole('button', { name: /Open full profile for/ });
  await card.click();
  const profile = page.getByRole('dialog', { name: /profile$/ }); await expect(profile).toBeVisible();
  await page.keyboard.press('Escape'); await expect(profile).toHaveCount(0); await expect(card).toBeFocused();
  expect(errors).toEqual([]);
});

test('opt-in device performance check reports only local canvas samples', async ({ page }) => {
  await seedMatch(page); await page.getByRole('button', { name: 'Cinema', exact: true }).click();
  await page.getByText('Device performance check').click();
  await page.getByRole('button', { name: 'Measure this device' }).click();
  // Feed deterministic draw timestamps so this verifies the UI independently
  // from the rendering speed of the machine running CI.
  await page.evaluate(async () => {
    const { publishCanvasFrame } = await import('/src/lib/frame-pacer.ts');
    for (let i = 0; i < 100; i++) publishCanvasFrame({ at: 10000 + i * 16.7, drawMs: 2, ceiling: 60 });
  });
  await expect(page.getByText(/Canvas cadence:|Not enough active frames/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Canvas cadence:/)).toBeVisible();
});

test('locally supplied transparent player cutouts persist, export and can be removed', async ({ page }) => {
  await seedAuction(page);
  const card = page.getByRole('button', { name: /Open full profile for/ });
  const name = (await card.getAttribute('aria-label')).replace('Open full profile for ', '');
  await card.click();
  const profile = page.getByRole('dialog', { name: /profile$/ });
  await profile.getByText('Use my player cutout').click();
  const makeImage = async transparent => Buffer.from(await page.evaluate(async transparent => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d'); if (!transparent) { ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 64, 64); }
    ctx.fillStyle = 'red'; ctx.fillRect(16, 8, 32, 48);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, transparent));
  const input = profile.getByLabel('Choose player cutout');
  await input.setInputFiles({ name: 'opaque.png', mimeType: 'image/png', buffer: await makeImage(false) });
  await expect(profile.getByRole('status')).toContainText('transparent background');
  await input.setInputFiles({ name: 'cutout.png', mimeType: 'image/png', buffer: await makeImage(true) });
  await expect(profile.getByRole('status')).toContainText('saved on this device');
  await expect(profile.locator('[data-portrait-style="cutout"]')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(card.locator('[data-portrait-style="cutout"]')).toBeVisible();
  await page.reload();
  await expect(card.locator('[data-portrait-style="cutout"]')).toBeVisible();
  const poster = await page.evaluate(async name => {
    const { PLAYERS } = await import('/src/lib/players.ts');
    const { shareMatchPoster } = await import('/src/lib/match-poster-canvas.ts');
    const player = PLAYERS.find(p => p.name === name);
    let pixel;
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) { pixel = [...this.getContext('2d').getImageData(200, 1100, 1, 1).data]; return original.apply(this, args); };
    try {
      const result = await shareMatchPoster({ title: 'Test', venue: '', result: 'Test win', potm: name, potmId: player.id, teams: [] });
      return { result, pixel };
    } finally { HTMLCanvasElement.prototype.toBlob = original; }
  }, name);
  expect(poster.result).toBe('saved'); expect(poster.pixel[0]).toBeGreaterThan(200); expect(poster.pixel[1]).toBeLessThan(20);
  await card.click(); await profile.getByText('Use my player cutout').click();
  await profile.getByRole('button', { name: 'Remove cutout' }).click();
  await expect(profile.getByRole('status')).toContainText('removed');
  await expect(profile.locator('[data-portrait-style="cutout"]')).toHaveCount(0);
});

test('bundled licensed player cutout and credits load offline-ready and on posters', async ({ page }) => {
  await seedAuction(page);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = 'virat-kohli'; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
  await page.reload();
  const card = page.getByRole('button', { name: 'Open full profile for Virat Kohli' });
  await expect(card.locator('.rated-player-poster img')).toHaveAttribute('src', '/images/player-cards/virat-kohli-rated.webp');
  await expect(page.locator('.photo-credits')).toContainText('NAPARAZZI');
  await card.click();
  await expect(page.getByRole('dialog', { name: 'Virat Kohli profile' }).locator('[data-portrait-style="bundled-cutout"]')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Virat Kohli profile' }).getByText(/Bundled photo:/)).toContainText('CC BY-SA 2.0');
  const result = await page.evaluate(async () => {
    const { shareMatchPoster } = await import('/src/lib/match-poster-canvas.ts');
    let text = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (str, ...args) { text.push(str); return original.call(this, str, ...args); };
    try { return { outcome: await shareMatchPoster({ title: 'Test', venue: '', result: 'Test win', potm: 'Virat Kohli', potmId: 'virat-kohli', teams: [] }), text }; }
    finally { CanvasRenderingContext2D.prototype.fillText = original; }
  });
  expect(result.outcome).toBe('saved'); expect(result.text.join(' ')).toContain('NAPARAZZI'); expect(result.text.join(' ')).toContain('CC BY-SA 2.0');
});

test('each bundled player photo is transparent and carries its own export credits', async ({ page }) => {
  await page.goto('/');
  const photos = await page.evaluate(async () => {
    const { bundledCutouts, bundledCutout } = await import('/src/lib/bundled-cutouts.ts');
    const { drawMatchPoster } = await import('/src/lib/match-poster-canvas.ts');
    const results = [];
    for (const [id, photo] of Object.entries(bundledCutouts)) {
      const image = new Image(); image.src = photo.url; await image.decode();
      const sample = document.createElement('canvas'); sample.width = image.naturalWidth; sample.height = image.naturalHeight;
      const context = sample.getContext('2d'); context.drawImage(image, 0, 0);
      const alpha = context.getImageData(0, 0, sample.width, sample.height).data;
      let transparent = false, opaque = false;
      for (let i = 3; i < alpha.length; i += 4) { if (alpha[i] === 0) transparent = true; if (alpha[i] === 255) opaque = true; }
      const lines = [], yPositions = [], original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (str, x, y, ...rest) { lines.push(str); yPositions.push(y); return original.call(this, str, x, y, ...rest); };
      try { drawMatchPoster({ title: 'Test', venue: '', result: 'Test', potm: photo.name, teams: [] }, image, photo); }
      finally { CanvasRenderingContext2D.prototype.fillText = original; }
      results.push({ id, transparent, opaque, alternateId: bundledCutout(`${id}-ipl`) === photo,
        author: photo.author, source: photo.source, origin: photo.origin, license: photo.license, label: photo.licenseLabel,
        text: lines.join(''), maxY: Math.max(...yPositions) });
    }
    return results;
  });
  expect(photos.map(photo => photo.id)).toEqual(expect.arrayContaining(['virat-kohli', 'rohit-sharma', 'ms-dhoni', 'jasprit-bumrah', 'hardik-pandya', 'suryakumar-yadav']));
  for (const photo of photos) {
    expect(photo.transparent && photo.opaque && photo.alternateId).toBe(true);
    for (const credit of [photo.author, photo.source, photo.license, photo.label, ...(photo.origin ? [photo.origin] : [])]) expect(photo.text).toContain(credit);
    expect(photo.text).toContain('background removed');
    expect(photo.maxY).toBeLessThan(1350);
  }
});


for (const mode of ['open', 'sealed', 'duel', 'draft']) test(`${mode} hologram cards show player data and preserve blind mode`, async ({ page }) => {
  await seedAuction(page, mode, true);
  // Exercise the dynamic template with a player who has no complete poster.
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = 'sachin-tendulkar'; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
  await page.reload();
  const cards = page.locator(mode === 'open' || mode === 'sealed' ? '.lot-card' : '.duel-card');
  await expect(cards.first()).toBeVisible();
  await expect(cards.first().locator('.face')).toBeVisible();
  const player = await page.evaluate(async () => { const state = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); const { playerById } = await import('/src/lib/players.ts'); return playerById(state.lots[state.lotIndex]); });
  await expect(cards.first()).toContainText(player.name);
  await expect(cards.first()).toContainText(String(player.t20));
  await expect(cards.first()).toContainText(String(player.batting));
  await expect(cards.first()).toContainText(player.country);
  await expect(cards.first().locator(mode === 'open' || mode === 'sealed' ? '.lot-card-name' : '.duel-card-bottom strong')).not.toBeEmpty();
  await expect(cards.first().locator(mode === 'open' || mode === 'sealed' ? '.lot-card-rating' : '.duel-card-rating small')).toBeVisible();
  expect(await cards.first().evaluate(el => getComputedStyle(el).backgroundImage)).toContain('player-hologram-chamber.webp');
  await noOverflowOrSmallButtons(page);
  await seedAuction(page, mode, false);
  const blindCard = page.locator(mode === 'open' || mode === 'sealed' ? '.lot-card' : '.duel-card').first();
  await expect(blindCard).toContainText(/ratings hidden/i);
  await expect(blindCard.locator('.lot-card-rating, .lot-card-stats, .lot-card-career, .duel-card-rating small, .duel-card-stats b')).toHaveCount(0);
  await noOverflowOrSmallButtons(page);
});

for (const mode of ['open', 'sealed', 'duel', 'draft']) test(`${mode} profiles show detailed estimates but never leak them in blind mode`, async ({ page }) => {
  async function openProfile() {
    if (mode === 'draft') await page.locator('.draft-profile-links button').first().click();
    else await page.locator('.lot-card').click();
  }
  await seedAuction(page, mode, true);
  if (mode === 'duel') {
    await page.locator('.duel-card').first().click();
    await page.locator('.duel-picked button').click();
  } else await openProfile();
  const profile = page.getByRole('dialog').filter({ has: page.locator('.player-sheet') });
  const breakdown = profile.locator('.skill-breakdown');
  await expect(breakdown).toBeVisible();
  await expect(breakdown.locator('.skill-row')).toHaveCount(9);
  await expect(breakdown).toContainText('NOT MEASURED STATS');
  const expected = await page.evaluate(async () => {
    const state = JSON.parse(localStorage.getItem('ipl-auction-arena-v1'));
    const { playerById } = await import('/src/lib/players.ts');
    const { skillBreakdown } = await import('/src/lib/skill-breakdown.ts');
    return Object.values(skillBreakdown(playerById(state.lots[state.lotIndex]))).flatMap(group => Object.values(group));
  });
  expect(await breakdown.locator('.skill-row-label b').allTextContents()).toEqual(expected.map(String));
  await profile.getByRole('button', { name: 'Close profile' }).click();
  await seedAuction(page, mode, false);
  if (mode === 'duel') {
    await page.locator('.duel-card').first().click();
    await page.locator('.duel-picked button').click();
  } else await openProfile();
  await expect(page.getByRole('dialog').locator('.skill-breakdown')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('ratings are hidden');
});

test('AI card art uses the correct player, respects blind mode and local cutouts, and falls back safely', async ({ page }) => {
  await seedAuction(page);
  for (const [id, name] of [['rohit-sharma', 'Rohit Sharma'], ['ms-dhoni-ipl', 'MS Dhoni'], ['jasprit-bumrah', 'Jasprit Bumrah']]) {
    await page.evaluate(id => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = id; s.showRatings = false; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); }, id);
    await page.reload();
    const card = page.getByRole('button', { name: `Open full profile for ${name}` });
    const art = card.locator('[data-portrait-style="ai-artwork"]');
    await expect(art).toBeVisible();
    await expect(art).toHaveAttribute('alt', `AI-generated illustration of ${name}`);
    await expect.poll(() => art.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(card).toContainText('Ratings hidden');
    await expect(card.locator('.lot-card-rating, .skill-breakdown')).toHaveCount(0);
  }
  const card = page.getByRole('button', { name: 'Open full profile for Jasprit Bumrah' });
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = 'red'; ctx.fillRect(16, 8, 32, 48);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const { savePlayerCutout } = await import('/src/lib/player-cutouts.ts');
    await savePlayerCutout('jasprit-bumrah', new File([blob], 'custom.png', { type: 'image/png' }));
  });
  await expect(card.locator('[data-portrait-style="cutout"]')).toBeVisible();
  await expect(card.locator('[data-portrait-style="ai-artwork"]')).toHaveCount(0);
  await page.evaluate(async () => { const { removePlayerCutout } = await import('/src/lib/player-cutouts.ts'); await removePlayerCutout('jasprit-bumrah'); });
  await expect(card.locator('[data-portrait-style="ai-artwork"]')).toBeVisible();
  await page.route('**/images/player-art/jasprit-bumrah.webp', route => route.abort());
  await page.reload();
  await expect(card.locator('[data-portrait-style="bundled-cutout"]')).toBeVisible();
});

for (const mode of ['sealed', 'duel', 'draft']) test(`${mode} cards show full rated poster for the matching IPL player`, async ({ page }) => {
  await seedAuction(page, mode);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = 'rohit-sharma-ipl'; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
  await page.reload();
  const card = mode === 'sealed' ? page.locator('.lot-card') : page.locator('.duel-card').first();
  await expect(card.locator('.rated-player-poster img')).toHaveAttribute('src', '/images/player-cards/rohit-sharma-rated.webp');
  await expect(card.locator('.rated-player-poster img')).toHaveAttribute('alt', /Rohit Sharma illustrated card/);
  if (mode === 'duel' || mode === 'draft') {
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    if (mode === 'draft') await page.getByRole('button', { name: 'VIEW Rohit Sharma ↗' }).click();
    else await page.locator('.duel-picked button').click();
  } else await card.click();
  await expect(page.getByRole('dialog', { name: 'Rohit Sharma profile' })).toBeVisible();
  await page.getByRole('button', { name: 'Close profile' }).click();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.showRatings = false; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
  await page.reload();
  await expect(card.locator('.rated-player-poster')).toHaveCount(0);
});

test('user-provided Virat artwork works for IPL card IDs without exposing blind ratings', async ({ page }) => {
  await seedAuction(page, 'open', false);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = 'virat-kohli-ipl'; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
  await page.reload();
  const card = page.getByRole('button', { name: 'Open full profile for Virat Kohli' });
  const art = card.locator('[data-portrait-style="user-artwork"]');
  await expect(art).toBeVisible();
  await expect(art).toHaveAttribute('src', '/images/player-art/virat-kohli.webp');
  await expect(art).toHaveAttribute('alt', 'User-provided illustration of Virat Kohli');
  await expect(card.locator('.lot-card-rating, .skill-breakdown, .lot-card-career')).toHaveCount(0);
  await card.click();
  const profile = page.getByRole('dialog', { name: 'Virat Kohli profile' });
  await expect(profile).toContainText('ratings are hidden');
  await expect(profile.locator('.skill-breakdown')).toHaveCount(0);
});

for (const [id, name] of [['virat-kohli', 'Virat Kohli'], ['rohit-sharma', 'Rohit Sharma'], ['ms-dhoni', 'MS Dhoni'], ['jasprit-bumrah', 'Jasprit Bumrah'], ['ravindra-jadeja', 'Ravindra Jadeja'], ['hardik-pandya', 'Hardik Pandya'], ['suryakumar-yadav', 'Suryakumar Yadav'], ['shubman-gill', 'Shubman Gill'], ['kl-rahul', 'KL Rahul'], ['rishabh-pant', 'Rishabh Pant']]) {
  test(`full rated poster works for ${name}, profile and blind mode`, async ({ page }) => {
    await seedAuction(page, 'open', true);
    await page.evaluate(id => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = id; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); }, id);
    await page.reload();
    const card = page.getByRole('button', { name: `Open full profile for ${name}` });
    const image = card.locator('.rated-player-poster img');
    await expect(image).toHaveAttribute('src', `/images/player-cards/${id}-rated.webp`);
    await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await noOverflowOrSmallButtons(page);
    await card.focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: `${name} profile` })).toBeVisible();
    await page.getByRole('button', { name: 'Close profile' }).click();
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.showRatings = false; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
    await page.reload();
    await expect(card.locator('.rated-player-poster')).toHaveCount(0);
    await expect(card).toContainText('Ratings hidden');
  });
}

test('poster honors a custom cutout and falls back when loading fails', async ({ page }) => {
  await seedAuction(page);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ipl-auction-arena-v1')); s.lots[0] = 'virat-kohli'; localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(s)); });
  await page.reload();
  const card = page.getByRole('button', { name: 'Open full profile for Virat Kohli' });
  await expect(card.locator('.rated-player-poster')).toBeVisible();
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    canvas.getContext('2d').fillRect(12, 12, 32, 32);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const { savePlayerCutout } = await import('/src/lib/player-cutouts.ts');
    await savePlayerCutout('virat-kohli', new File([blob], 'custom.png', { type: 'image/png' }));
  });
  await expect(card.locator('.rated-player-poster')).toHaveCount(0);
  await expect(card.locator('[data-portrait-style="cutout"]')).toBeVisible();
  await page.evaluate(async () => { const { removePlayerCutout } = await import('/src/lib/player-cutouts.ts'); await removePlayerCutout('virat-kohli'); });
  await expect(card.locator('.rated-player-poster')).toBeVisible();
  await page.route('**/images/player-cards/virat-kohli-rated.webp', route => route.abort());
  await page.reload();
  await expect(card.locator('.rated-player-poster')).toHaveCount(0);
  await expect(card.locator('.lot-card-rating')).toBeVisible();
});

test('hologram arena theme loads on setup and auction with working controls', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('ipl-auction-guide-v1', '1'); });
  await page.reload();
  await expect(page.locator('.setup-arena')).toBeVisible();
  await expect(page.locator('.brand')).toBeHidden();
  await expect(page.locator('.step-track, .setup-hero-copy, .hero-path, .hero-meta')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'CREATE' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'JOIN' })).toBeDisabled();
  await expect(page.getByText('Player photo credits')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBeTruthy();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain('arena-hologram-background.webp');
  expect(await page.locator('.setup-arena').evaluate(el => getComputedStyle(el).backgroundImage)).toContain('arena-stadium-night.jpg');
  const bg = await page.request.get('/images/arena-stadium-night.jpg');
  expect(bg.ok()).toBeTruthy();
  await page.locator('.start-name-input').fill('Captain');
  await expect(page.getByRole('button', { name: 'CREATE' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'JOIN' })).toBeEnabled();
  await page.getByRole('button', { name: 'JOIN' }).click();
  await expect(page.getByLabel('Room code')).toBeVisible();
  await page.getByRole('button', { name: 'CREATE' }).click();
  await expect(page.getByText('Choose your team')).toBeVisible();
  await seedAuction(page, 'open', true);
  await expect(page.locator('.matchroom')).toBeVisible();
  await expect(page.getByLabel('Your bid controls').locator('.simplified-primary')).toBeVisible();
  await noOverflowOrSmallButtons(page);
  await page.getByLabel('Your bid controls').getByRole('button', { name: 'Custom' }).click();
  await expect(page.getByRole('dialog', { name: 'Custom bid' })).toBeVisible();
});

test('bid confirmation follows the selected team instead of the previous bidder', async ({ page }) => {
  await seedAuction(page);
  const bar = page.getByLabel('Your bid controls');
  // Keep the confirmation visible while switching seats, independent of test speed.
  await page.clock.install();
  await bar.locator('.simplified-primary').click();
  await expect(bar.locator('.simplified-primary')).toContainText('Bid confirmed');
  await bar.getByLabel('Choose team for bidding').selectOption('1');
  await expect(bar.locator('.simplified-primary')).not.toContainText('Bid confirmed');
  await expect(bar.locator('.simplified-primary')).toContainText('Bid ₹');
  await bar.getByLabel('Choose team for bidding').selectOption('0');
  await expect(bar.locator('.simplified-primary')).toContainText('Bid confirmed');
  await page.clock.fastForward(700);
  await expect(bar.locator('.simplified-primary')).toContainText('Leading');
});

test('short landscape bidding keeps the table visible and controls usable', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await seedAuction(page);
  const bar = page.getByLabel('Your bid controls');
  await bar.getByRole('button', { name: 'Pass', exact: true }).click();
  await bar.getByRole('button', { name: 'Change bid increment' }).click();
  const box = await bar.evaluate(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, viewport: innerHeight, width: document.documentElement.scrollWidth }));
  expect(box.top).toBeGreaterThanOrEqual(box.viewport * 0.29);
  expect(box.bottom).toBeLessThanOrEqual(box.viewport + 0.5);
  expect(box.width).toBe(568);
  await bar.getByRole('button', { name: '+1', exact: true }).click();
  await bar.getByRole('button', { name: 'Undo' }).click();
  await expect(bar.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await bar.locator('.simplified-primary').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).openBidHistory.length)).toBe(1);
});

test('price and score transitions survive unrelated renders and clean up', async ({ page }) => {
  await page.goto('/');
  const snapshots = await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js');
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js');
    const { default: { flushSync } } = await import('/node_modules/.vite/deps/react-dom.js');
    const { Odometer } = await import('/src/components/Odometer.tsx');
    const container = document.createElement('div'); document.body.appendChild(container);
    const root = createRoot(container);
    const render = value => flushSync(() => root.render(React.createElement(Odometer, { value })));
    render('2 cr'); render('3 cr'); render('3 cr');
    const before = container.querySelector('.odometer-old')?.textContent;
    const current = container.querySelector('.sr-only')?.textContent;
    flushSync(() => container.querySelector('.odometer-old')?.dispatchEvent(new AnimationEvent('animationend', { bubbles: true })));
    const after = container.querySelector('.odometer-old');
    flushSync(() => root.unmount()); container.remove();
    return { before, current, after: Boolean(after) };
  });
  expect(snapshots).toEqual({ before: '2 cr', current: '3 cr', after: false });
});
