import assert from 'node:assert/strict';
import test from 'node:test';
import { pushLabel } from '../js/format.js';
import { GREENS, greenTopo } from '../js/greens.js';

test('notification copy follows the browser permission', () => {
  assert.equal(pushLabel('default').showBanner, true);
  assert.equal(pushLabel('default').label, 'Enable notifications');
  assert.equal(pushLabel('granted').disabled, true);
  assert.equal(pushLabel('granted').showBanner, false);
  assert.match(pushLabel('denied').label, /Blocked/);
  assert.match(pushLabel('unsupported').label, /Home Screen/);
});

test('the green drawing is a slope map with a downhill arrow', () => {
  const svg = greenTopo(GREENS[1]);
  assert.match(svg, /<svg/);
  assert.match(svg, /arrow = downhill/);
  assert.match(svg, /% grade|10%\+/);
  assert.match(svg, /yds deep/);
  assert.equal(greenTopo(null), '');
  assert.equal(greenTopo({ c: [1, 2] }), '');
});
