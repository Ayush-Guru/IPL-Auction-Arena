import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

test('service worker: ek deploy = ek cache, purana cache poora delete', () => {
  const sw = read('src/service-worker.js');
  assert.match(sw, /ipl-static-\$\{__BUILD_ID__\}/, 'cache name build id se bandha hai');
  assert.ok(!/addAll/.test(sw), 'addAll atomic fail nahi hona chahiye');
  assert.match(sw, /PRECACHE\.map\(async \(url\)[\s\S]{0,200}try \{/, 'har file alag try hoti hai');
  assert.match(sw, /key !== STATIC_CACHE\)[\s\S]{0,120}caches\.delete\(key\)/, 'purane build ke saare caches delete');
  assert.ok(!/old\.slice\(0, -1\)/.test(sw), 'purana cache zinda nahi rakha jaata');
  assert.match(sw, /self\.clients\.claim\(\)/, 'naya worker turant control leta hai');
});

test('service worker: HTML network-first, worker khud kabhi cache se nahi', () => {
  const sw = read('src/service-worker.js');
  assert.match(sw, /request\.mode === 'navigate'[\s\S]{0,220}await fetch\(request\)/, 'navigate par network pehle');
  assert.match(sw, /url\.pathname === '\/sw\.js'[\s\S]{0,160}fetch\(request\)/, 'sw.js bypass');
  assert.match(sw, /cacheName: STATIC_CACHE/, 'sirf apne build ke cache se serve');
});

test('deploy headers: sw.js aur index.html hamesha revalidate', () => {
  const config = JSON.parse(read('vercel.json'));
  const headerFor = (source) => config.headers.find((entry) => entry.source === source);
  const sw = headerFor('/sw.js');
  assert.ok(sw, 'sw.js header maujood');
  assert.match(sw.headers[0].value, /no-cache, no-store/, 'naya worker turant mile');
  const html = headerFor('/index.html');
  assert.ok(html, 'index.html header maujood');
  assert.match(html.headers[0].value, /no-cache/, 'html cache nahi');
  assert.match(config.headers.map((entry) => entry.source).join(' '), /\/assets\/\(\.\*\)-/, 'hashed assets immutable');
});

test('app: naya worker takeover par ek reload, aur ?reset se rescue', () => {
  const main = read('src/main.tsx');
  assert.match(main, /addEventListener\('controllerchange'/, 'worker change sunta hai');
  assert.match(main, /sessionStorage\.setItem\(SW_KEEP, '1'\)[\s\S]{0,80}location\.reload\(\)/, 'ek hi reload');
  assert.match(main, /params\.has\('reset'\)/, '?reset rescue maujood');
  assert.match(main, /clearOfflineShell/, 'cache + worker saaf hote hain');
  assert.match(main, /reg\.update\(\)/, 'register ke baad update check');
});
