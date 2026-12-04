import assert from 'node:assert/strict';
import test from 'node:test';
import { leagueDataChanged, shouldRefreshLeague } from '../js/api.js';
import { setAsOf } from '../js/format.js';
import { homeLead } from '../js/home.js';
import {
  adoptStoredSession,
  normalizeFavs,
  normalizeHistory,
  roundFromSession,
  sessionFromLegacy
} from '../js/state.js';

const league = {
  settings: { teeTime: '4:30 PM' },
  calendar: [
    { week: 1, date: '2026-05-04' },
    { week: 2, date: '2026-05-11' }
  ]
};

test('league night says cards are due at 8:45', () => {
  setAsOf('2026-05-04');
  const lead = homeLead(league, { 1: { players: [{ name: 'Wes Barton' }] } });
  assert.match(lead.title, /tonight/);
  assert.equal(lead.sub, 'Cards due by 8:45 PM');
  setAsOf('');
});

test('Tuesday through Saturday says results are in', () => {
  setAsOf('2026-05-05');
  const lead = homeLead(league, { 1: { players: [{ name: 'Wes Barton' }] } });
  assert.equal(lead.title, 'Results in');
  assert.equal(lead.sub, 'Scores have been posted');
  assert.equal(lead.eyebrow, 'Week 1');
  setAsOf('2026-05-09');
  assert.equal(homeLead(league, {}).title, 'Results in');
  setAsOf('');
});

test('Sunday still counts down to the next league night', () => {
  setAsOf('2026-05-10');
  const lead = homeLead(league, { 1: { players: [] } });
  assert.equal(lead.title, 'Tomorrow');
  assert.match(lead.sub, /Next league night/);
  setAsOf('');
});

test('foreground refresh waits a minute and skips an unchanged file', () => {
  const now = 1_000_000;
  assert.equal(shouldRefreshLeague(0, now, false), true);
  assert.equal(shouldRefreshLeague(now - 1000, now, false), false);
  assert.equal(shouldRefreshLeague(now - 1000, now, true), true);
  assert.equal(shouldRefreshLeague(now - 60000, now, false), true);
  assert.equal(leagueDataChanged({ lastUpdated: 'a' }, { lastUpdated: 'a' }), false);
  assert.equal(leagueDataChanged({ lastUpdated: 'a' }, { lastUpdated: 'b' }), true);
  assert.equal(leagueDataChanged({}, { lastUpdated: 'b' }), true);
});

test('a legacy in-progress card is adopted only when v2 has none', () => {
  const legacy = {
    side: 'back',
    hole: 3,
    cardType: 'league_night',
    players: [{ name: 'Wes Barton', team: 7, hcp: 12, purpose: 'league_night' }],
    scores: { 'Wes Barton': [5, 4, 4, null, null, null, null, null, null] }
  };
  const fresh = adoptStoredSession(null, legacy);
  assert.equal(fresh.migrated, true);
  assert.equal(fresh.session.started, true);
  assert.equal(fresh.session.players[0].name, 'Wes Barton');
  assert.equal(fresh.session.scores['Wes Barton'][3], null);
  const kept = adoptStoredSession({ players: [{ name: 'Ed Bargerstock' }], scores: {} }, legacy);
  assert.equal(kept.migrated, false);
  assert.equal(kept.session.players[0].name, 'Ed Bargerstock');
  assert.equal(sessionFromLegacy({ players: [] }), null);
});

test('saved groups and recent rounds come across from the original app', () => {
  const favs = normalizeFavs([
    { name: 'Mon Group', side: 'back', players: [{ name: 'Wes Barton', team: 7, hcp: 12 }, { name: 'Ed Bargerstock', team: 7, hcp: 4 }] },
    { name: 'Skip', side: 'front', players: [] }
  ]);
  assert.deepEqual(favs, [{
    name: 'Mon Group',
    side: 'back',
    players: ['Wes Barton', 'Ed Bargerstock']
  }]);
  const history = normalizeHistory([
    { date: 'Mon, May 4', players: ['Wes Barton', 'Ed Bargerstock'], side: 'back', summary: 'Wes net 23' },
    { date: 'old', players: ['A'] },
    { date: 'older', players: ['B'] },
    { date: 'dropped', players: ['C'] }
  ]);
  assert.equal(history.length, 3);
  assert.equal(history[0].summary, 'Wes net 23');
  assert.equal(history[2].players[0], 'B');
});

test('a recent-round summary does not treat a blank hole as zero', () => {
  const round = roundFromSession({
    side: 'back',
    players: [
      { name: 'Wes Barton', hcp: 12 },
      { name: 'Pat Late', hcp: 10 }
    ],
    scores: {
      'Wes Barton': [5, 4, null],
      'Pat Late': [null, null, null]
    }
  }, 'Mon, May 4');
  assert.equal(round.summary, 'Wes net -3');
  assert.deepEqual(round.players, ['Wes Barton', 'Pat Late']);
  assert.equal(roundFromSession({ players: [] }, 'Mon'), null);
});
