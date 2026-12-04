import assert from 'node:assert/strict';
import test from 'node:test';
import { playerMarks } from '../js/results.js';
import { weekBoard } from '../js/scoring.js';

function teamOf(board, team) {
  return board.find(t => t.team === team);
}

test('a results team keeps DNS rows, handicaps, and the week badges', () => {
  const roster = {
    'Wes Barton': { team: 7, hcp: 12 },
    'Ed Bargerstock': { team: 7, hcp: 4 },
    'Mike Hickman': { team: 7, hcp: 5 },
    'Vince Sanzotti': { team: 7, hcp: 7 },
    'Chris Remaley': { team: 7, hcp: 11 },
    'Pat Late': { team: 7, hcp: 10 }
  };
  const played = [
    ['Wes Barton', 11, 40, 29],
    ['Ed Bargerstock', 4, 38, 34],
    ['Mike Hickman', 5, 42, 37],
    ['Vince Sanzotti', 7, 45, 38],
    ['Chris Remaley', 11, 50, 39]
  ];
  const week = {
    players: played.map(([name, hcp, gross, net]) => ({ name, team: 7, hcp, gross, net }))
  };
  const team = teamOf(weekBoard(week, roster), 7);
  const marks = playerMarks(team, {
    skins: [{ player: 'Wes Barton', hole: 16, amount: 20 }],
    lowNet: { player: 'Ed Bargerstock', amount: 40 }
  });
  const byName = Object.fromEntries(marks.map(p => [p.name, p]));
  assert.equal(byName['Pat Late'].dns, true);
  assert.equal(byName['Pat Late'].hcp, 10);
  assert.equal(byName['Pat Late'].net, null);
  assert.equal(byName['Wes Barton'].dns, false);
  assert.equal(byName['Wes Barton'].hcp, 11);
  assert.equal(byName['Wes Barton'].skins, true);
  assert.equal(byName['Wes Barton'].counting, true);
  assert.equal(byName['Ed Bargerstock'].lowNet, true);
  const counting = marks.filter(p => p.counting).map(p => p.name);
  assert.equal(counting.length, 4);
  assert.equal(byName['Chris Remaley'].counting, false);
  assert.equal(byName['Chris Remaley'].dns, false);
});
