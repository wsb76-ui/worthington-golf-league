import assert from 'node:assert/strict';
import test from 'node:test';
import { state } from '../js/state.js';
import { homeNews } from '../js/news.js';

test('the home strip shows three announcements with their body text', () => {
  state.league = {
    announcements: [1, 2, 3, 4].map(n => ({
      title: 'Title ' + n,
      body: 'Body ' + n,
      date: 'Aug ' + n
    }))
  };
  const html = homeNews();
  assert.match(html, /Title 1/);
  assert.match(html, /Body 1/);
  assert.match(html, /Title 3/);
  assert.match(html, /Body 3/);
  assert.doesNotMatch(html, /Title 4/);
});
