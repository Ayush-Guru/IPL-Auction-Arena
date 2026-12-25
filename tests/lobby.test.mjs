import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const css = postcss.parse(readFileSync('src/styles/landscape-phone.css', 'utf8'));
const app = readFileSync('src/App.tsx', 'utf8');

function declarations(selector) {
  const found = {};
  css.walkRules(rule => {
    if (rule.selector.split(',').map((part) => part.trim()).includes(selector)) {
      rule.walkDecls(decl => { found[decl.prop] = decl.value; });
    }
  });
  return found;
}

test('closed lobby seats render a small outlined lock instead of a filled black blob', () => {
  const lock = declarations('.manager-lock');
  assert.ok(lock.width && parseFloat(lock.width) <= 48, 'lock chip must stay seat-sized');
  assert.equal(lock['border-radius'], '50%', 'lock chip sits inside a dashed seat circle');

  const svg = declarations('.manager-lock svg');
  assert.equal(svg.fill, 'none', 'lock icon must not be filled with the default black');
  assert.equal(svg.stroke, 'currentColor');
  assert.ok(parseFloat(svg.width) <= 24, 'lock icon must stay small inside its chip');

  const closed = declarations('.manager-closed-state');
  assert.equal(closed.display, 'flex', 'lock and label share one row');
});

test('the free-slot GURU mark keeps breathing room inside the dashed circle', () => {
  const img = declarations('.manager-blank-avatar img');
  assert.ok(parseFloat(img.width) <= 70, 'crown and wordmark must not touch the dashed ring');
  assert.equal(img['object-fit'], 'contain');
});

test('room capacity is announced as one group', () => {
  assert.match(app, /className="host-capacity" role="group" aria-label=\{`Room capacity: \$\{pendingOpts\.teams\.length\} of \$\{roomTeamMax\} seats`\}/);
  assert.match(app, /className="host-joined-count" aria-live="polite"/);
});

test('the room details rail and seat cards match the approved lobby mock', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const main = readFileSync('src/main.tsx', 'utf8');

  assert.match(app, /className="lobby host-lobby-layout lobby-v3"/, 'host lobby uses the v3 layout');
  assert.match(app, /className="lobby host-lobby-layout guest-manager-layout lobby-v3"/, 'guest lobby uses the v3 layout');
  assert.match(main, /import '\.\/styles\/lobby-v3\.css';/, 'the v3 stylesheet must be imported');

  // Seat copy: open slots advertise the bot fallback, closed slots quote the capacity.
  assert.equal((app.match(/Open slot · bot if unclaimed/g) ?? []).length, 2, 'host and guest open seats share the copy');
  assert.match(app, /Locked \(Capacity \{lobbySeatCount\}\/\{lobbySeatMax\}\)/);

  // Rail content.
  for (const label of ['Room details', 'Room code', 'Copy invite link', 'Room overview', 'Close room']) {
    assert.ok(app.includes(label), `room details rail is missing "${label}"`);
  }
  assert.match(app, /All \$\{pendingOpts\.teams\.length\} slots ready/, 'start button explains when the room is ready');

  // Styles: cards, gold code tiles and the CTA live in the v3 sheet.
  assert.match(v3, /\.lobby-v3\.lobby-v3 \.host-lobby-managers \.manager-slot \{/);
  assert.match(v3, /\.lobby-v3\.lobby-v3 \.host-lobby-sidebar \.room-code span \{/);
  assert.match(v3, /\.lobby-v3\.lobby-v3 \.host-start-auction \{/);
});

test('claimed seats show the team crest at full size inside the avatar ring', () => {
  const root = postcss.parse(readFileSync('src/styles/lobby-v3.css', 'utf8'));
  let crest = null;
  let clipped = false;
  root.walkRules(rule => {
    if (/\.manager-slot\.joined \.manager-avatar/.test(rule.selector) && /\.crest/.test(rule.selector)) {
      crest = {};
      rule.walkDecls(decl => { crest[decl.prop] = decl.value; });
    }
    if (/\.manager-slot \.manager-avatar,/.test(rule.selector)) {
      rule.walkDecls(decl => { if (decl.prop === 'overflow' && decl.value === 'hidden') clipped = true; });
    }
  });
  assert.ok(crest, 'claimed seat crest rule is missing');
  assert.equal(crest.width, '100%', 'claimed seat crest fills the circle');
  assert.equal(crest.height, '100%');
  assert.ok(clipped, 'the crest is clipped by the ring');
});
