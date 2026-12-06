const listeners = new Set();

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private mode */ }
}

function readIdentity() {
  return storageGet('wgl_identity') || '';
}

function blankSession() {
  return {
    players: [],
    scores: {},
    hole: 0,
    side: 'back',
    eighteen: false,
    sideChosen: false,
    cardType: 'league_night',
    targetDate: null,
    started: false,
    completedSegments: [],
    cardId: '',
    cardFp: ''
  };
}

function parseJson(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function sessionFromStored(raw) {
  if (!raw || typeof raw !== 'object') return blankSession();
  return {
    ...blankSession(),
    ...raw,
    players: Array.isArray(raw.players) ? raw.players : [],
    scores: raw.scores && typeof raw.scores === 'object' ? raw.scores : {},
    completedSegments: Array.isArray(raw.completedSegments) ? raw.completedSegments : []
  };
}

// The original app stores the in-progress card under wgl_sc_active.
// Bring it over once, when this phone has no v2 session yet.
export function sessionFromLegacy(raw) {
  if (!raw || !Array.isArray(raw.players) || !raw.players.length) return null;
  const players = [];
  const scores = {};
  for (const player of raw.players) {
    const name = player && (typeof player === 'string' ? player : player.name);
    if (!name) continue;
    players.push({
      name,
      team: player.team || '',
      hcp: +player.hcp || 0,
      purpose: player.purpose || raw.cardType || 'league_night',
      targetDate: player.targetDate || raw.targetDate || null,
      targetWeek: player.targetWeek || raw.targetWeek || null
    });
    const row = raw.scores && raw.scores[name];
    scores[name] = Array.isArray(row) ? row.map(v => (v == null || v === '' ? null : v)) : [];
  }
  if (!players.length) return null;
  const started = players.some(p => scores[p.name].some(v => v != null)) || +raw.hole > 0;
  return {
    ...blankSession(),
    players,
    scores,
    hole: +raw.hole || 0,
    side: raw.side || 'back',
    cardType: raw.cardType || 'league_night',
    targetDate: raw.targetDate || null,
    started,
    completedSegments: Array.isArray(raw.completedSegments) ? raw.completedSegments : []
  };
}

export function adoptStoredSession(own, legacy) {
  if (own) return { session: sessionFromStored(own), migrated: false };
  const session = sessionFromLegacy(legacy);
  if (session) return { session, migrated: true };
  return { session: blankSession(), migrated: false };
}

function readSession() {
  const ownRaw = storageGet('wgl2_session');
  const adopted = adoptStoredSession(
    ownRaw ? parseJson(ownRaw) : null,
    parseJson(storageGet('wgl_sc_active'))
  );
  if (adopted.migrated) storageSet('wgl2_session', JSON.stringify(adopted.session));
  return adopted.session;
}

export const state = {
  league: null,
  weeks: {},
  verified: {},
  status: 'loading',
  screen: 'home',
  standingsView: 'teams',
  resultsOpen: false,
  identity: readIdentity(),
  session: readSession(),
  scoreMode: 'setup',
  live: null,
  liveStatus: 'idle',
  previewLive: false,
  sheet: null,
  cardTypeStep: 1,
  weather: null,
  syncLabel: '',
  resultsWeek: null,
  cardFocus: null
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let scheduled = false;
export function commit(patch) {
  if (patch) Object.assign(state, patch);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    for (const fn of listeners) fn(state);
  });
}

export function saveSession() {
  storageSet('wgl2_session', JSON.stringify(state.session));
}

export function setIdentity(name) {
  const value = name || '';
  storageSet('wgl_identity', value || null);
  commit({ identity: value, sheet: null });
}

export function resetSession() {
  state.session = blankSession();
  saveSession();
  commit({ scoreMode: 'setup' });
}

export function normalizeFavs(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const fav of list) {
    if (!fav || !fav.name) continue;
    const players = [];
    for (const player of fav.players || []) {
      const name = typeof player === 'string' ? player : player && player.name;
      if (name) players.push(name);
    }
    if (!players.length) continue;
    out.push({ name: String(fav.name), side: fav.side || 'back', players });
    if (out.length === 5) break;
  }
  return out;
}

export function normalizeHistory(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const row of list) {
    if (!row) continue;
    const players = (row.players || [])
      .map(player => (typeof player === 'string' ? player : player && player.name))
      .filter(Boolean);
    if (!players.length) continue;
    out.push({
      date: row.date || '',
      players,
      side: row.side || 'back',
      summary: row.summary || ''
    });
    if (out.length === 3) break;
  }
  return out;
}

function adoptList(own, legacy, normalize) {
  if (Array.isArray(own)) return { items: normalize(own), migrated: false };
  const items = normalize(legacy);
  return { items, migrated: items.length > 0 };
}

export function readFavs() {
  const raw = storageGet('wgl2_favs');
  const adopted = adoptList(
    raw ? parseJson(raw) : null,
    parseJson(storageGet('wgl_sc_favs')),
    normalizeFavs
  );
  if (adopted.migrated) storageSet('wgl2_favs', JSON.stringify(adopted.items));
  return adopted.items;
}

export function readHistory() {
  const raw = storageGet('wgl2_history');
  const adopted = adoptList(
    raw ? parseJson(raw) : null,
    parseJson(storageGet('wgl_sc_history')),
    normalizeHistory
  );
  if (adopted.migrated) storageSet('wgl2_history', JSON.stringify(adopted.items));
  return adopted.items;
}

export function rememberRound(round) {
  const saved = normalizeHistory(round ? [round] : []);
  if (!saved.length) return;
  const next = [saved[0], ...readHistory()].slice(0, 3);
  storageSet('wgl2_history', JSON.stringify(next));
}

export function roundFromSession(session, dateLabel) {
  const players = ((session && session.players) || []).map(p => p && p.name).filter(Boolean);
  if (!players.length) return null;
  const summary = (session.players || []).map(p => {
    const scores = (session.scores && session.scores[p.name]) || [];
    const played = scores.filter(v => v != null && v !== '');
    if (!played.length) return '';
    const gross = played.reduce((sum, v) => sum + Number(v), 0);
    const first = String(p.name).trim().split(/\s+/)[0];
    return first + ' net ' + (gross - (+p.hcp || 0));
  }).filter(Boolean).join(' · ');
  return {
    date: dateLabel || '',
    players,
    side: session.eighteen ? '18' : (session.side || 'back'),
    summary
  };
}

export function saveFav(name) {
  const favs = readFavs().filter(f => f.name !== name);
  favs.unshift({
    name,
    side: state.session.side,
    players: state.session.players.map(p => p.name)
  });
  storageSet('wgl2_favs', JSON.stringify(favs.slice(0, 5)));
}

export function cacheLeague(json) {
  storageSet('wgl2_league_cache', JSON.stringify(json));
}

export function readLeagueCache() {
  try { return JSON.parse(storageGet('wgl2_league_cache') || 'null'); } catch { return null; }
}

export function initialScreen() {
  const hash = location.hash || '';
  const deep = hash.match(/^#\/results\/(\d+)$/);
  if (deep) {
    state.resultsWeek = +deep[1];
    return 'results';
  }
  const m = hash.match(/^#\/(home|score|gps|standings|results|schedule|news|roster|my|settings)$/);
  return m ? m[1] : 'home';
}

export function go(screen) {
  let next = '#/' + screen;
  if (screen === 'results' && state.resultsWeek) next = '#/results/' + state.resultsWeek;
  if (location.hash !== next) location.hash = next;
  commit({ screen });
}
