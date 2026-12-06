import assert from 'node:assert/strict';
import test from 'node:test';
import { stripPublicPhones } from '../js/api.js';
import { clearLeaguePasscode, hasPhoneBook, phoneFor, readPasscode, unlockPhones, withPasscode } from '../js/passcode.js';

function installStorage() {
  const mem = new Map();
  globalThis.localStorage = {
    getItem(key) { return mem.has(key) ? mem.get(key) : null; },
    setItem(key, value) { mem.set(key, String(value)); },
    removeItem(key) { mem.delete(key); }
  };
}

test('public player phones are dropped before the file is kept', () => {
  const league = stripPublicPhones({
    settings: { week: 2 },
    players: {
      'Wes Barton': { team: 7, hcp: 12, phone: '555-0199' },
      'Jim Frye': { team: 2, hcp: 1 }
    }
  });
  assert.equal(league.settings.week, 2);
  assert.equal(league.players['Wes Barton'].hcp, 12);
  assert.equal('phone' in league.players['Wes Barton'], false);
  assert.equal(stripPublicPhones(null), null);
});

test('a wrong passcode saves nothing, and a match is sent with the card', async () => {
  installStorage();
  clearLeaguePasscode();
  await assert.rejects(
    () => unlockPhones('nope', async () => {
      const err = new Error('nope');
      err.rejected = true;
      err.body = { ok: false, error: 'That passcode didn\'t match.' };
      throw err;
    }),
    /didn't match/
  );
  assert.equal(readPasscode(), '');
  assert.equal(hasPhoneBook(), false);
  assert.equal(withPasscode({ week: 2 }).passcode, undefined);

  const phones = await unlockPhones('league-secret', async payload => {
    assert.equal(payload.type, 'getPhones');
    assert.equal(payload.passcode, 'league-secret');
    return { ok: true, phones: { 'Wes Barton': '555-0100', 'Jim Frye': '' } };
  });
  assert.deepEqual(phones, { 'Wes Barton': '555-0100' });
  assert.equal(readPasscode(), 'league-secret');
  assert.equal(phoneFor('Wes Barton'), '555-0100');
  assert.equal(phoneFor('Jim Frye'), '');
  assert.equal(hasPhoneBook(), true);
  assert.equal(withPasscode({ week: 2, segments: [] }).passcode, 'league-secret');
  clearLeaguePasscode();
  assert.equal(readPasscode(), '');
  assert.equal(hasPhoneBook(), false);
});
