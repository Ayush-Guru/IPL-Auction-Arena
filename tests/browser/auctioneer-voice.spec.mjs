import { test, expect } from '@playwright/test';

test('voice preview and live announcements use the selected voice', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ipl-auction-guide-v1', '1');
    window.voiceCalls = [];
    const voices = [
      { name: 'Indian English Natural', lang: 'en-IN', voiceURI: 'indian' },
      { name: 'British English', lang: 'en-GB', voiceURI: 'british' },
    ];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => voices, addEventListener() {}, removeEventListener() {}, cancel() {},
      speak: utter => window.voiceCalls.push({ text: utter.text, voice: utter.voice?.voiceURI }),
      speaking: false, pending: false,
    } });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings and how to play' }).first().click();
  await page.getByRole('button', { name: 'HOW TO PLAY', exact: true }).click();
  await page.getByLabel('Auctioneer voice').selectOption('british');
  await page.getByRole('button', { name: /Preview voice/ }).click();
  await page.evaluate(async () => {
    const speech = await import('/src/lib/speech.ts');
    speech.announcePlayer('ms-dhoni', 'MS Dhoni', 'sold', { team: 'Chennai', price: 12 });
  });
  const calls = await page.evaluate(() => window.voiceCalls);
  expect(calls.map(call => call.voice)).toEqual(['british', 'british']);
  expect(calls[1].text).toContain('MS Dhoni');
});
