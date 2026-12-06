import { esc } from './format.js';
import { commit } from './state.js';
import { postScript } from './api.js';

const PASS_KEY = 'wgl2_league_passcode';
const PHONE_KEY = 'wgl2_phones';

let passcodeMessage = '';

function storeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function storeSet(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private mode */ }
}

export function readPasscode() {
  return storeGet(PASS_KEY) || '';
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

export function clearLeaguePasscode() {
  storeSet(PASS_KEY, null);
  storeSet(PHONE_KEY, null);
  passcodeMessage = 'Passcode cleared on this phone.';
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

function writeBook(code, phones) {
  storeSet(PASS_KEY, code);
  storeSet(PHONE_KEY, JSON.stringify(phones));
}

// post is injectable so a test can answer without the network.
export async function unlockPhones(passcode, post) {
  const code = String(passcode || '').trim();
  if (!code) {
    const err = new Error('Enter the league passcode.');
    err.friendly = true;
    throw err;
  }
  const send = post || postScript;
  let body;
  try {
    body = await send({ type: 'getPhones', passcode: code });
  } catch (err) {
    const missed = err && err.rejected;
    const friendly = new Error(missed
      ? 'That passcode didn\'t match. Try again.'
      : 'Could not reach the league server. Try again when you have a signal.');
    friendly.friendly = true;
    throw friendly;
  }
  const phones = cleanPhones(body && body.phones);
  writeBook(code, phones);
  passcodeMessage = 'Passcode saved on this phone.';
  return phones;
}

export function withPasscode(payload) {
  const code = readPasscode();
  if (!code) return { ...(payload || {}) };
  return { ...(payload || {}), passcode: code };
}

export function passcodeNote() {
  return passcodeMessage;
}

export function passcodeFormHtml({ id = 'league-pass', submitLabel = 'Save passcode', allowClear = false } = {}) {
  const saved = !!readPasscode();
  const note = passcodeMessage;
  return `<form class="passcode-form mt12" data-passcode-form>
    <label class="t-small" for="${esc(id)}">League passcode</label>
    <input id="${esc(id)}" class="search mt8" type="password" name="passcode" autocomplete="off" placeholder="League passcode">
    <button class="btn forest mt8" type="submit">${esc(submitLabel)}</button>
    ${allowClear && saved ? '<button class="btn ghost mt8" type="button" data-passcode-clear>Clear passcode</button>' : ''}
    ${note ? `<p class="t-small mt8" data-passcode-note>${esc(note)}</p>` : '<p class="t-small mt8" data-passcode-note hidden></p>'}
  </form>`;
}

export function phoneGateHtml() {
  if (hasPhoneBook()) return '';
  return `<div class="card pad mt16">
    <p class="t-small">Enter the league passcode to see phone numbers. It stays on this phone.</p>
    ${passcodeFormHtml({ id: 'league-pass-roster', submitLabel: 'Unlock phones' })}
  </div>`;
}

export function bindPasscode(root) {
  if (!root) return;
  root.querySelectorAll('[data-passcode-form]').forEach(form => {
    if (form.dataset.boundPass) return;
    form.dataset.boundPass = '1';
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const input = form.querySelector('input[name=passcode]');
      const note = form.querySelector('[data-passcode-note]');
      if (note) {
        note.hidden = false;
        note.textContent = 'Checking…';
      }
      try {
        await unlockPhones(input && input.value);
        commit();
      } catch (err) {
        passcodeMessage = (err && err.message) || 'That passcode didn\'t match. Try again.';
        commit();
      }
    });
  });
  root.querySelectorAll('[data-passcode-clear]').forEach(btn => {
    if (btn.dataset.boundPass) return;
    btn.dataset.boundPass = '1';
    btn.addEventListener('click', () => {
      clearLeaguePasscode();
      commit();
    });
  });
}
