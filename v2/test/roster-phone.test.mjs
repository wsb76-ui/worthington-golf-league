import assert from 'node:assert/strict';
import test from 'node:test';
import { state } from '../js/state.js';
import { renderRoster } from '../js/roster.js';
import { loginWithCode, signOut } from '../js/passcode.js';

function installStorage() {
  const mem = new Map();
  globalThis.localStorage = {
    getItem(key) { return mem.has(key) ? mem.get(key) : null; },
    setItem(key, value) { mem.set(key, String(value)); },
    removeItem(key) { mem.delete(key); }
  };
}

test('a roster row shows a cached phone and ignores the public file', async () => {
  installStorage();
  signOut();
  state.league = {
    players: {
      'Pat Sample': { team: 7, hcp: 12, phone: '555-0199' },
      'Jo Example': { team: 2, hcp: 1, phone: '555-0198' },
      'Casey None': { team: 3, hcp: 8 }
    },
    banked: {},
    duesPaid: {},
    buyins: {}
  };
  state.weeks = {};
  const locked = renderRoster();
  assert.match(locked, /last 4 digits/);
  assert.match(locked, /Casey None/);
  assert.doesNotMatch(locked, /555-0199/);
  assert.doesNotMatch(locked, /555-0100/);
  assert.match(locked, />Info</);
  assert.doesNotMatch(locked, /Pick your name/);

  await loginWithCode('0100', async () => ({ ok: true, player: 'Pat Sample', team: 7, phones: { 'Pat Sample': '555-0100' } }));
  const html = renderRoster();
  assert.match(html, /data-player="Pat Sample"/);
  assert.match(html, /HCP 12 · 555-0100/);
  assert.match(html, /HCP 1</);
  assert.doesNotMatch(html, /555-0199/);
  assert.doesNotMatch(html, /555-0198/);
  assert.match(html, />Info</);
  signOut();
});
