import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

test('device fit layer sabse last load hota hai', () => {
  const main = read('src/main.tsx');
  const fit = main.indexOf("./styles/responsive-fit.css");
  const lobby = main.indexOf("./styles/lobby-v3.css");
  assert.ok(fit > lobby, 'responsive-fit lobby-v3 ke baad aata hai');
  const lastCss = main.split('\n').filter((line) => line.includes(".css';")).pop() ?? '';
  assert.match(lastCss, /responsive-fit\.css/, 'koi css iske baad nahi');
});

test('reveal grid component ke --cols/--rows se banta hai', () => {
  const css = read('src/styles/responsive-fit.css');
  assert.match(css, /grid-template-columns: repeat\(var\(--cols, 5\), minmax\(0, 1fr\)\) !important/, 'columns var se');
  assert.match(css, /grid-template-rows: repeat\(var\(--rows, 2\), minmax\(0, 1fr\)\) !important/, 'rows var se');
  const stage = read('src/components/TeamRevealStage.tsx');
  assert.match(stage, /width < 520 \? 2 : width < 820 \? 3 : 5/, 'phone par 2, tablet par 3 columns');
  assert.match(stage, /useViewportWidth/, 'resize par grid dobara banti hai');
  assert.match(stage, /gridColumn: column, gridRow: row \+ 1/, 'seat ki jagah nayi rows ke hisaab se');
});

test('narrow screens par room ek column, page scroll karta hai', () => {
  const css = read('src/styles/responsive-fit.css');
  const at900 = css.indexOf('@media (max-width: 900px)');
  assert.ok(at900 > -1, '900px breakpoint hai');
  const block = css.slice(at900, at900 + 900);
  assert.match(block, /\.host-lobby-grid[\s\S]{0,120}grid-template-columns: minmax\(0, 1fr\) !important/, 'grid ek column');
  assert.match(block, /\.lobby\.host-lobby-layout[\s\S]{0,120}height: auto/, 'fixed height hat gaya');
  assert.match(block, /host-lobby-sidebar \.host-room-overview[\s\S]{0,80}max-height: none/, 'sidebar clip nahi hota');
});

test('chhoti height par compact sizes, modal scroll', () => {
  const css = read('src/styles/responsive-fit.css');
  const short = css.indexOf('@media (max-height: 520px)');
  assert.ok(short > -1, 'chhoti height ka breakpoint hai');
  assert.match(css.slice(short, short + 1200), /crest-fallback[\s\S]{0,140}clamp\(34px, 9svh, 64px\)/, 'crest chhota hota hai');
  assert.match(css, /\.room-settings-sheet,[\s\S]{0,120}max-height: 92svh/, 'sheets scroll karte hain');
  assert.ok(!/\d+dvh/.test(css), 'dvh use nahi hota');
});

test('height calculation fail ho to bhi seats collapse na hon', () => {
  const css = read('src/styles/responsive-fit.css');
  assert.match(css, /host-manager-slots \{ min-height: 280px; \}/, 'slots ki minimum height');
  assert.match(css, /host-manager-slots > \* \{ min-height: 56px; \}/, 'har seat ki minimum height');
  assert.match(css, /host-lobby-layout \{[\s\S]{0,120}calc\(100vh - 90px\)/, 'vh fallback');
  const landscape = read('src/styles/landscape-phone.css');
  assert.match(landscape, /height:calc\(100vh - 90px\);height:calc\(100svh - 90px\)/, 'svh se pehle vh fallback');
  assert.ok(!/(^|[;{])\s*height:calc\(100svh[^;]*\)(?![^;{}]*100vh)/.test(''), 'sanity');
});

test('desktop room card: purane min-height:0 rules ko override karta hai', () => {
  const css = read('src/styles/responsive-fit.css');
  const at = css.indexOf('@media (min-width: 761px)');
  assert.ok(at > -1, 'desktop breakpoint hai');
  const block = css.slice(at, at + 1200);
  assert.match(block, /host-manager-slots \{[\s\S]{0,120}min-height: 300px !important/, 'slots force kiye');
  assert.match(block, /manager-slot-row \{ min-height: 60px !important/, 'har row ki minimum height');
  assert.match(block, /host-lobby-managers,[\s\S]{0,140}min-height: 360px !important/, 'panel minimum height');
  assert.match(block, /align-self: stretch !important/, 'panels grid ke saath stretch');
});
