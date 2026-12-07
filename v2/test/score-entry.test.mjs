import assert from 'node:assert/strict';
import test from 'node:test';
import { runningTotal, scoreDotClass, scoreShape } from '../js/course.js';
import { nearestLeagueDates } from '../js/home.js';

const cal = [
  { week: 1, date: '2026-05-04' },
  { week: 2, date: '2026-05-11' },
  { week: 3, date: '2026-05-18' },
  { week: 4, date: '2026-06-01' }
];

test('score buttons use the golf shapes', () => {
  // par 4: eagle, birdie, par, bogey, double, triple all share one helper
  assert.equal(scoreShape(1, 4), 'eagle');
  assert.equal(scoreShape(2, 4), 'eagle');
  assert.equal(scoreShape(3, 4), 'birdie');
  assert.equal(scoreShape(4, 4), '');
  assert.equal(scoreShape(5, 4), 'bogey');
  assert.equal(scoreShape(6, 4), 'dbl');
  assert.equal(scoreShape(7, 4), 'dbl');
  assert.equal(scoreShape(8, 4), 'dbl');
  // par 3 and par 5, including a two-digit double-or-worse
  assert.equal(scoreShape(1, 3), 'eagle');
  assert.equal(scoreShape(2, 3), 'birdie');
  assert.equal(scoreShape(3, 3), '');
  assert.equal(scoreShape(4, 3), 'bogey');
  assert.equal(scoreShape(5, 3), 'dbl');
  assert.equal(scoreShape(6, 3), 'dbl');
  assert.equal(scoreShape(3, 5), 'eagle');
  assert.equal(scoreShape(4, 5), 'birdie');
  assert.equal(scoreShape(5, 5), '');
  assert.equal(scoreShape(6, 5), 'bogey');
  assert.equal(scoreShape(7, 5), 'dbl');
  assert.equal(scoreShape(10, 5), 'dbl');
  assert.equal(scoreShape(null, 4), '');
  assert.equal(scoreShape('', 4), '');
});

test('review dots use the same shapes', () => {
  assert.equal(scoreDotClass(null, 4), 'miss');
  assert.equal(scoreDotClass('', 4), 'miss');
  assert.equal(scoreDotClass(2, 4), 'eagle');
  assert.equal(scoreDotClass(3, 4), 'birdie');
  assert.equal(scoreDotClass(4, 4), 'par');
  assert.equal(scoreDotClass(5, 4), 'bogey');
  assert.equal(scoreDotClass(6, 4), 'dbl');
  assert.equal(scoreDotClass(7, 4), 'dbl');
  assert.equal(scoreDotClass(1, 3), 'eagle');
  assert.equal(scoreDotClass(10, 5), 'dbl');
});

test('a running total is gross so far, and net once the nine is full', () => {
  assert.equal(runningTotal(0, 9, 0, 12), '');
  assert.equal(runningTotal(5, 9, 24, 12), 'thru 5 · 24');
  assert.equal(runningTotal(9, 9, 41, 12), '41 net 29');
});

test('the Monday picker offers the three nearest league dates', () => {
  assert.deepEqual(nearestLeagueDates(cal, '2026-05-05').map(c => c.date), [
    '2026-05-04', '2026-05-11', '2026-05-18'
  ]);
  assert.deepEqual(nearestLeagueDates(cal, '2026-05-11').map(c => c.date), [
    '2026-05-11', '2026-05-18', '2026-06-01'
  ]);
  assert.equal(nearestLeagueDates(cal, '2026-05-05').length, 3);
});
