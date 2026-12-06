import { postScript } from './api.js';

// The admin PIN never comes to the phone. verifyAdmin trades a PIN for a
// short-lived token the future v2 admin screen will send back. The PIN is
// not stored. The token lives for this tab only.
const TOKEN_KEY = 'wgl2_admin_token';
const memory = new Map();

function sessionGet(key) {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage.getItem(key);
  } catch { /* private mode */ }
  return memory.has(key) ? memory.get(key) : null;
}

function sessionSet(key, value) {
  if (value == null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (value == null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* private mode */ }
}

export function adminToken() {
  const raw = sessionGet(TOKEN_KEY);
  if (!raw) return '';
  try {
    const record = JSON.parse(raw);
    if (!record || !record.token) return '';
    if (record.expiresAt && Date.now() > +record.expiresAt) {
      clearAdminToken();
      return '';
    }
    return String(record.token);
  } catch {
    return '';
  }
}

export function adminName() {
  const raw = sessionGet(TOKEN_KEY);
  if (!raw || !adminToken()) return '';
  try { return String(JSON.parse(raw).admin || ''); } catch { return ''; }
}

export function clearAdminToken() {
  sessionSet(TOKEN_KEY, null);
}

export function withAdminToken(payload) {
  const token = adminToken();
  if (!token) return { ...(payload || {}) };
  return { ...(payload || {}), adminToken: token };
}

// post is injectable so a test can answer without the network.
export async function verifyAdmin(pin, post) {
  const send = post || postScript;
  const body = await send({ type: 'verifyAdmin', pin: String(pin || '') });
  const token = body && body.token;
  if (!token) {
    const err = new Error('The league server did not confirm this PIN.');
    err.friendly = true;
    throw err;
  }
  const record = {
    token: String(token),
    admin: body.admin ? String(body.admin) : '',
    expiresAt: body.expiresAt ? +body.expiresAt : Date.now() + 12 * 60 * 60 * 1000
  };
  sessionSet(TOKEN_KEY, JSON.stringify(record));
  return record;
}
