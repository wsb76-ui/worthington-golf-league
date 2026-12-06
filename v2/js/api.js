import { DATA_URL, FALLBACK_DATA_URL, SCRIPT_URL, SHADOW_SCRIPT_URL, SHADOW_TIMEOUT_MS, VERIFIED_WEEKS_URL } from './config.js';
import { cacheLeague, readLeagueCache } from './state.js';

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

export async function loadVerifiedWeeks() {
  try {
    return await fetchJson(VERIFIED_WEEKS_URL);
  } catch {
    return {};
  }
}

// Phone numbers are not part of the public league file. Drop them on the way
// in, including an offline cache that was saved before this rule.
export function stripPublicPhones(league) {
  if (!league || typeof league !== 'object' || !league.players || typeof league.players !== 'object') return league;
  const players = {};
  for (const [name, info] of Object.entries(league.players)) {
    if (!info || typeof info !== 'object') {
      players[name] = info;
      continue;
    }
    const next = { ...info };
    delete next.phone;
    players[name] = next;
  }
  return { ...league, players };
}

export async function loadLeagueJson() {
  const stamp = Date.now();
  try {
    const json = stripPublicPhones(await fetchJson(DATA_URL + '?t=' + stamp));
    cacheLeague(json);
    return { json, source: 'live' };
  } catch { /* raw github blocked or offline */ }
  try {
    const json = stripPublicPhones(await fetchJson(FALLBACK_DATA_URL + '?t=' + stamp));
    cacheLeague(json);
    return { json, source: 'repo' };
  } catch { /* local file missing */ }
  const cached = stripPublicPhones(readLeagueCache());
  if (cached) return { json: cached, source: 'cache' };
  throw new Error('League data is unavailable offline.');
}

// verified-weeks.json is the 2026 paper card file. The 2026 engine export
// disagrees with those cards, so for a 2026 calendar the paper file fills a
// week unless that published week is marked "authoritative": true (a
// commissioner correction). Any other season ignores the file and uses
// whatever wgl-data.json publishes, including a week the engine adds later.
export function mergeWeeks(verified, published) {
  const weeks = {};
  const pub = (published && published.weeks) || {};
  for (const [k, v] of Object.entries(pub)) weeks[+k] = v;
  const year = seasonYear(published);
  if (year !== 2026) return weeks;
  for (const [k, v] of Object.entries(verified || {})) {
    const publishedWeek = pub[k] || pub[String(+k)];
    if (publishedWeek && publishedWeek.authoritative === true) continue;
    weeks[+k] = v;
  }
  return weeks;
}

function seasonYear(published) {
  const explicit = published && published.settings && published.settings.season;
  if (explicit) return +explicit;
  const dates = ((published && published.calendar) || []).map(c => c && c.date).filter(Boolean).sort();
  return dates.length ? +dates[0].slice(0, 4) : null;
}

// The scoring engine answers a saved card with JSON {ok:true, ...}
// and a rejected one with {ok:false, error}. An HTML error page, a
// redirect body, or JSON that never says ok:true is not a save.
export function parseScriptReply(httpOk, text) {
  let body = null;
  if (typeof text === 'string' && text.trim()) {
    try { body = JSON.parse(text); } catch { body = null; }
  }
  return { confirmed: !!(httpOk && body && body.ok === true), body };
}

export async function postScript(payload, { timeoutMs = 30000, url = SCRIPT_URL } = {}) {
  if (!url) {
    const err = new Error('No league server is configured.');
    err.confirmed = false;
    throw err;
  }
  const form = new URLSearchParams();
  form.append('data', JSON.stringify(payload));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { method: 'POST', body: form, signal: ctrl.signal });
    const parsed = parseScriptReply(resp.ok, await resp.text());
    if (!parsed.confirmed) {
      const err = new Error((parsed.body && parsed.body.error) || 'The league server did not confirm this was saved.');
      err.confirmed = false;
      err.rejected = !!(parsed.body && parsed.body.ok === false);
      err.body = parsed.body;
      throw err;
    }
    return parsed.body;
  } finally {
    clearTimeout(timer);
  }
}

