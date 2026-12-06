import assert from 'node:assert/strict';
import test from 'node:test';
import { sideForWeek } from '../js/course.js';
import { defaultCardSide, defaultSideWeek } from '../js/home.js';

const league = {
  settings: {},
  calendar: [
    { week: 1, date: '2026-05-04' },
    { week: 2, date: '2026-05-11' },
    { week: 5, date: '2026-06-01' },
    { week: 6, date: '2026-06-08' }
  ]
};

test('odd weeks default to the back nine and even weeks to the front', () => {
  assert.equal(sideForWeek(1), 'back');
  assert.equal(sideForWeek(2), 'front');
  assert.equal(defaultSideWeek(league, '2026-05-04'), 1);
  assert.equal(defaultCardSide(league, '2026-05-04'), 'back');
  assert.equal(defaultCardSide(league, '2026-05-11'), 'front');
  assert.equal(defaultCardSide(league, '2026-05-12'), 'front');
});

test('a shift flips that week and every later week, and a one-week override wins', () => {
  const rotation = { shifts: [5], overrides: { 7: 'back' } };
  assert.equal(sideForWeek(4, rotation), 'front');
  assert.equal(sideForWeek(5, rotation), 'front');
  assert.equal(sideForWeek(6, rotation), 'back');
  assert.equal(sideForWeek(7, rotation), 'back');
  const shiftedBack = { shifts: [5, 8] };
  assert.equal(sideForWeek(8, shiftedBack), 'front');
  assert.equal(sideForWeek(9, shiftedBack), 'back');
});

test('a calendar row side flips only that week', () => {
  const calendar = [{ week: 2, date: '2026-05-11', side: 'back' }];
  assert.equal(sideForWeek(2, null, calendar), 'back');
  assert.equal(sideForWeek(4, null, calendar), 'front');
  const leagueWithRow = {
    settings: { sideRotation: { shifts: [1] } },
    calendar
  };
  assert.equal(defaultCardSide(leagueWithRow, '2026-05-11'), 'back');
  assert.equal(defaultCardSide({ ...league, settings: { sideRotation: { shifts: [1] } } }, '2026-05-04'), 'front');
});
