import { test, expect } from '@playwright/test';
import { startMockRelay } from '../support/mock-relay.mjs';

test.setTimeout(120_000);

const sizes = [[360, 800], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1366, 850], [1920, 1080]];
const modes = [
  ['open', 'Bid timer', '5s'], ['sealed', 'Bid timer', '5s'],
  ['duel', 'Face Off round timer', '10s'], ['draft', 'Keep or Give pick timer', '15s'],
  ['roulette', 'Roulette wheel type', 'FRANCHISE + ROLE'],
];

for (const [width, height] of sizes) {
  test(`setup screens at ${width}px`, async ({ browser, baseURL }) => {
    const relay = await startMockRelay();
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width <= 430, hasTouch: width <= 430, reducedMotion: 'reduce' });
    await context.addInitScript(({ port }) => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.__copied = text; } } });
      const Original = window.WebSocket;
      window.WebSocket = class extends Original {
        constructor(url, protocols) {
          super(String(url).includes('supabase.co') ? String(url).replace(/^wss:\/\/[^/]+/, `ws://127.0.0.1:${port}`) : url, protocols);
        }
      };
    }, { port: relay.port });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const checkWidth = async (screen) => {
      const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: innerWidth }));
      expect(dimensions.scroll, `${screen} scroll width`).toBeLessThanOrEqual(width);
      expect(dimensions.inner, `${screen} viewport width`).toBeLessThanOrEqual(width);
    };
    try {
      await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await expect(page.locator('#start-username')).toBeVisible();
      await checkWidth('home');
      await page.locator('#start-username').fill('Manager');
      await page.locator('.create-action').click();
      await expect(page.locator('.team-pick')).toHaveCount(10);
      await page.locator('.team-pick').first().click();
      await checkWidth('team');
      await page.locator('.lock-in').click();
      await expect(page.locator('.lobby-mode-card')).toHaveCount(5);
      await checkWidth('modes');
      for (const [mode, group, option] of modes) {
        await page.locator(`.mode-card--${mode}`).click();
        const choice = page.getByRole('group', { name: group, exact: true }).getByRole('button', { name: option, exact: true });
        await choice.click();
        await expect(choice).toHaveAttribute('aria-pressed', 'true');
        if (['open', 'sealed', 'duel'].includes(mode)) {
          const purse = page.getByRole('slider', { name: 'Purse per team, 10 to 500 crore' });
          await expect(purse).toBeVisible();
          await purse.press('ArrowRight');
          const before = Number(await purse.inputValue());
          await page.getByRole('button', { name: 'Increase purse by 10 crore' }).click();
          await expect.poll(async () => Number(await purse.inputValue())).toBeGreaterThan(before);
        }
        await checkWidth(mode);
        await page.locator('.lobby-back').click();
      }
      await page.locator('.mode-card--duel').click();
      await page.getByRole('button', { name: 'PLAY VS BOTS' }).click();
      await expect(page.locator('.team-reveal-screen')).toBeVisible();
      await expect(page.locator('.reveal-start')).toBeDisabled();
      await expect(page.locator('.reveal-start')).toBeEnabled({ timeout: 12000 });
      await page.locator('.reveal-reshuffle').click();
      await expect(page.locator('.reveal-start')).toBeDisabled();
      await expect(page.locator('.reveal-start')).toBeEnabled({ timeout: 12000 });
      await checkWidth('reveal');
      await page.locator('.reveal-back').click();
      await page.getByRole('button', { name: 'HOST WITH FRIENDS' }).click();
      await expect(page.locator('.host-lobby-layout')).toBeVisible({ timeout: 20000 });
      await checkWidth('lobby');
      const code = (await page.locator('.host-lobby-sidebar .room-code').innerText()).replace(/\s/g, '');
      await page.getByRole('button', { name: 'Copy room code' }).click();
      await expect(page.getByRole('button', { name: 'Room code copied' })).toBeVisible();
      expect(await page.evaluate(() => window.__copied)).toBe(code);
      await page.getByRole('button', { name: 'View settings' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('button', { name: 'Close room settings' }).click();
      await page.locator('.host-lobby-actions').getByRole('button', { name: 'Close room', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Close this room?' })).toBeVisible();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      await relay.close();
    }
  });
}