const SHADOW_QUEUE_KEY = 'wgl2_shadow_queue';

function queueStore() {
  try { return localStorage; } catch { return null; }
}

export function readShadowQueue() {
  const store = queueStore();
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(SHADOW_QUEUE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeShadowQueue(items) {
  const store = queueStore();
  if (!store) return;
  try { store.setItem(SHADOW_QUEUE_KEY, JSON.stringify(items.slice(-30))); } catch { /* private mode */ }
}

export function enqueueShadow(payload) {
  if (!payload || !payload.cardId) return;
  const rest = readShadowQueue().filter(item => item.cardId !== payload.cardId);
  rest.push(payload);
  writeShadowQueue(rest);
  scheduleShadowRetry();
}

function dropShadow(cardId) {
  if (!cardId) return;
  writeShadowQueue(readShadowQueue().filter(item => item.cardId !== cardId));
}

let shadowRetryTimer = 0;

function scheduleShadowRetry() {
  if (shadowRetryTimer) return;
  shadowRetryTimer = setTimeout(() => {
    shadowRetryTimer = 0;
    retryShadowQueue();
  }, 30000);
  if (shadowRetryTimer.unref) shadowRetryTimer.unref();
}

// The original engine ignores fields it does not read, so the passcode and
// source travel with the official post and do not change how it scores.
export function tagCard(payload, source) {
  return { ...(payload || {}), source };
}

export async function postShadowCard(payload, options = {}) {
  const url = options.url !== undefined ? options.url : SHADOW_SCRIPT_URL;
  if (!url) return { skipped: true };
  const post = options.post || postScript;
  const timeoutMs = options.timeoutMs || SHADOW_TIMEOUT_MS;
  const card = tagCard(payload, 'v2-app');
  try {
    const body = await post(card, { timeoutMs, url });
    dropShadow(card.cardId);
    return body;
  } catch {
    enqueueShadow(card);
    return { queued: true };
  }
}

// Official reply decides success. The shadow post runs beside it and cannot
// reject, delay, or throw into the player's submit.
export function submitScorecard(payload, options = {}) {
  const card = tagCard(payload, 'v2-app');
  const officialPost = options.officialPost || (body => postScript(body, { timeoutMs: 30000, url: SCRIPT_URL }));
  const shadowPost = options.shadowPost || (body => postShadowCard(body));
  Promise.resolve()
    .then(() => shadowPost(card))
    .catch(() => {});
  return Promise.resolve().then(() => officialPost(card));
}

export async function retryShadowQueue(options = {}) {
  const url = options.url !== undefined ? options.url : SHADOW_SCRIPT_URL;
  if (!url) return readShadowQueue();
  const post = options.post || postScript;
  const timeoutMs = options.timeoutMs || SHADOW_TIMEOUT_MS;
  const keep = [];
  for (const item of readShadowQueue()) {
    try {
      await post(item, { timeoutMs, url });
    } catch {
      keep.push(item);
    }
  }
  writeShadowQueue(keep);
  return keep;
}

// Foreground refresh of league JSON. A forced load (first open, pull to
// refresh) always runs. Otherwise the phone waits a minute, and a file
// whose lastUpdated stamp did not change is left on screen.
export const LEAGUE_REFRESH_MS = 60000;

export function shouldRefreshLeague(lastAt, now, force) {
  if (force) return true;
  if (!lastAt) return true;
  return now - lastAt >= LEAGUE_REFRESH_MS;
}

export function leagueDataChanged(previous, incoming) {
  const prev = previous && previous.lastUpdated;
  const next = incoming && incoming.lastUpdated;
  if (!prev || !next) return true;
  return prev !== next;
}

export async function fetchLive() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(SCRIPT_URL + '?action=live', { cache: 'no-store', signal: ctrl.signal });
    const text = await res.text();
    const data = JSON.parse(text);
    if (!data || data.ok === false || data.live !== true) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
