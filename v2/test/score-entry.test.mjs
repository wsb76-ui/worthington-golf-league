import assert from 'node:assert/strict';
import test from 'node:test';
import { runningTotal, scoreShape } from '../js/course.js';
import { nearestLeagueDates } from '../js/home.js';

const cal = [
  { week: 1, date: '2026-05-04' },
  { week: 2, date: '2026-05-11' },
  { week: 3, date: '2026-05-18' },
  { week: 4, date: '2026-06-01' }
];

test('score buttons use the golf shapes', () => {
  assert.equal(scoreShape(2, 4), 'eagle');
  assert.equal(scoreShape(3, 4), 'birdie');
  assert.equal(scoreShape(4, 4), '');
  assert.equal(scoreShape(5, 4), '');
  assert.equal(scoreShape(6, 4), 'dbl');
  assert.equal(scoreShape(7, 4), 'dbl2');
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
