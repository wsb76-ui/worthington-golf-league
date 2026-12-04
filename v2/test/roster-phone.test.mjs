import assert from 'node:assert/strict';
import test from 'node:test';
import { state } from '../js/state.js';
import { renderRoster } from '../js/roster.js';

test('a roster row shows the phone and an info chip', () => {
  state.league = {
    players: {
      'Wes Barton': { team: 7, hcp: 12, phone: '555-0100' },
      'Jim Frye': { team: 2, hcp: 1 }
    },
    banked: {},
    duesPaid: {},
    buyins: {}
  };
  state.weeks = {};
  const html = renderRoster();
  assert.match(html, /data-player="Wes Barton"/);
  assert.match(html, /HCP 12 · 555-0100/);
  assert.match(html, /HCP 1</);
  assert.match(html, />Info</);
});
