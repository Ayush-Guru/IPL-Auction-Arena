import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles/setup-align.css', 'utf8');

test('all five setup screens share one padding/gap rhythm', () => {
  assert.match(css, /--setup-pad:\s*clamp\(/, 'one shared side padding');
  assert.match(css, /--setup-gap:\s*clamp\(/, 'one shared gap');
  assert.match(css, /\.lobby-setup-screen \.lobby-main \{[^}]*padding: 0 var\(--setup-pad\) var\(--setup-pad\)/, 'container uses the shared padding');
  assert.match(css, /\.lobby-setup-screen \.lobby-header \{[^}]*padding-left: max\(var\(--setup-pad\)/, 'header lines up with the container');
});

test('the settings block is vertically centred', () => {
  assert.match(css, /\.detail > \.settings \{[^}]*justify-content: center/, 'settings column centres its content');
  assert.match(css, /\.settings-scroll \{[^}]*justify-content: center/, 'the card stack centres as well');
  assert.match(css, /\.launch-actions \{[^}]*flex: 0 0 auto/, 'launch buttons stay attached to the centred block');
});

test('every mode renders on the same six column grid', () => {
  assert.match(css, /\.open-bid-settings-grid \{[^}]*grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/, 'six column rhythm');
  assert.match(css, /\.open-bid-layout,[\s\S]{0,400}display: contents/, 'per-mode row wrappers flatten into that grid');
  assert.match(css, /\.open-bid-players \{ order: 1; \}/, 'players first');
  assert.match(css, /\.open-bid-purse \{\s*order: 4;\s*grid-column: span 6;/, 'purse spans the full width');
  assert.match(css, /\.open-bid-timer,\s*\.lobby-setup-screen \.open-bid-pools,\s*\.lobby-setup-screen \.open-bid-wheel \{\s*order: 5;\s*grid-column: span 3;/, 'timer/pool split the row in half');
  assert.match(css, /\.open-bid-tournament,\s*\.lobby-setup-screen \.open-bid-overs,\s*\.lobby-setup-screen \.open-bid-simulation \{\s*order: 6;\s*grid-column: span 2;/, 'tournament/overs/simulation are thirds');
});

test('alignment layer does not restyle buttons or values', () => {
  assert.doesNotMatch(css, /background(-color)?:/, 'no colour changes');
  assert.doesNotMatch(css, /font-(size|family|weight):/, 'no typography changes');
  const borderDecls = css
    .split(';')
    .filter((declaration) => /(^|[{\s])border(-[a-z]+)?\s*:/.test(declaration) && !/border-radius\s*:/.test(declaration));
  assert.deepEqual(borderDecls, [], 'no borders touched');
});
