import { test, expect } from '@playwright/test';

async function seed(page, mode, showRatings = false) {
  await page.goto('/');
  await expect(page.locator('.app')).toBeVisible();
  await page.evaluate(async ({ mode, showRatings }) => {
    localStorage.clear();
    localStorage.setItem('ipl-auction-guide-v1', '1');
    const auction = await import('/src/lib/auction.ts');
    const teams = await import('/src/data/teams.ts');
    const sides = [0, 1].map(teams.emptyTeam);
    const game = auction.createGame({
      teams: sides, purse: 120, maxSquad: 12, mode,
      pool: mode === 'draft' ? 'goated' : 'mixed', showRatings,
      bidTimer: 15, rouletteStyle: 'spin-role',
    });
    if (mode === 'open') game.openClock = { deadlineMs: null, remainingMs: 15000 };
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  }, { mode, showRatings });
  await page.reload();
  await expect(page.locator(mode === 'roulette' ? '.fortune-arena' : `.mode-arena--${mode}`)).toBeVisible();
}

for (const mode of ['open', 'sealed', 'duel', 'draft', 'roulette']) {
  test(`${mode} has a responsive themed stage and respects reduced motion`, async ({ page }) => {
    await page.setViewportSize({ width: 386, height: 621 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, mode);
    if (mode !== 'roulette') {
      await expect(page.locator('.mode-arena-art svg')).toBeVisible();
      await expect(page.locator('.mode-arena-object')).toHaveCount(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(386);
    if (mode !== 'roulette') await expect(page.locator('.hidden-rating-chip').first()).toBeVisible();
    if (mode === 'roulette') {
      await expect(page.locator('.roulette-disc')).toHaveCount(2);
      // The game asks phone users to rotate before interacting with the auction.
      await page.setViewportSize({ width: 844, height: 390 });
      await page.getByRole('button', { name: /SPIN FRANCHISE/ }).click();
      await expect(page.getByRole('button', { name: /FRANCHISE LOCKED/ })).toBeVisible();
      await page.getByRole('button', { name: /SPIN ROLE/ }).click();
      await expect(page.locator('.fortune-gallery')).toBeVisible();
      const cards = page.locator('.fortune-player-grid .fortune-player');
      await expect(cards.first()).toBeVisible();
      await expectOnStage(cards.first());
      await expectOnStage(cards.last());
      const round = await page.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).rouletteRound);
      expect(round.deadlineMs).toBeGreaterThan(Date.now());
      await cards.first().click();
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).history.length)).toBe(1);
    }
  });
}

test('blind bids open after both teams submit and reveal lowest first', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await seed(page, 'sealed');
  const team = page.getByLabel('Choose team for bidding');
  const input = page.locator('#matchroom-sealed');
  await team.selectOption('0');
  await input.fill('10');
  await page.getByRole('button', { name: 'SUBMIT BID', exact: true }).click();
  await expect(page.locator('.matchroom-locked')).toBeVisible();
  await team.selectOption('1');
  await input.fill('12');
  await page.getByRole('button', { name: 'SUBMIT BID', exact: true }).click();
  await expect(page.locator('.matchroom-reveal')).toBeVisible();
  await expect(page.locator('.matchroom-reveal-row').first()).toContainText('10');
  await expect(page.locator('.matchroom-reveal-row')).toHaveCount(2, { timeout: 8000 });
});

test('keep or give assigns the pair immediately on card selection', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await seed(page, 'draft');
  await page.locator('.draft-card').first().click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).lotIndex)).toBe(2);
  await expect(page.getByRole('status').filter({ hasText: 'KEEP' })).toBeVisible();
});

test('Roulette formation uses the drafted roles when confirming the XI', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await expect(page.locator('.app')).toBeVisible();
  await page.evaluate(async () => {
    const a = await import('/src/lib/auction.ts'), r = await import('/src/lib/roulette.ts'), t = await import('/src/data/teams.ts');
    const game = a.createGame({ teams: [0, 1].map(t.emptyTeam), purse: 120, maxSquad: 15, mode: 'roulette', pool: 'mixed', showRatings: true, bidTimer: 15 });
    const glenn = 'glenn-phillips';
    const byRole = role => r.ROULETTE_PLAYER_IDS.filter(id => id !== glenn && r.roulettePlayer(id).role === role && r.roulettePlayer(id).country === 'India');
    const xi = [glenn, ...byRole('Batter').slice(0, 3), ...byRole('Bowler').slice(0, 4), ...byRole('All-rounder').slice(0, 2), ...byRole('Wicketkeeper').slice(0, 1)];
    game.squads[0] = [...xi, ...r.ROULETTE_PLAYER_IDS.filter(id => !xi.includes(id)).slice(0, 4)];
    game.lineups[0] = { xi, impact: null };
    game.phase = 'squads'; game.selecting = 0;
    localStorage.setItem('ipl-auction-guide-v1', '1');
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  });
  await page.reload();
  await expect(page.locator('.formation-row[aria-label="Batter"]')).toContainText('Phillips');
  await expect(page.getByRole('button', { name: 'Confirm XI', exact: true })).toBeEnabled();
});

async function expectOnStage(locator) {
  await expect(locator).toBeVisible();
  const fits = await locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    const stage = document.querySelector('.app-auction').getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0 && r.left >= stage.left - 1 && r.top >= stage.top - 1
      && r.right <= stage.right + 1 && r.bottom <= stage.bottom + 1)) return false;
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent), box = parent.getBoundingClientRect();
      if (/(hidden|clip|auto|scroll)/.test(style.overflowX) && (r.left < box.left - 1 || r.right > box.right + 1)) return false;
      if (/(hidden|clip|auto|scroll)/.test(style.overflowY) && (r.top < box.top - 1 || r.bottom > box.bottom + 1)) return false;
      if (parent.classList.contains('app-auction')) break;
    }
    return true;
  });
  expect(fits).toBe(true);
}

for (const [width, height] of [[640, 360], [844, 390]]) for (const mode of ['open', 'sealed', 'duel', 'draft', 'roulette']) {
  test(`${mode} keeps its primary controls on a ${width}×${height} landscape stage`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, mode);
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height]);
    if (mode === 'open') {
      await page.locator('.matchroom-top').getByLabel('Resume the clock').click();
      await expectOnStage(page.locator('.simplified-primary'));
      await page.locator('.simplified-primary').click();
    } else if (mode === 'sealed') {
      await page.locator('#matchroom-sealed').fill('10');
      const submit = page.getByRole('button', { name: 'SUBMIT BID', exact: true });
      await expectOnStage(submit);
      await submit.click();
    } else if (mode === 'duel') {
      await page.locator('.duel-card').first().click();
      await page.getByLabel('Secret bid in crore').fill('1');
      const submit = page.getByRole('button', { name: /LOCK SECRET BID/ });
      await expectOnStage(submit);
      await submit.click();
    } else if (mode === 'draft') {
      await expectOnStage(page.locator('.draft-card').first());
      await page.locator('.draft-card').first().click();
    } else {
      const spin = page.getByRole('button', { name: /SPIN FRANCHISE/ });
      await expectOnStage(spin);
      await spin.click();
    }
  });
}
