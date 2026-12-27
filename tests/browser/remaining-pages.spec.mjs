import { test, expect } from '@playwright/test';

async function seedPage(page, phase) {
  await page.goto('/');
  await expect(page.locator('.app')).toBeVisible();
  await page.evaluate(async phase => {
    const a = await import('/src/lib/auction.ts');
    const t = await import('/src/data/teams.ts');
    const p = await import('/src/lib/players.ts');
    const q = await import('/src/lib/squad.ts');
    const s = await import('/src/lib/season.ts');
    const sim = await import('/src/lib/sim.ts');
    const game = a.createGame({ teams: [0, 1].map(t.emptyTeam), purse: 120, maxSquad: 15, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 15 });
    const ids = p.playersForPool('mixed').map(player => player.id);
    game.squads = [ids.slice(0, 15), ids.slice(15, 30)];
    game.lineups = game.squads.map(q.pickLineup);
    game.phase = phase;
    game.selecting = 0;
    if (phase !== 'squads') {
      const teams = game.teams.map((team, id) => ({ id, name: team.name, xi: game.lineups[id].xi, impact: game.lineups[id].impact, city: team.city, venue: team.venue, pitch: team.pitch }));
      game.season = s.createSeason(teams, '624304', 'final-only', true, 5);
      if (phase === 'results') {
        const fixture = s.nextFixture(game.season);
        game.season = s.recordMatch(game.season, sim.simulateMatch(game.season.teams, fixture, game.season.seed, 5));
      }
    }
    localStorage.setItem('ipl-auction-guide-v1', '1');
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  }, phase);
  await page.reload();
}

for (const [width, height] of [[1366, 768], [386, 621], [844, 390]]) {
  for (const [phase, selector] of [['squads', '.squad-pick-page'], ['season', '.season-centre'], ['results', '.results-arena-page']]) {
    test(`${phase} remains accessible at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await seedPage(page, phase);
      await expect(page.locator(selector)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (phase === 'squads') {
        const summary = page.locator('.lineup-editor summary');
        if (!(await page.locator('.lineup-editor').evaluate(el => el.open))) await summary.click();
        await expect(page.locator('.pick-list .pick-row').first()).toBeVisible();
        const actions = page.locator('.squad-action-bar');
        await actions.scrollIntoViewIfNeeded();
        await expect(actions.getByRole('button').last()).toBeVisible();
      } else {
        await page.locator(selector).scrollIntoViewIfNeeded();
        await expect(page.locator('.rotate-landscape-overlay')).toBeHidden();
      }
    });
  }
}

test('roulette reveals complete artwork on a compact landscape stage', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await page.evaluate(async () => {
    const a = await import('/src/lib/auction.ts'), t = await import('/src/data/teams.ts');
    const game = a.createGame({ teams: [0, 1].map(t.emptyTeam), purse: 120, maxSquad: 15, mode: 'roulette', pool: 'mixed', showRatings: true, bidTimer: 15, rouletteStyle: 'spin-role' });
    localStorage.setItem('ipl-auction-guide-v1', '1');
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  });
  await page.reload();
  await page.getByRole('button', { name: /SPIN FRANCHISE/ }).click();
  await page.getByRole('button', { name: /SPIN ROLE/ }).click();
  const art = page.locator('.fortune-player-art > img');
  await expect(art.first()).toBeVisible();
  await expect.poll(() => art.first().evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await art.first().evaluate(img => getComputedStyle(img).objectFit)).toBe('contain');
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([844, 390]);
});
