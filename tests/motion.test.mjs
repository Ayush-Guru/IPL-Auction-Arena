import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

test('CSS keyframes animate compositor properties only', () => {
  for (const file of ['base', 'arena', 'matchroom', 'phase0', 'night-stadium']) {
    const root = postcss.parse(readFileSync(`src/styles/${file}.css`, 'utf8'));
    root.walkAtRules('keyframes', rule => rule.walkDecls(decl => {
      assert.ok(['transform', 'opacity', 'animation-timing-function'].includes(decl.prop), `${file}: ${rule.params} animates ${decl.prop}`);
    }));
  }
});
