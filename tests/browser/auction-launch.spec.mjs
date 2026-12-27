import { test, expect } from '@playwright/test';
import { startMockRelay } from '../support/mock-relay.mjs';

test.setTimeout(120_000);

async function setup(page, baseURL) {
  await page.goto(baseURL);
  await page.locator('#start-username').fill('Manager');
  await page.locator('.create-action').click();
  await page.locator('.team-pick').first().click();
  await page.locator('.lock-in').click();
  await page.locator('.mode-card--open').click();
  await page.getByRole('button', { name: 'PLAY VS BOTS' }).waitFor();
}

for (const viewport of [{ width: 1366, height: 850 }, { width: 386, height: 621 }]) {
  test(`stadium launch can be cancelled and completed at ${viewport.width}px`, async ({ browser, baseURL }, testInfo) => {
    const page = await browser.newPage({ viewport, reducedMotion: 'no-preference' });
    try {
      await setup(page, baseURL);
      await page.getByRole('button', { name: 'PLAY VS BOTS' }).click();
      await expect(page.locator('.reveal-start')).toBeEnabled({ timeout: 15000 });
      if (viewport.width === 1366) {
        await page.evaluate(() => {
          const original = window.setTimeout.bind(window);
          window.__restoreLaunchTimer = () => { window.setTimeout = original; };
          window.setTimeout = (callback, delay, ...args) => delay === 850 ? 0 : original(callback, delay, ...args);
        });
      }
      await page.locator('.reveal-start').click();
      const dialog = page.getByRole('dialog', { name: 'Auction countdown' });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('.launch-trophy-wrap img')).toHaveJSProperty('complete', true);
      if (viewport.width === 1366) {
        await page.waitForTimeout(850);
        await page.screenshot({ path: testInfo.outputPath('launch.png') });
        await page.evaluate(() => window.__restoreLaunchTimer());
      }
      const rect = await dialog.boundingBox();
      expect(rect.width).toBeCloseTo(viewport.width, 0);
      expect(rect.height).toBeCloseTo(viewport.height, 0);
      await dialog.getByRole('button', { name: 'Cancel countdown' }).click();
      await expect(dialog).toHaveCount(0);
      await page.locator('.reveal-start').click();
      await expect(dialog).toHaveClass(/phase--open/, { timeout: 6000 });
      await expect(dialog).toHaveCount(0, { timeout: 10000 });
      await expect(page.locator('.stage')).toContainText(/auction|player/i, { timeout: 15000 });
    } finally { await page.close(); }
  });
}

test('host uses the same stadium presentation after team reveals', async ({ browser, baseURL }) => {
  const relay = await startMockRelay();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(({ port }) => {
    const Original = window.WebSocket;
    window.WebSocket = class extends Original {
      constructor(url, protocols) {
        super(String(url).includes('supabase.co') ? String(url).replace(/^wss:\/\/[^/]+/, `ws://127.0.0.1:${port}`) : url, protocols);
      }
    };
  }, { port: relay.port });
  const page = await context.newPage();
  try {
    await setup(page, baseURL);
    await page.getByRole('button', { name: 'HOST WITH FRIENDS' }).click();
    await expect(page.locator('.host-lobby-layout')).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Start auction', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Auction countdown' });
    await expect(dialog).toBeVisible({ timeout: 15000 });
    await dialog.getByRole('button', { name: 'Cancel countdown' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.host-lobby-layout')).toBeVisible();
  } finally {
    await context.close();
    await relay.close();
  }
});
