import assert from 'node:assert/strict';
import test from 'node:test';
import { enqueueShadow, postScript, postShadowCard, readShadowQueue, retryShadowQueue, submitScorecard, tagCard } from '../js/api.js';
import { SHADOW_SCRIPT_URL } from '../js/config.js';

function installStorage() {
  const mem = new Map();
  globalThis.localStorage = {
    getItem(key) { return mem.has(key) ? mem.get(key) : null; },
    setItem(key, value) { mem.set(key, String(value)); },
    removeItem(key) { mem.delete(key); }
  };
}

const card = {
  week: 2,
  cardId: 'wgl-same',
  passcode: 'league-secret',
  segments: [{ side: 'front', entries: [] }]
};

test('both posts share the card id and the official reply is the one that counts', async () => {
  installStorage();
  let officialCard = null;
  let shadowCard = null;
  let shadowFinished = false;
  const out = await submitScorecard(card, {
    officialPost: async payload => {
      officialCard = payload;
      return { ok: true, rows: 1, dupes: 0 };
    },
    shadowPost: async payload => {
      shadowCard = payload;
      await new Promise(resolve => setTimeout(resolve, 40));
      shadowFinished = true;
    }
  });
  assert.equal(out.rows, 1);
  assert.equal(shadowFinished, false);
  assert.equal(officialCard.cardId, 'wgl-same');
  assert.equal(officialCard.source, 'v2-app');
  assert.equal(officialCard.passcode, 'league-secret');
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(shadowFinished, true);
  assert.equal(shadowCard.cardId, officialCard.cardId);
  assert.equal(shadowCard.source, 'v2-app');
  assert.equal(shadowCard.passcode, 'league-secret');
});

test('a shadow failure or timeout queues the card and the official success still returns', async () => {
  installStorage();
  const failed = await postShadowCard(card, {
    url: SHADOW_SCRIPT_URL,
    post: async () => {
      const err = new Error('down');
      err.rejected = true;
      throw err;
    }
  });
  assert.equal(failed.queued, true);
  assert.equal(readShadowQueue()[0].cardId, 'wgl-same');
  assert.equal(readShadowQueue()[0].source, 'v2-app');
  assert.equal(readShadowQueue()[0].passcode, 'league-secret');

  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    assert.equal(url, SHADOW_SCRIPT_URL);
    init.signal.addEventListener('abort', () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    });
  });
  const timed = await postShadowCard({ ...card, cardId: 'wgl-slow' }, { timeoutMs: 30 });
  assert.equal(timed.queued, true);
  assert.deepEqual(readShadowQueue().map(item => item.cardId).sort(), ['wgl-same', 'wgl-slow']);

  const left = await retryShadowQueue({
    url: SHADOW_SCRIPT_URL,
    post: async payload => {
      if (payload.cardId === 'wgl-slow') throw new Error('still down');
      return { ok: true };
    }
  });
  assert.deepEqual(left.map(item => item.cardId), ['wgl-slow']);
});

test('an official rejection is the player-facing error', async () => {
  installStorage();
  await assert.rejects(
    () => submitScorecard(card, {
      officialPost: async () => {
        const err = new Error('The league server rejected this card');
        err.rejected = true;
        err.body = { ok: false, error: 'Sheet is busy' };
        throw err;
      },
      shadowPost: async () => ({ ok: true })
    }),
    err => err.rejected === true && err.body.error === 'Sheet is busy'
  );
});

test('the official post keeps one card id when the shadow url is unset', async () => {
  const payload = tagCard(card, 'v2-app');
  assert.equal(payload.cardId, card.cardId);
  assert.equal(payload.source, 'v2-app');
  globalThis.fetch = async () => ({ ok: true, text: async () => '{"ok":true,"rows":1,"dupes":0}' });
  const body = await postScript(payload, { url: 'https://example.invalid/official', timeoutMs: 1000 });
  assert.equal(body.rows, 1);
});
