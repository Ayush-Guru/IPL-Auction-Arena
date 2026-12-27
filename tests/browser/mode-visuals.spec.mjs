import { test, expect } from '@playwright/test';

async function openTeamSelection(page, baseURL) {
  await page.goto(baseURL);
  await page.locator('#start-username').fill('Manager');
  await page.locator('.create-action').click();
  await expect(page.locator('.team-pick')).toHaveCount(10);
}

for (const width of [320, 390, 459, 600]) {
  test(`phone team marks remain readable at ${width}px`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    try {
      await openTeamSelection(page, baseURL);
      const sizes = await page.locator('.team-pick').evaluateAll(buttons => buttons.map(button => {
        const mark = button.querySelector('.team-crest-orb').getBoundingClientRect();
        const label = button.querySelector('.team-pick-code').getBoundingClientRect();
        const box = button.getBoundingClientRect();
        return { mark: mark.width, font: parseFloat(getComputedStyle(button.querySelector('.team-pick-code')).fontSize),
          fits: mark.left >= box.left && label.right <= box.right && mark.right <= label.left };
      }));
      for (const size of sizes) {
        expect(size.mark).toBeGreaterThanOrEqual(48);
        expect(size.font).toBeGreaterThanOrEqual(16);
        expect(size.fits).toBe(true);
      }
      await page.locator('.team-pick').first().click();
      await page.locator('.lock-in').click();
      await expect(page.locator('.lobby-mode-card')).toHaveCount(5);
    } finally { await page.close(); }
  });
}

for (const [width, height] of [[1024, 768], [1366, 850], [1920, 1080]]) {
  test(`desktop mode picker is centered with a full animated logo orbit at ${width}px`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
    try {
      await openTeamSelection(page, baseURL);
      await page.locator('.team-pick').first().click();
      await page.locator('.lock-in').click();
      await expect(page.locator('.lobby-mode-card')).toHaveCount(5);
      const layout = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const row = rect('.lobby-mode-row'), main = rect('.lobby-main'), orbit = rect('.mode-ball-logos');
        return { centerX: Math.abs(row.x + row.width / 2 - innerWidth / 2),
          centerY: Math.abs(row.y + row.height / 2 - (main.y + main.height / 2)),
          orbitHeight: orbit.height, orbitWidth: orbit.width,
          orbitAnimation: getComputedStyle(document.querySelector('.mode-ball-team-orbit')).animationName,
          lightAnimation: getComputedStyle(document.querySelector('.mode-ambient-lights > span'), '::after').animationName,
          lights: document.querySelectorAll('.mode-ambient-lights > span').length,
          scrollWidth: document.documentElement.scrollWidth };
      });
      expect(layout.centerX).toBeLessThan(3);
      expect(layout.centerY).toBeLessThan(3);
      expect(layout.orbitHeight).toBeCloseTo(layout.orbitWidth, 0);
      expect(layout.orbitAnimation).toContain('ball-team-orbit');
      expect(layout.lightAnimation).toContain('mode-row-glow');
      expect(layout.lights).toBe(5);
      expect(layout.scrollWidth).toBeLessThanOrEqual(width);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await page.locator('.mode-ball-team-orbit').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
      await page.locator('.mode-card--roulette').click();
      await expect(page.locator('.detail--roulette')).toBeVisible();
    } finally { await page.close(); }
  });
}
