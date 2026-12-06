import assert from 'node:assert/strict';
import test from 'node:test';
import { state } from '../js/state.js';
import { renderRoster } from '../js/roster.js';

function hubRows(markup) {
  const out = [];
  const re = /<button class="hub"[^>]*data-player="([^"]*)"[^>]*>[\s\S]*?<b>([\s\S]*?)<\/b>/g;
  let match;
  while ((match = re.exec(markup))) {
    out.push({
      attr: match[1],
      label: match[2].replace(/<[^>]+>/g, '')
    });
  }
  return out;
}

test('a banked roster row keeps the player name on data-player', () => {
  state.league = {
    players: {
      'Wes Barton': { team: 7, hcp: 12 },
      'Jim Frye': { team: 2, hcp: 1 }
    },
    banked: {
      'Wes Barton': [{ gross: 40, hcp: 12, side: 'back', played: '5/4' }]
    },
    duesPaid: {},
    buyins: {}
  };
  state.weeks = {};
  const rows = hubRows(renderRoster());
  const wes = rows.find(row => row.attr === 'Wes Barton');
  const jim = rows.find(row => row.attr === 'Jim Frye');
  assert.ok(wes, 'Wes Barton row is addressable by data-player');
  assert.match(wes.label, /Wes Barton/);
  assert.match(wes.label, /🏦/);
  assert.notEqual(wes.label.trim(), wes.attr);
  assert.ok(jim);
  assert.equal(jim.label.trim(), 'Jim Frye');
  assert.doesNotMatch(jim.label, /🏦/);
});
