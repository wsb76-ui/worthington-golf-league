import assert from 'node:assert/strict';
import test from 'node:test';
import { longDate } from '../js/format.js';
import { eventsFromPublished, prizeLines } from '../js/schedule.js';

test('a published calendar replaces the generated Mondays', () => {
  assert.equal(eventsFromPublished({ calEvents: null }), null);
  assert.equal(eventsFromPublished({ calEvents: [] }), null);
  const rows = eventsFromPublished({
    calEvents: [
      { date: '2026-08-29', type: 'outing', name: 'End-of-Season Outing', sub: 'Dinner at The Farm' },
      { date: '2026-03-09', type: 'meeting', name: 'Pre-Season Meeting', sub: '8 PM' }
    ]
  });
  assert.equal(rows[0].title, 'Pre-Season Meeting');
  assert.equal(rows[0].pill, 'Meeting');
  assert.equal(rows[1].kind, 'outing');
  assert.equal(rows[1].which, 'end');
});

test('outing prizes keep only the lines that were filled in', () => {
  assert.deepEqual(prizeLines({ p1: 'Closest wins a sleeve', p2: '', p4: 'Longest drive' }).map(row => row[0]), [
    'Low gross',
    'Long drive'
  ]);
  assert.deepEqual(prizeLines(null), []);
});

test('a day popup can use the long date', () => {
  assert.equal(longDate('2026-08-24'), 'Monday, August 24');
});
