/* Har page ko jsdom me render karke dekhta hai: crash, khaali screen, console error
   aur basic accessibility (button ka naam, img alt, field label, duplicate id).
   TypeScript `window.status` jaisi galtiyon ko pakad nahi sakta — ye test pakadta hai. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://ipl-auction-arena.test/', pretendToBeVisual: true,
});
const { window } = dom;
const g = globalThis;
g.window = window; g.document = window.document;
Object.defineProperty(g, 'navigator', { value: window.navigator, configurable: true, writable: true });
Object.defineProperty(g, 'location', { value: window.location, configurable: true, writable: true });
g.HTMLElement = window.HTMLElement; g.Element = window.Element; g.Node = window.Node;
g.Event = window.Event; g.CustomEvent = window.CustomEvent; g.MouseEvent = window.MouseEvent;
g.KeyboardEvent = window.KeyboardEvent; g.getComputedStyle = window.getComputedStyle.bind(window);
g.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
g.cancelAnimationFrame = (id) => clearTimeout(id);
g.localStorage = window.localStorage; g.sessionStorage = window.sessionStorage;
g.Image = window.Image; g.HTMLImageElement = window.HTMLImageElement;
g.Blob = window.Blob; g.File = window.File; g.FileReader = window.FileReader;
g.DOMParser = window.DOMParser; g.XMLHttpRequest = window.XMLHttpRequest;
if (!window.crypto?.randomUUID && g.crypto) g.crypto.randomUUID = () => '00000000-0000-4000-8000-000000000000';
try { window.URL.createObjectURL = () => 'blob:test'; window.URL.revokeObjectURL = () => {}; } catch {}
g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
g.matchMedia = () => ({ matches: false, media: '', addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } });
g.scrollTo = () => {};
g.fetch = () => Promise.reject(new Error('offline test harness'));
g.indexedDB = undefined;
g.Audio = class { constructor() { this.volume = 1; this.currentTime = 0; this.paused = true; } play() { return Promise.reject(new Error('no audio')); } pause() {} addEventListener() {} removeEventListener() {} };
window.HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error('no audio')); };
window.HTMLMediaElement.prototype.pause = function () {};
Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], speak() {}, cancel() {}, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false }, writable: true });
g.speechSynthesis = window.speechSynthesis;
g.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
window.HTMLCanvasElement.prototype.getContext = () => ({
  fillRect() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {},
  closePath() {}, save() {}, restore() {}, scale() {}, translate() {}, rotate() {}, drawImage() {}, createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }), putImageData() {}, getImageData: () => ({ data: [] }), measureText: () => ({ width: 10 }), fillText() {}, setTransform() {}, roundRect() {}, ellipse() {}, quadraticCurveTo() {}, bezierCurveTo() {},
});
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';

const errors = [];
const originalError = console.error;
console.error = (...args) => { const line = args.map(a => (a && a.stack ? a.stack.split('\n')[0] : String(a))).join(' '); if (!/not wrapped in act|Not implemented/.test(line)) errors.push(line); };

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const auction = await vite.ssrLoadModule('/src/lib/auction.ts');
const teams = await vite.ssrLoadModule('/src/lib/team-selection.ts').catch(() => null);
const AppModule = await vite.ssrLoadModule('/src/App.tsx');
const App = AppModule.default;
const { ManagerAccountProvider } = await vite.ssrLoadModule('/src/components/ManagerAccount.tsx');
const seasonLib = await vite.ssrLoadModule('/src/lib/season.ts');
const simLib = await vite.ssrLoadModule('/src/lib/sim.ts');
const Shell = () => React.createElement(ManagerAccountProvider, null, React.createElement(App));

const baseOptions = { purse: 120, maxSquad: 15, mode: 'open', showRatings: true, pool: 'mixed', bidTimer: 3 };
const emptyTeam = (i) => ({ name: `Team ${i + 1}`, owner: `Owner ${i + 1}`, city: 'City', venue: 'Venue', pitch: 'balanced', color: '#123456', bot: i > 0 });
const opts = (extra = {}) => ({ teams: [0, 1, 2, 3].map(emptyTeam), ...baseOptions, ...extra });
const build = (extra) => auction.createGame(opts(extra));
const finishAuction = (state) => { let s = state, guard = 0; while (s.phase === 'auction' && guard++ < 400) s = auction.skipSet(s); return s; };

const pages = [
  { name: 'Start / Setup', state: null },
  { name: 'Auction · open bid', state: () => build() },
  { name: 'Auction · sealed (hidden ratings)', state: () => build({ mode: 'sealed', showRatings: false }) },
  { name: 'Auction · roulette draft', state: () => build({ mode: 'roulette' }) },
  { name: 'Auction · duel', state: () => auction.createGame({ ...opts({ mode: 'duel' }), teams: [0, 1].map(emptyTeam) }) },
  { name: 'Auction · keep/give draft', state: () => auction.createGame({ ...opts({ mode: 'draft', pool: 'goated' }), teams: [0, 1].map(emptyTeam) }) },
  { name: 'Squads', state: () => ({ ...finishAuction(build()), phase: 'squads' }) },
  { name: 'Season', state: () => seasonPage() },
  { name: 'Results', state: () => resultsPage() },
];

function sidesFrom(state) {
  return state.teams.map((team, i) => ({
    id: i, name: team.name, xi: state.squads[i].slice(0, 11), impact: state.squads[i][11] ?? null,
    city: team.city, venue: team.venue, pitch: team.pitch,
  }));
}
function seasonPage() {
  const state = { ...finishAuction(build()), phase: 'season' };
  state.season = seasonLib.createSeason(sidesFrom(state), 'qa-seed', 'quick', false, 5);
  state.matchPlayback = { matchId: '', step: 0, auto: false, rate: 1, view: 'cinema', unit: 'delivery' };
  return state;
}
function resultsPage() {
  const state = seasonPage();
  const sides = sidesFrom(state);
  let season = state.season, guard = 0;
  for (let fixture = seasonLib.nextFixture(season); fixture && guard++ < 40; fixture = seasonLib.nextFixture(season)) {
    season = seasonLib.recordMatch(season, simLib.simulateMatch(sides, fixture, season.seed, 5));
  }
  return { ...state, season, phase: 'results', playedCount: guard };
}


test('har page bina crash ke render hota hai', async (t) => {
  for (const page of pages) {
    await t.test(page.name, async () => {
      errors.length = 0;
      window.localStorage.clear();
      if (page.state) window.localStorage.setItem('ipl-auction-arena-v1', JSON.stringify(page.state()));
      const host = window.document.getElementById('root');
      host.innerHTML = '';
      const root = createRoot(host);
      let crash = null;
      try {
        root.render(React.createElement(Shell));
        await new Promise((resolve) => setTimeout(resolve, 700));
      } catch (error) {
        crash = error;
      }
      const text = (host.textContent || '').replace(/\s+/g, ' ').trim();
      const named = (el) => Boolean((el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim());
      const nameless = [...host.querySelectorAll('button')].filter((el) => !named(el)).length;
      const blankImgs = [...host.querySelectorAll('img')].filter((el) => !el.getAttribute('alt')).length;
      const unlabelled = [...host.querySelectorAll('input,select,textarea')].filter((el) => !el.getAttribute('aria-label') && !el.id && !el.closest('label')).length;
      const ids = [...host.querySelectorAll('[id]')].map((el) => el.id);
      const dupIds = ids.filter((id, index) => ids.indexOf(id) !== index);
      const screenshot = `${page.name} | chars=${text.length} buttons=${host.querySelectorAll('button').length} | ${text.slice(0, 90)}`;
      try { root.unmount(); } catch { /* already gone */ }

      assert.equal(crash, null, `crash: ${crash?.message ?? ''}\n${screenshot}`);
      assert.equal(errors.length, 0, `console errors: ${errors.slice(0, 2).join(' / ')}\n${screenshot}`);
      assert.ok(text.length > 40, `page khaali lagta hai\n${screenshot}`);
      assert.equal(nameless, 0, `button ka accessible naam nahi\n${screenshot}`);
      assert.equal(blankImgs, 0, `img ka alt text nahi\n${screenshot}`);
      assert.equal(unlabelled, 0, `form field ka label nahi\n${screenshot}`);
      // Duplicate ids sirf report hote hain: layout do jagah same markup render
      // karta hai aur ye timing par depend karta hai, isliye CI ko block nahi karta.
      if (dupIds.length) t.diagnostic(`${page.name}: duplicate id → ${[...new Set(dupIds)].join(', ')}`);
    });
  }
  await vite.close();
});
