import { test, expect } from '@playwright/test';
import { startMockRelay } from '../support/mock-relay.mjs';

test.setTimeout(90_000);

for (const [width, height] of [[1019, 621], [1366, 850], [1920, 1080], [2560, 1440]]) {
  test(`mode artwork and room layout at ${width}px`, async ({ browser, baseURL }, testInfo) => {
    const relay = await startMockRelay();
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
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
      await page.goto(baseURL);
      await page.locator('#start-username').fill('Ayush');
      await page.locator('.create-action').click();
      const jersey = page.locator('.team-showcase .jersey-shape');
      await expect(jersey).toBeVisible();
      const jerseyBox = await jersey.boundingBox();
      expect(jerseyBox.height).toBeGreaterThanOrEqual(Math.min(290, height * .46));
      await page.locator('.team-pick').first().click();
      await expect.poll(() => jersey.locator('img').evaluate(img => img.complete && img.naturalWidth > 0)).toBeTruthy();
      if (width === 1019) await page.screenshot({ path: testInfo.outputPath('team.png') });
      await page.locator('.lock-in').click();
      const cards = page.locator('.lobby-mode-card');
      await expect(cards).toHaveCount(5);
      await page.mouse.move(0, 0);
      for (const card of await cards.all()) {
        await expect(card.locator('.lobby-mode-copy')).toHaveCSS('opacity', '0');
        const box = await card.boundingBox();
        const art = await card.locator('.lobby-mode-art').boundingBox();
        expect(Math.abs(box.height - art.height)).toBeLessThan(5);
      }
      await cards.first().hover();
      await expect(cards.first().locator('.lobby-mode-copy')).toHaveCSS('opacity', '1');
      await page.mouse.move(0, 0);
      const disc = await page.locator('.mode-ball-backdrop').boundingBox();
      const logos = await page.locator('.mode-ball-logo').all();
      expect(logos).toHaveLength(10);
      for (const logo of logos) {
        const box = await logo.boundingBox();
        const dx = box.x + box.width / 2 - (disc.x + disc.width / 2);
        const dy = box.y + box.height / 2 - (disc.y + disc.height / 2);
        expect(Math.hypot(dx, dy) + box.width / 2).toBeLessThanOrEqual(disc.width * .365);
      }
      if (width === 1366) await page.screenshot({ path: testInfo.outputPath('modes.png') });
      await cards.first().click();
      if (width === 1019) {
        await page.locator('.players-count-value').click();
        const count = page.getByRole('spinbutton', { name: 'Number of players' });
        await count.fill('5');
        await count.press('Enter');
      }
      await page.getByRole('button', { name: 'HOST WITH FRIENDS' }).click();
      const lobby = page.locator('.host-lobby-layout');
      await expect(lobby).toBeVisible();
      const overview = lobby.locator('.host-room-overview');
      await expect(overview.getByRole('img', { name: 'Open Bid mode' })).toBeVisible();
      await expect(overview).not.toContainText(/₹|players/i);
      await expect(lobby.locator('.manager-slot')).toHaveCount(10);
      if (width === 1019) await expect(lobby.locator('.manager-slot.closed')).toHaveCount(5);
      const gridFits = await lobby.locator('.host-manager-slots').evaluate(el => ({
        height: el.clientHeight, content: el.scrollHeight
      }));
      expect(gridFits.content).toBeLessThanOrEqual(gridFits.height + 1);
      const slots = await lobby.locator('.manager-slot').all();
      const boxes = await Promise.all(slots.map(slot => slot.boundingBox()));
      for (const slot of slots) {
        const inside = await slot.evaluate(el => {
          const avatar = el.querySelector('.manager-avatar, .manager-blank-avatar');
          if (!avatar) return true;
          const outer = el.getBoundingClientRect(), inner = avatar.getBoundingClientRect();
          return inner.top >= outer.top && inner.bottom <= outer.bottom;
        });
        expect(inside).toBeTruthy();
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBeTruthy();
        }
      }
      const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
      expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
      if (width === 1366 || width === 2560) await page.screenshot({ path: testInfo.outputPath('lobby.png') });
      await overview.getByRole('button', { name: 'View settings' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    } finally {
      await context.close();
      await relay.close();
    }
  });
}
