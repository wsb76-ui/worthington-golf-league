import assert from 'node:assert/strict';
import test from 'node:test';
import { parseScriptReply } from '../js/api.js';
import {
  assembleSubmission,
  buildSegmentEntries,
  makeCardId,
  summarizeScores
} from '../js/card-payload.js';

const HOLES = [10, 11, 12, 13, 14, 15, 16, 17, 18];
const FULL = [5, 4, 4, 4, 4, 3, 4, 3, 4];

function player(name, hcp, extra = {}) {
  return {
    name,
    team: 7,
    hcp,
    purpose: 'league_night',
    targetDate: '2026-05-04',
    ...extra
  };
}

function segment(players, scoreMap, extra = {}) {
  return buildSegmentEntries({
    side: 'back',
    holes: HOLES,
    players,
    scoreMap,
    purposes: null,
    fallbackTargetWeek: null,
    ...extra
  });
}

test('a finished nine sums the holes and subtracts the handicap', () => {
  const part = segment(
    [player('Wes Barton', 12)],
    { 'Wes Barton': FULL }
  );
  assert.equal(part.entries.length, 1);
  assert.equal(part.blocked.length, 0);
  assert.equal(part.skipped.length, 0);
  assert.equal(part.entries[0].gross, 35);
  assert.equal(part.entries[0].net, 23);
  assert.deepEqual(part.entries[0].scores, {
    10: 5, 11: 4, 12: 4, 13: 4, 14: 4, 15: 3, 16: 4, 17: 3, 18: 4
  });
});

test('a nine with no scores is left off the card', () => {
  const wes = player('Wes Barton', 12);
  const late = player('Pat Late', 10);
  const part = segment(
    [wes, late],
    { 'Wes Barton': FULL }
  );
  assert.deepEqual(part.entries.map(entry => entry.name), ['Wes Barton']);
  assert.deepEqual(part.skipped.map(row => row.name), ['Pat Late']);
  assert.equal(part.blocked.length, 0);
  assert.ok(part.entries.every(entry => entry.gross !== 0 && entry.net !== -10));

  const allBlank = segment([wes], { 'Wes Barton': Array(9).fill(null) });
  assert.equal(allBlank.entries.length, 0);
  assert.deepEqual(allBlank.skipped.map(row => row.name), ['Wes Barton']);
  const built = assembleSubmission([allBlank], { week: 1, date: 'May 4, 2026', cardType: 'league_night' }, null);
  assert.equal(built.ok, false);
  assert.equal(built.payload, null);
  assert.match(built.reason, /not a zero/);
});

test('a blank hole is not counted as zero and blocks the card', () => {
  const scores = FULL.slice();
  scores[2] = null;
  const part = segment([player('Wes Barton', 12)], { 'Wes Barton': scores });
  assert.equal(part.entries.length, 0);
  assert.equal(part.blocked[0].missing, 1);
  assert.equal(summarizeScores(scores, 12).gross, null);
  assert.equal(summarizeScores(scores, 12).net, null);

  const emptyString = FULL.slice();
  emptyString[0] = '';
  const blanks = segment([player('Wes Barton', 12)], { 'Wes Barton': emptyString });
  assert.equal(blanks.entries.length, 0);

  const built = assembleSubmission([part], { week: 1, date: 'May 4, 2026', cardType: 'league_night' }, null);
  assert.equal(built.ok, false);
  assert.match(built.reason, /Wes Barton has a blank hole/);
  assert.match(built.reason, /too low/);
});

test('one finished player and one blank hole blocks everyone', () => {
  const partial = FULL.slice();
  partial[8] = null;
  const part = segment(
    [player('Wes Barton', 12), player('Ed Bargerstock', 4)],
    { 'Wes Barton': FULL, 'Ed Bargerstock': partial }
  );
  const built = assembleSubmission([part], { week: 2, date: 'May 11, 2026', cardType: 'league_night' }, null);
  assert.equal(built.ok, false);
  assert.equal(built.payload, null);
  assert.match(built.reason, /Ed Bargerstock has a blank hole/);
});

