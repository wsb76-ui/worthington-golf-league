import assert from 'node:assert/strict';
import test from 'node:test';
import { resumeSummary } from '../js/course.js';

test('the resume card names the side and the hole they were on', () => {
  const info = resumeSummary({
    side: 'back',
    hole: 4,
    players: [{ name: 'Wes Barton' }, { name: 'Ed Bargerstock' }]
  });
  assert.equal(info.names, 'Wes, Ed');
  assert.equal(info.side, 'Back 9');
  assert.equal(info.hole, 14);
  assert.equal(resumeSummary({ players: [] }), null);
});
