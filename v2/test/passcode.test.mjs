import assert from 'node:assert/strict';
import test from 'node:test';
import { stripPublicPhones } from '../js/api.js';
import { deviceId, hasPhoneBook, loginWithCode, normalizeCode, phoneFor, readPlayer, readPlayerCode, signOut, withPlayerCode } from '../js/passcode.js';

function installStorage() {
  const mem = new Map();
  globalThis.localStorage = {
    getItem(key) { return mem.has(key) ? mem.get(key) : null; },
    setItem(key, value) { mem.set(key, String(value)); },
    removeItem(key) { mem.delete(key); }
  };
}

const session = { players: [{ name: 'Group Mate' }], scores: { 'Group Mate': [4] } };

test('public player phones are dropped before the file is kept', () => {
  const league = stripPublicPhones({
    settings: { week: 2 },
    players: {
      'Pat Sample': { team: 1, hcp: 12, phone: '555-0199' },
      'Jo Example': { team: 2, hcp: 1 }
    }
  });
  assert.equal(league.settings.week, 2);
  assert.equal(league.players['Pat Sample'].hcp, 12);
  assert.equal('phone' in league.players['Pat Sample'], false);
  assert.equal(stripPublicPhones(null), null);
});

test('a wrong code saves nothing, and five failures stop further tries', async () => {
  installStorage();
  signOut();
  let calls = 0;
  const reject = async () => {
    calls += 1;
    const err = new Error('no');
    err.rejected = true;
    throw err;
  };
  for (let i = 0; i < 5; i++) {
    await assert.rejects(() => loginWithCode('0000', reject), /didn't match/);
  }
  assert.equal(calls, 5);
  await assert.rejects(() => loginWithCode('0000', reject), /didn't match/);
  assert.equal(calls, 5);
  assert.equal(readPlayer(), null);
  assert.equal(readPlayerCode(), '');
  assert.equal(withPlayerCode({ week: 2 }).playerCode, undefined);
  signOut();
});

test('a matching last-4 signs that player in and rides along on the card', async () => {
  installStorage();
  signOut();
  const player = await loginWithCode('5550100', async payload => {
    assert.equal(payload.type, 'login');
    assert.equal(payload.code, '0100');
    assert.equal(payload.deviceId, deviceId());
    return { ok: true, player: 'Pat Sample', team: 3, phones: { 'Pat Sample': '555-0100', 'Jo Example': '' } };
  });
  assert.equal(player.name, 'Pat Sample');
  assert.equal(player.team, 3);
  assert.equal(readPlayerCode(), '0100');
  assert.equal(phoneFor('Pat Sample'), '555-0100');
  assert.equal(phoneFor('Jo Example'), '');
  assert.equal(hasPhoneBook(), true);
  assert.equal(normalizeCode('555-0100'), '0100');
  const card = withPlayerCode({ week: 2, segments: [], session });
  assert.equal(card.playerCode, '0100');
  assert.equal(card.submitter, 'Pat Sample');
  assert.equal(card.session.players[0].name, 'Group Mate');
  signOut();
  assert.equal(readPlayer(), null);
  assert.equal(hasPhoneBook(), false);
  assert.equal(card.session.players.length, 1);
});
