import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  decidePush,
  pushWorkerTarget,
  scopesCollide,
  shouldRequestPermission
} from '../js/push.js';

const root = new URL('..', import.meta.url);

test('permission is requested only from an explicit tap while still undecided', () => {
  assert.equal(shouldRequestPermission('ask', true), true);
  assert.equal(shouldRequestPermission('ask', false), false);
  for (const action of ['on', 'denied', 'home-screen', 'unsupported']) {
    assert.equal(shouldRequestPermission(action, true), false);
  }
});

test('iPhone Safari is not asked, and a granted phone is not asked again', () => {
  assert.equal(decidePush({ permission: 'default', ios: true, standalone: false, subscribed: false }), 'home-screen');
  assert.equal(decidePush({ permission: 'granted', ios: true, standalone: true, subscribed: false }), 'on');
  assert.equal(decidePush({ permission: 'granted', ios: false, standalone: false, subscribed: false }), 'on');
  assert.equal(decidePush({ permission: 'default', ios: false, standalone: false, subscribed: true }), 'on');
  assert.equal(decidePush({ permission: 'denied', ios: false, standalone: true, subscribed: false }), 'denied');
  assert.equal(decidePush({ permission: 'default', ios: false, standalone: false, subscribed: false }), 'ask');
  assert.equal(decidePush({ permission: 'default', ios: true, standalone: true, subscribed: false }), 'ask');
});

test('push worker scope stays under v2 and does not share the app scope', () => {
  const page = 'https://wsb76-ui.github.io/worthington-golf-league/v2/index.html';
  const target = pushWorkerTarget(page);
  assert.equal(target.appScope, '/worthington-golf-league/v2/');
  assert.equal(target.scope, '/worthington-golf-league/v2/onesignal/');
  assert.equal(target.path, '/worthington-golf-league/v2/onesignal');
  assert.equal(target.serviceWorkerPath, 'OneSignalSDKWorker.js');
  assert.equal(scopesCollide(target.appScope, target.scope), false);
  assert.notEqual(target.scope, '/worthington-golf-league/');
  assert.ok(target.scope.startsWith(target.appScope));

  const local = pushWorkerTarget('http://127.0.0.1:9/v2/#/home');
  assert.equal(local.scope, '/v2/onesignal/');
  assert.equal(scopesCollide(local.appScope, local.scope), false);
});

test('manifest identity stays relative and the cache worker does not take the push scope', () => {
  const manifest = JSON.parse(readFileSync(new URL('./manifest.json', root), 'utf8'));
  assert.equal(manifest.id, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');

  const sw = readFileSync(new URL('./sw.js', root), 'utf8');
  assert.match(sw, /const CACHE = 'wgl-v2-17'/);
  assert.equal(sw.includes('.unregister('), false);
  assert.match(sw, /onesignal/);
  const worker = readFileSync(new URL('./onesignal/OneSignalSDKWorker.js', root), 'utf8');
  assert.match(worker, /OneSignalSDK\.sw\.js/);
});
