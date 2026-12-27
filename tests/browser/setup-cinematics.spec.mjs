import { test, expect } from '@playwright/test';

async function enterModes(page, baseURL) {
  await page.goto(baseURL);
  await page.locator('#start-username').fill('Manager');
  await page.locator('.create-action').click();
  await page.locator('.team-pick').first().click();
  await page.locator('.lock-in').click();
  await expect(page.locator('.lobby-mode-card')).toHaveCount(5);
}

test('each mode has its own centered transition and a clean poster', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 }, reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await enterModes(page, baseURL);
    for (const mode of ['open', 'sealed', 'duel', 'draft', 'roulette']) {
      await page.locator(`.mode-card--${mode}`).click();
      await expect(page.locator('.mode-transition')).toHaveClass(new RegExp(`scene--${mode}`));
      await expect(page.locator(`.detail--${mode} .poster img`)).toBeVisible();
      await expect(page.locator('.mode-poster-preview')).toHaveCount(0);
      await expect(page.locator('.mode-transition')).toHaveCSS('animation-duration', '2.9s');
      await page.getByRole('button', { name: 'Back to modes' }).click();
      await expect(page.locator('.mode-transition')).toHaveCount(0);
    }
    await page.locator('.mode-card--open').click();
    const purse = page.getByRole('button', { name: /Edit purse, currently/ });
    const before = await purse.textContent();
    await page.getByRole('button', { name: 'Increase purse by 10 crore' }).click();
    await expect(purse).not.toHaveText(before);
    expect(errors).toEqual([]);
  } finally { await page.close(); }
});

test('countdown can be cancelled and then launches the selected mode', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    await enterModes(page, baseURL);
    await page.locator('.mode-card--duel').click();
    await expect(page.locator('.mode-transition')).toHaveCount(0);
    await page.getByRole('button', { name: 'PLAY VS BOTS' }).click();
    await expect(page.locator('.reveal-start')).toBeEnabled();
    await page.locator('.reveal-start').click();
    const countdown = page.getByRole('dialog', { name: 'Auction countdown' });
    await expect(countdown).toBeVisible();
    await countdown.getByRole('button', { name: 'Cancel countdown' }).click();
    await expect(countdown).toHaveCount(0);
    await page.locator('.reveal-start').click();
    await expect(page.locator('.mode-transition')).toHaveCount(0);
    await expect(countdown).toHaveCount(0, { timeout: 10000 });
    await expect(page.locator('.stage')).toContainText(/auction|face off|player/i, { timeout: 15000 });
  } finally { await page.close(); }
});

test('menu sound preference persists across setup screens', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto(baseURL);
    await page.getByRole('button', { name: 'Mute menu sound' }).click();
    await expect(page.getByRole('button', { name: 'Turn menu sound on' })).toBeVisible();
    await page.locator('#start-username').fill('Manager');
    await page.locator('.create-action').click();
    await expect(page.getByRole('button', { name: 'Turn menu sound on' })).toBeVisible();
    await page.locator('.lock-in').click();
    await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible();
  } finally { await page.close(); }
});
