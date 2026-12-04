import assert from 'node:assert/strict';
import test from 'node:test';
import { moneyLeaders, payoutWeeks, teamStandings } from '../js/scoring.js';

test('the standings week column is the last regular week, with the short-card flag', () => {
  const weeks = {
    10: { players: [1, 2, 3, 4].map(n => ({ name: 'P' + n, team: 1, net: 30 })) },
    11: { players: [{ name: 'P1', team: 1, net: 20 }] }
  };
  const table = teamStandings(weeks);
  const team = table.rows.find(row => row.team === 1);
  assert.equal(table.lastReg, 11);
  assert.equal(team.last.score, 170);
  assert.equal(team.last.penalty, true);
  assert.equal(team.last.missing, 3);
});

test('skins and low net list newest week first, and money leaders need two weeks', () => {
  const one = { 10: { skins: [], lowNet: { player: 'Kevin Frye', amount: 57 } } };
  assert.deepEqual(payoutWeeks(one), [10]);
  assert.deepEqual(moneyLeaders(one), []);

  const book = {
    12: {
      skins: [{ player: 'Wes Barton', hole: 16, amount: '20' }, { player: 'Ed Bargerstock', hole: 11, amount: 10 }],
      lowNet: { player: 'Wes Barton', amount: 40 }
    },
    14: {
      skins: [{ player: 'Wes Barton', hole: 3, amount: 15 }],
      lowNet: { player: 'Kevin Frye', amount: '$25' }
    },
    13: { skins: [], lowNet: {} }
  };
  assert.deepEqual(payoutWeeks(book), [14, 12]);
  assert.deepEqual(moneyLeaders(book), [
    { name: 'Wes Barton', amount: 75, rank: 1 },
    { name: 'Kevin Frye', amount: 25, rank: 2 },
    { name: 'Ed Bargerstock', amount: 10, rank: 3 }
  ]);
});

test('money leaders keep ten names and break ties by name', () => {
  const skins = [];
  for (let i = 0; i < 12; i++) skins.push({ player: 'Player ' + String.fromCharCode(65 + i), hole: 1, amount: i === 0 ? 5 : 10 });
  const book = {
    1: { skins, lowNet: null },
    2: { skins: [{ player: 'Player A', hole: 2, amount: 5 }], lowNet: null }
  };
  const leaders = moneyLeaders(book);
  assert.equal(leaders.length, 10);
  assert.equal(leaders[0].name, 'Player A');
  assert.equal(leaders[0].amount, 10);
  assert.equal(leaders[9].name, 'Player J');
});
