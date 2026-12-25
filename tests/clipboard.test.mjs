import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { copyText, inviteMessage } from '../src/lib/clipboard.ts';

/** Minimal stand-ins for the browser pieces the helper touches. */
function stubEnv({ clipboard, execCommand }) {
  const calls = { exec: 0, removed: 0 };
  const area = {
    value: '',
    style: {},
    setAttribute() {},
    focus() {},
    select() {},
    setSelectionRange() {},
  };
  globalThis.document = {
    activeElement: { focus() {} },
    createElement: () => area,
    body: { appendChild: () => {}, removeChild: () => { calls.removed += 1; } },
    execCommand: (command) => {
      calls.exec += 1;
      return typeof execCommand === 'function' ? execCommand(command) : execCommand;
    },
  };
  globalThis.isSecureContext = true;
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard }, configurable: true, writable: true });
  return { calls, area };
}

test('the async clipboard is used first', async () => {
  let written = '';
  stubEnv({ clipboard: { writeText: async (text) => { written = text; } }, execCommand: true });
  assert.equal(await copyText('https://arena.test/#room=YQ9U&invite=abc'), 'copied');
  assert.match(written, /room=YQ9U/);
});

test('a blocked clipboard falls back to the hidden textarea copy', async () => {
  const { calls, area } = stubEnv({
    clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } },
    execCommand: true,
  });
  assert.equal(await copyText('https://arena.test/#room=YQ9U'), 'copied');
  assert.equal(calls.exec, 1, 'execCommand copy ran');
  assert.equal(area.value, 'https://arena.test/#room=YQ9U');
  assert.equal(calls.removed, 1, 'the textarea is cleaned up');
});

test('when nothing can write, the caller is told to copy by hand', async () => {
  stubEnv({ clipboard: { writeText: async () => { throw new Error('denied'); } }, execCommand: false });
  assert.equal(await copyText('https://arena.test/#room=YQ9U'), 'manual');
  stubEnv({ clipboard: undefined, execCommand: false });
  assert.equal(await copyText('https://arena.test/#room=YQ9U'), 'manual');
  assert.equal(await copyText(''), 'manual');
});

test('the invite button now reports failure instead of going silent', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /const result = await copyText\(text\);/, 'the result is inspected');
  assert.match(app, /result === 'manual'/, 'a blocked clipboard is surfaced');
  assert.match(app, /className="host-invite-manual"/, 'the link is shown so the host can copy it');
  assert.match(app, /readOnly/, 'the fallback field cannot be edited by mistake');
  assert.ok(!/await navigator\.clipboard\?\.writeText/.test(app), 'the silent optional-call bug is gone');
  const css = readFileSync('src/styles/lobby-v3.css', 'utf8');
  assert.match(css, /\.host-invite-manual \{/, 'the fallback field is styled');
});

test('invite copy text prefers the full link, then the room code', () => {
  assert.equal(inviteMessage('https://a.test/#room=X1', 'X1'), 'https://a.test/#room=X1');
  assert.equal(inviteMessage('', 'X1'), 'Room code X1');
  assert.equal(inviteMessage('', ''), '');
});

test('the lobby header is 44px and the content sits back inside the gutters', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('slimmer still, content back inside'));
  assert.match(block, /height: 44px !important/, 'the bar is slimmer');
  assert.match(block, /padding: 0 max\(22px, calc\(50vw - 318px\)\) !important/, 'content shifts back in from the edges');
  assert.match(block, /width: 32px !important/, 'controls shrink with the bar');
});

test('the header row is left-anchored with the icons on the right edge', () => {
  const v3 = readFileSync('src/styles/lobby-v3.css', 'utf8');
  const block = v3.slice(v3.indexOf('header back to a left-anchored row'));
  assert.match(block, /justify-content: flex-start !important/, 'back, team and title sit on the left');
  assert.match(block, /padding: 0 10px !important/, 'the back arrow keeps a 10px gutter');
  assert.match(block, /\.grow \{[\s\S]{0,60}flex: 1 1 auto !important/, 'the title pushes the icons right');
  assert.match(block, /host-header-audio \{[\s\S]{0,40}margin-left: auto !important/, 'mute and settings head to the right edge');
});
