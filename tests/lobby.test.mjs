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
