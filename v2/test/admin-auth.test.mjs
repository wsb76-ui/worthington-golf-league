import assert from 'node:assert/strict';
import test from 'node:test';
import { adminName, adminToken, clearAdminToken, verifyAdmin, withAdminToken } from '../js/admin-auth.js';

test('verifyAdmin keeps a short-lived token and never the PIN', async () => {
  clearAdminToken();
  const sent = [];
  const expiresAt = Date.now() + 60 * 1000;
  const record = await verifyAdmin('1234', async payload => {
    sent.push(payload);
    return { ok: true, token: 'tok-1', admin: 'Commissioner', expiresAt };
  });
  assert.deepEqual(sent, [{ type: 'verifyAdmin', pin: '1234' }]);
  assert.equal(record.token, 'tok-1');
  assert.equal(adminToken(), 'tok-1');
  assert.equal(adminName(), 'Commissioner');
  const action = withAdminToken({ type: 'publish' });
  assert.equal(action.adminToken, 'tok-1');
  assert.equal(action.pin, undefined);
  const stored = JSON.stringify(record);
  assert.doesNotMatch(stored, /1234/);
  clearAdminToken();
  assert.equal(adminToken(), '');
  assert.equal(withAdminToken({ type: 'publish' }).adminToken, undefined);
});

test('an expired admin token is dropped', async () => {
  clearAdminToken();
  await verifyAdmin('1234', async () => ({
    ok: true,
    token: 'tok-old',
    admin: 'Commissioner',
    expiresAt: Date.now() - 1000
  }));
  assert.equal(adminToken(), '');
  assert.equal(adminName(), '');
});
