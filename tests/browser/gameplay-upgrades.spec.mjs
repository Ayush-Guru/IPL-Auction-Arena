import { test, expect } from '@playwright/test';

async function seed(page, phase) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async phase => {
    const a = await import('/src/lib/auction.ts'), t = await import('/src/data/teams.ts');
    const p = await import('/src/lib/players.ts'), q = await import('/src/lib/squad.ts');
    const s = await import('/src/lib/season.ts'), sim = await import('/src/lib/sim.ts');
    const game = a.createGame({ teams: [0, 1].map(t.emptyTeam), purse: 120, maxSquad: 15, mode: 'open', pool: 'mixed', showRatings: false, bidTimer: 15 });
    game.teams[0].bot = false; game.teams[1].bot = true;
    const ids = p.PLAYERS.map(p => p.id);
    game.squads = [ids.slice(0, 15), ids.slice(15, 30)];
    game.lineups = game.squads.map(q.pickLineup);
    game.phase = phase; game.selecting = 0;
    if (phase === 'season' || phase === 'results') {
      const sides = game.teams.map((team, id) => ({ id, name: team.name, xi: game.lineups[id].xi,
        impact: game.lineups[id].impact, city: team.city, venue: team.venue, pitch: team.pitch }));
      game.season = s.createSeason(sides, 'career-browser', 'final-only', true, 5);
      if (phase === 'results') game.season = s.recordMatch(game.season, sim.simulateMatch(sides, s.nextFixture(game.season), 'career-browser', 5));
    }
    localStorage.setItem('ipl-auction-guide-v1', '1');
    localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
  }, phase);
  await page.reload({ waitUntil: 'domcontentloaded' });
}

test('auction coach explains needs and rival styles on a phone landscape', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await seed(page, 'auction');
  await page.getByRole('button', { name: /Scouting/ }).first().click();
  await expect(page.getByText('◈ SQUAD COACH')).toBeVisible();
  await expect(page.getByText('RIVAL MANAGERS')).toBeVisible();
});

test('squad and season strategy panels remain accessible in portrait', async ({ page }) => {
  await page.setViewportSize({ width: 386, height: 621 });
  await seed(page, 'squads');
  await expect(page.getByLabel('Team chemistry')).toBeVisible();
  await seed(page, 'season');
  await expect(page.getByLabel('Season strategy')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(386);
});

test('completed campaign is saved once and shown in the career vault', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seed(page, 'results');
  await page.getByRole('button', { name: /Career vault/ }).click();
  await expect(page.getByText('DEVICE MANAGER RANKING')).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ipl-manager-career-v1') ?? '[]').length)).toBe(1);
});