test('a player added on the second nine does not get a phantom first nine', () => {
  const players = [player('Wes Barton', 12), player('Pat Late', 10)];
  const front = buildSegmentEntries({
    side: 'front',
    holes: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    players,
    scoreMap: { 'Wes Barton': [4, 4, 3, 4, 4, 4, 5, 4, 3] },
    purposes: {
      'Wes Barton': { purpose: 'league_night', targetDate: '2026-05-04' }
    },
    fallbackTargetWeek: null
  });
  const back = segment(players, {
    'Wes Barton': FULL,
    'Pat Late': [5, 4, 4, 4, 4, 3, 4, 3, 5]
  });
  const built = assembleSubmission(
    [front, back],
    { week: 1, date: 'May 4, 2026', cardType: 'league_night' },
    null,
    'fixed'
  );
  assert.equal(built.ok, true);
  assert.equal(built.payload.cardId, 'wgl-fixed');
  assert.equal(built.payload.segments.length, 2);
  assert.deepEqual(built.payload.segments[0].entries.map(entry => entry.name), ['Wes Barton']);
  assert.deepEqual(built.payload.segments[1].entries.map(entry => entry.name), ['Wes Barton', 'Pat Late']);
  assert.match(built.note, /Pat Late has no scores on the front nine/);
  const flat = built.payload.segments.flatMap(seg => seg.entries);
  assert.ok(flat.every(entry => entry.gross > 0));
  assert.equal(flat.find(entry => entry.name === 'Pat Late').net, 36 - 10);
});

test('play ahead keeps a target week and a league card does not', () => {
  const ahead = player('Wes Barton', 12, { purpose: 'play_ahead', targetWeek: 4, targetDate: '2026-05-25' });
  const part = segment([ahead], { 'Wes Barton': FULL });
  assert.equal(part.entries[0].purpose, 'play_ahead');
  assert.equal(part.entries[0].targetWeek, 4);
  const league = segment([player('Wes Barton', 12, { targetWeek: 4 })], { 'Wes Barton': FULL });
  assert.equal(league.entries[0].targetWeek, null);
  assert.equal(league.entries[0].targetDate, '2026-05-04');
});

test('a score of zero is a score, not a blank', () => {
  const scores = FULL.slice();
  scores[0] = 0;
  const summary = summarizeScores(scores, 12);
  assert.equal(summary.complete, true);
  assert.equal(summary.gross, 30);
  assert.equal(summary.net, 18);
});

test('the same card keeps one id and a changed score gets a new one', () => {
  const meta = { week: 1, date: 'May 4, 2026', cardType: 'league_night' };
  const firstParts = [segment([player('Wes Barton', 12)], { 'Wes Barton': FULL })];
  const first = assembleSubmission(firstParts, meta, { cardId: '', fp: '' }, 'one');
  const retry = assembleSubmission(firstParts, meta, { cardId: first.cardId, fp: first.fp }, 'two');
  assert.equal(retry.cardId, 'wgl-one');
  assert.equal(retry.payload.cardId, 'wgl-one');

  const changed = FULL.slice();
  changed[0] = 6;
  const next = assembleSubmission(
    [segment([player('Wes Barton', 12)], { 'Wes Barton': changed })],
    meta,
    { cardId: first.cardId, fp: first.fp },
    'three'
  );
  assert.equal(next.cardId, 'wgl-three');
  assert.equal(makeCardId('abc'), 'wgl-abc');
});

test('only an explicit ok from the scoring engine counts as saved', () => {
  const saved = parseScriptReply(true, JSON.stringify({ ok: true, rows: 2, dupes: 1 }));
  assert.equal(saved.confirmed, true);
  assert.equal(saved.body.rows, 2);
  assert.equal(saved.body.dupes, 1);

  assert.equal(parseScriptReply(true, JSON.stringify({ ok: true, already: true })).confirmed, true);
  assert.equal(parseScriptReply(true, JSON.stringify({ ok: false, error: 'nope' })).confirmed, false);
  assert.equal(parseScriptReply(true, JSON.stringify({ rows: 2 })).confirmed, false);
  assert.equal(parseScriptReply(true, '<!DOCTYPE html><html>Error</html>').confirmed, false);
  assert.equal(parseScriptReply(true, '').confirmed, false);
  assert.equal(parseScriptReply(false, JSON.stringify({ ok: true, rows: 1 })).confirmed, false);
  assert.equal(parseScriptReply(true, '{ok:true}').confirmed, false);
});
