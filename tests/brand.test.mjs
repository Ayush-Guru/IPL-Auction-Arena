import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const logoPath = 'public/images/guru-gold-logo.png';
const setup = readFileSync('src/screens/Setup.tsx', 'utf8');
const app = readFileSync('src/App.tsx', 'utf8');
const styles = readFileSync('src/styles/landscape-phone.css', 'utf8');
const brand = readFileSync('src/components/GameBrand.tsx', 'utf8');

test('the GURU mark is the original artwork shipped as a transparent PNG', () => {
  assert.ok(existsSync(logoPath), `${logoPath} is missing`);
  const header = readFileSync(logoPath).subarray(0, 33);
  assert.equal(header.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'logo must be a PNG');
  assert.equal(int(header, 16), int(header, 20), 'logo canvas stays square so contain-fit boxes keep the mark centred');
  // PNG colour type 6 = truecolour with alpha, i.e. no baked-in black or gold tile behind the crown.
  assert.equal(header[25], 6, 'logo must keep an alpha channel');
  assert.ok(!existsSync('public/images/guru-gold-logo.svg'), 'the recreated placeholder SVG should be gone');
});

test('every crown surface renders the shared GURU PNG', () => {
  const surfaces = [
    [setup, 'start-guru-mark'],         // start screen
    [setup, 'team-nav-game-brand'],     // team-selection header
    [setup, 'lobby-game-brand'],        // lobby header
    [app, 'manager-blank-avatar'],      // free-slot circle
  ];
  const png = '/images/guru-gold-logo.png';
  // The shared GameBrand component is the single source of the crown artwork, so a
  // surface may render the PNG inline or delegate to <GameBrand className="...">.
  assert.ok(brand.includes('images/guru-gold-logo.png'), 'GameBrand renders the shared GURU PNG');
  for (const [source, className] of surfaces) {
    const tags = source.match(new RegExp(`<[^>]*className=[^>]*${className}[^>]*>[\\s\\S]{0,160}?<img[^>]*>`, 'g')) ?? [];
    const inline = tags.some(tag => tag.includes(png));
    const delegated = new RegExp(`<GameBrand[^>]*className=[^>]*${className}`).test(source);
    assert.ok(inline || delegated, `${className} should render ${png}`);
  }
  assert.ok(!/guru-gold-logo\.svg/.test(setup + app), 'no surface should fall back to the placeholder SVG');
});

test('crown surfaces keep transparent backgrounds instead of gold tiles', () => {
  const block = styles.slice(styles.indexOf('Use the transparent GURU mark'));
  assert.ok(block.length > 0, 'the transparent mark overrides are missing');
  for (const selector of ['.start-guru-mark', '.team-nav-crown', '.lobby-brand-mark']) {
    const rule = block.match(new RegExp(`[^}]*\\${selector}[^{]*\\{[^}]*\\}`))?.[0] ?? '';
    assert.match(rule, /background:transparent!important/, `${selector} must not draw a gold tile`);
    assert.match(rule, /border:0(?![\d.])?!?important/, `${selector} must not draw a tile border`);
  }
  assert.match(block, /\.brand\.brand-host-lobby \.brand-mark\{background:transparent!important/, 'room header mark must stay transparent');

  // The room header crest carries no decorative ring or plate around the PNG.
  const roomMark = block.match(/\.app:not\(\.app-setup\)>\.brand\.brand-host-lobby \.brand-mark:has\(img\)\{[^}]*\}/)?.[0] ?? '';
  assert.ok(roomMark, 'the room header crest override is missing');
  assert.match(roomMark, /border:0!important/, 'the room header crest must not draw a ring');
  assert.match(roomMark, /background:transparent!important/, 'the room header crest must not draw a plate');
  assert.ok(!/#86edff/i.test(roomMark), 'no cyan hologram border around the crest');
});

function int(buffer, offset) {
  return buffer.readUInt32BE(offset);
}
