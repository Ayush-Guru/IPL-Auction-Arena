import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const stage = readFileSync('src/styles/stage.css', 'utf8');
const stageStart = readFileSync('src/styles/stage-start.css', 'utf8');
const gameStage = readFileSync('src/components/GameStage.tsx', 'utf8');
const setup = readFileSync('src/screens/Setup.tsx', 'utf8');
const main = readFileSync('src/main.tsx', 'utf8');

test('the stage root font-size is 1/80 of the 16:9 box and uses dvh', () => {
  assert.match(stage, /html\.stage-active\s*\{[^}]*font-size:\s*calc\(min\(100vw, 100dvh \* 16 \/ 9\) \/ 80\)/, 'rem = min(100vw, 100dvh*16/9)/80');
  assert.match(stage, /@supports not \(height: 100dvh\)\s*\{[^}]*html\.stage-active\s*\{[^}]*100vh \* 16 \/ 9/, 'static-height fallback for old browsers');
  assert.doesNotMatch(stage, /font-size:\s*calc\([^)]*\bvh\b(?!\s*\*)/, 'no plain vh in the primary rule');
  assert.match(stage, /\.game-stage\s*\{[^}]*width:\s*var\(--stage-width\)[^}]*height:\s*var\(--stage-height\)/, 'stage is 80rem x 45rem');
  assert.match(stage, /--stage-width:\s*80rem/, 'stage width 80rem');
  assert.match(stage, /--stage-height:\s*45rem/, 'stage height 45rem (16:9)');
  assert.match(stage, /position:\s*relative[^}]*overflow:\s*hidden/, 'stage clips its own content');
  assert.match(stage, /env\(safe-area-inset-top\)/, 'safe areas are respected');
  assert.match(stage, /--stage-text:\s*1\.3rem/, 'body text minimum is 1.3rem');
  assert.match(stage, /--stage-button:\s*3\.4rem/, 'buttons are 3.4rem tall');
  assert.match(stage, /--stage-tap:\s*3rem/, 'tap targets are at least 3rem');
});

test('the stage background covers the viewport behind the stage', () => {
  assert.match(stage, /\.stage-host\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/, 'host covers the viewport');
  assert.match(stage, /\.stage-host-bg\s*\{[^}]*background-size:\s*cover/, 'background image covers the page');
  assert.match(gameStage, /className="stage-host-bg"/, 'GameStage renders the page background layer');
});

test('GameStage is the single shared wrapper and never portals to body', () => {
  assert.match(gameStage, /export function GameStage/, 'shared component exists');
  assert.match(gameStage, /className=\{`game-stage/, 'renders the stage box');
  assert.match(gameStage, /root\.classList\.add\('stage-active'\)/, 'activates the rem root sizing');
  assert.doesNotMatch(gameStage, /createPortal/, 'stage content stays inside the stage');
  // converted screens render inside it
  assert.match(setup, /<GameStage[\s\S]{0,400}start-menu setup-arena/, 'start screen runs inside the stage');
});

test('converted stylesheets are rem-only: no px sizes, no viewport units, no media queries', () => {
  const SIZE_PROPS = /(^|[;{\s])(min-|max-)?(width|height)\s*:/;
  for (const [name, css] of [['stage.css', stage], ['stage-start.css', stageStart]]) {
    const declarations = css.split(';').filter((declaration) => SIZE_PROPS.test(declaration));
    const px = declarations.filter((declaration) => /\d+px/.test(declaration.slice(declaration.indexOf(':') + 1)));
    const units = declarations.filter((declaration) => /\d(vw|vh|dvh|svh)\b/.test(declaration.slice(declaration.indexOf(':') + 1)));
    assert.deepEqual(px, [], `${name} has no px width/height`);
    assert.deepEqual(units, [], `${name} has no viewport-unit width/height`);
  }
  assert.doesNotMatch(stageStart, /@media/, 'stage-start.css has no per-screen media queries');
  assert.doesNotMatch(stage, /@media/, 'stage.css has no per-screen media queries');
});

test('the dev overlay toggles with D and reports stage scale and rem', () => {
  assert.match(main, /event\.key === 'd' \|\| event\.key === 'D'/, 'D key toggles the overlay');
  assert.match(main, /const rem = parseFloat\(getComputedStyle\(document\.documentElement\)\.fontSize\)/, 'reports the rem value');
  assert.match(main, /stageScale = stageBox \? stageBox\.width \/ 1280 : 0/, 'reports the stage scale');
  assert.match(main, /import\.meta\.env\.DEV/, 'only mounted in dev or with ?debug=1');
});
