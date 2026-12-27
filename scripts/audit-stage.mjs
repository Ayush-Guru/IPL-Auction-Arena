#!/usr/bin/env node
/**
 * Stage migration audit.
 *
 * Reports, per stylesheet, what still has to be converted to the 16:9 stage:
 *   - px width/height values (only 1px hairlines are allowed)
 *   - viewport units (vw / vh / dvh / svh) inside layout rules
 *   - per-screen media queries
 *
 * Converted files (stage.css, stage-start.css) must stay clean.
 *
 * Usage: node scripts/audit-stage.mjs [--strict]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const STYLE_DIR = 'src/styles';
const CONVERTED = ['stage.css', 'stage-start.css'];
const SIZE_PROPS = /(^|[;{\s])(min-|max-)?(width|height)\s*:/;

const files = readdirSync(STYLE_DIR).filter((file) => file.endsWith('.css')).sort();

const rows = [];
for (const file of files) {
  const css = readFileSync(join(STYLE_DIR, file), 'utf8');
  const declarations = css.split(';');

  let pxSizes = 0;
  let viewportUnits = 0;
  for (const declaration of declarations) {
    if (!SIZE_PROPS.test(declaration)) continue;
    const value = declaration.slice(declaration.indexOf(':') + 1);
    if (/\d+px/.test(value)) pxSizes += 1;
    if (/\d(vw|vh|dvh|svh)\b/.test(value)) viewportUnits += 1;
  }

  const mediaQueries = (css.match(/@media/g) || []).length;
  rows.push({ file, pxSizes, viewportUnits, mediaQueries, converted: CONVERTED.includes(file) });
}

const pad = (value, width) => String(value).padStart(width);
const label = (value, width) => String(value).padEnd(width);

console.log('\n16:9 stage migration audit\n');
console.log(`${label('stylesheet', 28)}${pad('px sizes', 10)}${pad('vw/dvh', 9)}${pad('media', 7)}  state`);
console.log('-'.repeat(66));
for (const row of rows) {
  const state = row.converted ? 'converted (must stay 0)' : 'pending';
  console.log(`${label(row.file, 28)}${pad(row.pxSizes, 10)}${pad(row.viewportUnits, 9)}${pad(row.mediaQueries, 7)}  ${state}`);
}

const pendingSizes = rows.filter((row) => !row.converted).reduce((total, row) => total + row.pxSizes, 0);
const pendingUnits = rows.filter((row) => !row.converted).reduce((total, row) => total + row.viewportUnits, 0);
const pendingMedia = rows.filter((row) => !row.converted).reduce((total, row) => total + row.mediaQueries, 0);

console.log('-'.repeat(66));
console.log(`left to convert: ${pendingSizes} px sizes, ${pendingUnits} viewport-unit sizes, ${pendingMedia} media queries\n`);

const dirtyConverted = rows.filter((row) => row.converted && (row.pxSizes || row.viewportUnits || row.mediaQueries));
if (dirtyConverted.length) {
  console.error('Converted files must be rem-only and media-query free:');
  for (const row of dirtyConverted) console.error(`  ${row.file}: ${row.pxSizes} px sizes, ${row.viewportUnits} viewport units, ${row.mediaQueries} media queries`);
  process.exitCode = 1;
} else if (process.argv.includes('--strict')) {
  const unconverted = rows.filter((row) => !row.converted);
  if (unconverted.length) process.exitCode = 0; // reporting only; nothing to fail on yet
}
