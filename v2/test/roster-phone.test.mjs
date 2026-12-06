import assert from 'node:assert/strict';
import test from 'node:test';
import { state } from '../js/state.js';
import { renderRoster } from '../js/roster.js';
import { clearLeaguePasscode, unlockPhones } from '../js/passcode.js';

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
  clearLeaguePasscode();
  state.league = {
    players: {
      'Wes Barton': { team: 7, hcp: 12, phone: '555-0199' },
      'Jim Frye': { team: 2, hcp: 1, phone: '555-0198' }
    },
    banked: {},
    duesPaid: {},
    buyins: {}
  };
  state.weeks = {};
  const locked = renderRoster();
  assert.match(locked, /Enter the league passcode to see phone numbers/);
  assert.doesNotMatch(locked, /555-0199/);
  assert.doesNotMatch(locked, /555-0100/);
  assert.match(locked, />Info</);

  await unlockPhones('league-secret', async () => ({ ok: true, phones: { 'Wes Barton': '555-0100' } }));
  const html = renderRoster();
  assert.match(html, /data-player="Wes Barton"/);
  assert.match(html, /HCP 12 · 555-0100/);
  assert.match(html, /HCP 1</);
  assert.doesNotMatch(html, /555-0199/);
  assert.doesNotMatch(html, /555-0198/);
  assert.match(html, />Info</);
});
