import { test, expect } from '@playwright/test';
import { startMockRelay } from '../support/mock-relay.mjs';

test('approved guest pass/undo and host-controlled delivery playback stay synchronized', async ({ browser, baseURL }) => {
  const live = process.env.LIVE_SUPABASE === '1';
  if (live) test.setTimeout(120000);
  const relay = live ? null : await startMockRelay(), contexts = [], errors = [];
  const makePage = async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true });
    contexts.push(context);
    await context.addInitScript(({ port, live }) => {
      localStorage.setItem('ipl-auction-guide-v1', '1');
      const OriginalWebSocket = window.WebSocket;
      window.__testSockets = [];
      window.__cutSocketsOnOffline = false;
      // Simulate a broken physical connection before the app sees the browser
      // offline event, so its graceful close cannot reach the old host link.
      window.addEventListener('offline', () => {
        if (window.__cutSocketsOnOffline) window.__testSockets.forEach(socket => socket.close(4000, 'test outage'));
      });
      window.WebSocket = class extends OriginalWebSocket {
        constructor(url, protocols) {
          super(!live && String(url).includes('supabase.co') ? String(url).replace(/^wss:\/\/[^/]+/, `ws://127.0.0.1:${port}`) : url, protocols);
          if (String(url).includes('supabase.co')) window.__testSockets.push(this);
        }
      };
    }, { port: relay?.port ?? 0, live });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); return page;
  };
  try {
    console.log('LIVE_STAGE create pages');
    const host = await makePage(), guest = await makePage();
    await host.goto(baseURL);
    await host.getByLabel('Your name').fill('Host'); await host.getByRole('button', { name: 'Continue', exact: true }).click();
    await host.getByRole('button', { name: /Mumbai Indians/ }).click(); await host.getByRole('button', { name: 'Continue with Mumbai Indians' }).click();
    await host.getByRole('button', { name: /Host a room with friends/ }).click(); await host.getByText('Share this code').waitFor();
    const code = (await host.locator('header').innerText()).match(/ROOM (\w{4,8})/)[1];
    await guest.goto(baseURL); await guest.getByLabel('Your name').fill('Friend'); await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: 'Join', exact: true }).click(); await guest.getByText('Waiting for host approval').waitFor();
    await host.getByRole('button', { name: 'Approve Friend' }).click(); await guest.getByRole('button', { name: /Chennai Super Kings/ }).click();
    await guest.getByText('Waiting for the host').waitFor();
    await host.evaluate(async () => {
      const a = await import('/src/lib/auction.ts'), teams = await import('/src/data/teams.ts');
      const opts = { teams: [0, 1].map(teams.emptyTeam), purse: 120, maxSquad: 12, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 30 };
      const game = { ...a.createGame(opts), controllers: ['host', 'guest'], openClock: { deadlineMs: null, remainingMs: 30000 } };
      const session = JSON.parse(localStorage.getItem('ipl-auction-room-v1'));
      Object.assign(session, { opts, state: game, seats: [{ team: 1, name: 'Friend' }] });
      localStorage.setItem('ipl-auction-room-v1', JSON.stringify(session)); localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
    });
    console.log('LIVE_STAGE restore auction');
    await host.reload(); await host.getByRole('button', { name: 'Approve Friend' }).click();
    const controls = guest.getByLabel('Your bid controls'); await expect(controls).toBeVisible();
    await controls.getByRole('button', { name: 'Pass', exact: true }).click();
    await expect(controls.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect.poll(() => host.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).passed.includes(1))).toBe(true);
    await controls.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => host.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).passed.includes(1))).toBe(false);
    await controls.locator('.simplified-primary').click();
    await expect.poll(() => host.evaluate(() => JSON.parse(localStorage.getItem('ipl-auction-arena-v1')).bidder)).toBe(1);

    // Network interruption on a guest: it must rejoin the approved seat and
    // recover the authoritative bid, not use an unsynchronized local action.
    console.log('LIVE_STAGE guest outage');
    // Exercise the real service race where the old presence remains visible
    // briefly after its socket disconnects. Live Supabase controls this itself.
    relay?.delayNextLeave(8000);
    await guest.evaluate(() => { window.__cutSocketsOnOffline = true; });
    await guest.context().setOffline(true);
    // A browser offline signal should immediately block actions even before
    // the websocket heartbeat notices that the network has gone away.
    await expect(guest.getByText(/Connection interrupted/)).toBeVisible({ timeout: 20000 });
    await guest.context().setOffline(false);
    try { await host.getByRole('button', { name: 'Approve Friend' }).click({ timeout: 30000 }); }
    catch (error) {
      const diag = await guest.evaluate(() => ({ sockets: window.__testSockets.map(s => s.readyState), banner: !!document.querySelector('.room-reconnect'), inRoom: !!document.querySelector('[aria-label=\"Your bid controls\"]'), approval: document.body.innerText.includes('Waiting for the host to approve your rejoin') }));
      console.log(`::error::Reconnect diagnostic: sockets=${diag.sockets.join(',')} banner=${diag.banner} inRoom=${diag.inRoom} approval=${diag.approval}`);
      throw error;
    }
    await expect(guest.getByLabel('Your bid controls')).toBeVisible({ timeout: 15000 });
    await expect(guest.locator('.bid-row.high.mine')).toHaveCount(1, { timeout: 15000 });

    console.log('LIVE_STAGE outage restored');
    // Seed a completed match in the same room and reconnect the approved seat.
    await host.evaluate(async () => {
      const a = await import('/src/lib/auction.ts'), teams = await import('/src/data/teams.ts'), sq = await import('/src/lib/squad.ts'), sl = await import('/src/lib/season.ts'), sim = await import('/src/lib/sim.ts');
      const opts = { teams: [0, 1].map(teams.emptyTeam), purse: 120, maxSquad: 12, mode: 'open', pool: 'mixed', showRatings: true, bidTimer: 30 };
      let game = a.createGame(opts); while (game.phase === 'auction') game = a.skipSet(game);
      game.lineups = game.squads.map(sq.pickLineup);
      const sides = game.teams.map((t, id) => ({ id, name: t.name, ...game.lineups[id], city: t.city, venue: t.venue, pitch: t.pitch }));
      let season = sl.createSeason(sides, 'sync-season', 'quick');
      const match = sim.simulateMatch(sides, sl.nextFixture(season), season.seed); season = sl.recordMatch(season, match);
      game = { ...game, controllers: ['host', 'guest'], phase: 'season', season, matchPlayback: { matchId: match.id, step: 3, view: 'cinema', auto: false, unit: 'delivery', rate: 1 } };
      const session = JSON.parse(localStorage.getItem('ipl-auction-room-v1'));
      Object.assign(session, { opts, state: game, seats: [{ team: 1, name: 'Friend' }] });
      localStorage.setItem('ipl-auction-room-v1', JSON.stringify(session)); localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(game));
    });
    console.log('LIVE_STAGE restore playback');
    await host.reload(); await host.getByRole('button', { name: 'Approve Friend' }).click();
    await expect(guest.locator('.broadcast-delivery')).toHaveCount(3);
    await host.getByRole('button', { name: 'Next ball →' }).click();
    await expect(guest.locator('.broadcast-delivery')).toHaveCount(4);
    await host.getByRole('button', { name: '2×', exact: true }).click();
    await expect(guest.getByRole('button', { name: '2×', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(guest.getByRole('button', { name: '2×', exact: true })).toBeDisabled();
    await host.getByRole('button', { name: 'Broadcast', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Lite', exact: true })).toBeVisible();
    await expect(guest.locator('.canvas-stadium')).toHaveCount(0);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    expect(errors).toEqual([]);
    console.log('LIVE_STAGE scenario complete');
  } finally {
    console.log('LIVE_STAGE closing contexts');
    await Promise.all(contexts.map(context => context.close()));
    console.log('LIVE_STAGE contexts closed');
    if (relay) await relay.close();
  }
});
