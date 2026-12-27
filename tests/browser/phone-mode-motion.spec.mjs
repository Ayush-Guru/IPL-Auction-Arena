import { test, expect } from '@playwright/test';

test('phone posters animate when scrolled into view and selection opens a centered scene', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 386, height: 621 }, isMobile: true, hasTouch: true, reducedMotion: 'no-preference' });
  try {
    await page.goto(baseURL);
    await page.locator('#start-username').fill('Manager');
    await page.locator('.create-action').click();
    await page.locator('.team-pick').first().click();
    await page.locator('.lock-in').click();
    const last = page.locator('.mode-card--roulette');
    await expect(last).not.toHaveClass(/mode-card-in-view/);
    await last.scrollIntoViewIfNeeded();
    await expect(last).toHaveClass(/mode-card-in-view/);
    await expect(last.locator('.mode-card-light')).toHaveCSS('animation-duration', '2.42s');
    await last.click();
    const scene = page.locator('.mode-transition');
    await expect(scene).toHaveCSS('animation-duration', '2.9s');
    const box = await page.locator('.mode-transition-content').boundingBox();
    expect(Math.abs(box.x + box.width / 2 - 386 / 2)).toBeLessThan(3);
    expect(Math.abs(box.y + box.height / 2 - 621 / 2)).toBeLessThan(3);
    await expect(scene).toHaveCount(0, { timeout: 7000 });
  } finally {
    await page.close();
  }
});
