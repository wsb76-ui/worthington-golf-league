import { esc } from './format.js';
import { commit, state } from './state.js';
import { postScript } from './api.js';

const PLAYER_KEY = 'wgl2_player';
const PHONE_KEY = 'wgl2_phones';
const DEVICE_KEY = 'wgl2_device';
const LEGACY_PASS_KEY = 'wgl2_league_passcode';

const LOCAL_FAIL_LIMIT = 5;
const LOCAL_LOCK_MS = 60000;

let note = '';
let justWelcomed = false;
let afterWelcome = null;

export function onWelcomeDone(fn) {
  afterWelcome = fn;
}
let localFails = 0;
let localLockUntil = 0;

function storeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function storeSet(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private mode */ }
}

function writeIdentity(name) {
  try {
    if (name) localStorage.setItem('wgl_identity', name);
    else localStorage.removeItem('wgl_identity');
  } catch { /* private mode */ }
  state.identity = name || '';
}

export function normalizeCode(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : digits;
}

export function deviceId() {
  let id = storeGet(DEVICE_KEY);
  if (!id) {
    id = (globalThis.crypto && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
    storeSet(DEVICE_KEY, id);
  }
  return id;
}

export function readPlayer() {
  try {
    const parsed = JSON.parse(storeGet(PLAYER_KEY) || 'null');
    if (!parsed || !parsed.name || !parsed.code) return null;
    return { name: String(parsed.name), team: parsed.team == null ? '' : parsed.team, code: String(parsed.code) };
  } catch {
    return null;
  }
}

export function readPlayerCode() {
  const player = readPlayer();
  return player ? player.code : '';
}

export function readPhones() {
  if (storeGet(PHONE_KEY) == null) return null;
  try {
    const parsed = JSON.parse(storeGet(PHONE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function hasPhoneBook() {
  return readPhones() != null;
}

export function phoneFor(name) {
  const book = readPhones();
  if (!book || !name) return '';
  return String(book[name] || '').trim();
}

function cleanPhones(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, phone] of Object.entries(raw)) {
    const value = String(phone ?? '').trim();
    if (name && value) out[name] = value;
  }
  return out;
}

function friendly(message) {
  const err = new Error(message);
  err.friendly = true;
  return err;
}

export function signOut() {
  storeSet(PLAYER_KEY, null);
  storeSet(PHONE_KEY, null);
  storeSet(LEGACY_PASS_KEY, null);
  justWelcomed = false;
  localFails = 0;
  localLockUntil = 0;
  note = '';
  writeIdentity('');
}

// post is injectable so a test can answer without the network.
// A rejected code and a lockout use the same sentence, so a guess does not
// learn whether that code exists.
export async function loginWithCode(raw, post) {
  const code = normalizeCode(raw);
  if (code.length !== 4) throw friendly('Enter the last 4 digits of your phone number.');
  if (Date.now() < localLockUntil) throw friendly('That code didn\'t match.');
  const send = post || postScript;
  let body;
  try {
    body = await send({ type: 'login', code, deviceId: deviceId() });
  } catch (err) {
    if (err && err.rejected) {
      localFails += 1;
      if (localFails >= LOCAL_FAIL_LIMIT) localLockUntil = Date.now() + LOCAL_LOCK_MS;
      throw friendly('That code didn\'t match.');
    }
    throw friendly('Could not reach the league server. Try again when you have a signal.');
  }
  const name = body && String(body.player || '').trim();
  if (!name) throw friendly('That code didn\'t match.');
  localFails = 0;
  localLockUntil = 0;
  storeSet(PLAYER_KEY, JSON.stringify({ name, team: body.team == null ? '' : body.team, code }));
  storeSet(PHONE_KEY, JSON.stringify(cleanPhones(body.phones)));
  storeSet(LEGACY_PASS_KEY, null);
  justWelcomed = true;
  note = '';
  writeIdentity(name);
  return readPlayer();
}

export function withPlayerCode(payload) {
  const player = readPlayer();
  if (!player) return { ...(payload || {}) };
  return { ...(payload || {}), playerCode: player.code, submitter: player.name };
}

export function playerPanelHtml({ id = 'player-code' } = {}) {
  const player = readPlayer();
  if (player && justWelcomed) {
    return `<div class="serif t-head">Welcome, ${esc(player.name)}</div>
      <p class="t-small mt8">This phone will use your name for stats and send your code with scorecards you submit. The whole group still goes on the card.</p>
      <button class="btn forest mt16" type="button" data-player-continue>Continue</button>
      <button class="text-btn mt8" type="button" data-player-signout>Not you?</button>`;
  }
  if (player) {
    return `<div class="serif t-head">Welcome, ${esc(player.name)}</div>
      <p class="t-small mt8">Signed in on this phone${player.team === '' || player.team == null ? '' : '. Team ' + esc(player.team)}</p>
      <button class="btn ghost mt16" type="button" data-player-signout>Not you?</button>`;
  }
  const message = note;
  return `<div class="serif t-head">Welcome to WGL</div>
    <p class="t-small mt8">Enter the last 4 digits of your phone number. That signs you in. It stays on this phone.</p>
    <form class="passcode-form mt12" data-player-form>
      <label class="t-small" for="${esc(id)}">Last 4 digits</label>
      <input id="${esc(id)}" class="search mt8" name="code" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="Last 4 digits">
      <button class="btn forest mt8" type="submit">Sign in</button>
      ${message ? `<p class="t-small mt8" data-player-note>${esc(message)}</p>` : '<p class="t-small mt8" data-player-note hidden></p>'}
    </form>
    <button class="text-btn mt8" type="button" data-player-later>Not now</button>`;
}

export function phoneGateHtml() {
  if (readPlayer()) return '';
  return `<div class="card pad mt16">
    <p class="t-small">Enter the last 4 digits of your phone number to see phone numbers.</p>
    ${playerPanelHtml({ id: 'player-code-roster' }).replace('<div class="serif t-head">Welcome to WGL</div>', '').replace('<button class="text-btn mt8" type="button" data-player-later>Not now</button>', '')}
  </div>`;
}

export function bindPlayerCode(root) {
  if (!root) return;
  root.querySelectorAll('[data-player-form]').forEach(form => {
    if (form.dataset.boundPlayer) return;
    form.dataset.boundPlayer = '1';
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const input = form.querySelector('input[name=code]');
      const line = form.querySelector('[data-player-note]');
      if (line) {
        line.hidden = false;
        line.textContent = 'Checking…';
      }
      try {
        await loginWithCode(input && input.value);
        commit({ sheet: 'welcome' });
      } catch (err) {
        note = (err && err.message) || 'That code didn\'t match.';
        commit();
      }
    });
  });
  root.querySelectorAll('[data-player-signout]').forEach(btn => {
    if (btn.dataset.boundPlayer) return;
    btn.dataset.boundPlayer = '1';
    btn.addEventListener('click', () => {
      signOut();
      commit({ sheet: 'welcome' });
    });
  });
  root.querySelectorAll('[data-player-continue]').forEach(btn => {
    if (btn.dataset.boundPlayer) return;
    btn.dataset.boundPlayer = '1';
      btn.addEventListener('click', () => {
      justWelcomed = false;
      if (afterWelcome) afterWelcome();
      else commit({ sheet: null });
    });
  });
  root.querySelectorAll('[data-player-later]').forEach(btn => {
    if (btn.dataset.boundPlayer) return;
    btn.dataset.boundPlayer = '1';
    btn.addEventListener('click', () => commit({ sheet: null }));
  });
}
