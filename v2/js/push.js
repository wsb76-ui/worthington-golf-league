import { NOTIFY_SCOPE } from './config.js';

// Public OneSignal app id (the same one the live app already ships).
// This is not the REST API key.
export const ONESIGNAL_APP_ID = '2d45ee7e-57a8-450f-bbcd-42a872d6ac59';

const SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';

let sdk = null;
let initError = '';
let subscribed = false;
let starting = null;

export function isIosDevice(nav) {
  const n = nav || (typeof navigator === 'undefined' ? {} : navigator);
  const ua = n.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
}

export function isAndroidDevice(nav) {
  const n = nav || (typeof navigator === 'undefined' ? {} : navigator);
  return /Android/i.test(n.userAgent || '');
}

export function isStandaloneDisplay(win) {
  const w = win || (typeof window === 'undefined' ? null : window);
  if (!w) return false;
  const nav = w.navigator || {};
  if (nav.standalone === true) return true;
  if (typeof w.matchMedia !== 'function') return false;
  try {
    return w.matchMedia('(display-mode: standalone)').matches
      || w.matchMedia('(display-mode: fullscreen)').matches;
  } catch {
    return false;
  }
}

export function notificationPermission() {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default';
  } catch {
    return 'unsupported';
  }
}

// ask = the only state where a tap may call requestPermission.
export function decidePush({ permission, ios, standalone, subscribed: opted }) {
  if (ios && !standalone) return 'home-screen';
  if (permission === 'denied') return 'denied';
  if (permission === 'granted' || opted) return 'on';
  if (permission === 'unsupported') return 'unsupported';
  return 'ask';
}

export function shouldRequestPermission(action, userTapped) {
  return userTapped === true && action === 'ask';
}

// OneSignal resolves serviceWorkerPath against the origin, then joins `path`.
// Scope must be the directory of the worker and must not equal the app scope.
export function pushWorkerTarget(pageHref, scopeDir = NOTIFY_SCOPE) {
  const base = new URL('./', pageHref);
  const scopeUrl = new URL(scopeDir, base);
  let scope = scopeUrl.pathname;
  if (!scope.endsWith('/')) scope += '/';
  const appScope = base.pathname.endsWith('/') ? base.pathname : base.pathname + '/';
  return {
    appScope,
    path: scope.replace(/\/$/, ''),
    serviceWorkerPath: 'OneSignalSDKWorker.js',
    scope
  };
}

export function scopesCollide(appScope, pushScope) {
  const norm = p => (p.endsWith('/') ? p : p + '/');
  return norm(appScope) === norm(pushScope);
}

function noteFor(action, ios, android) {
  if (initError && action !== 'on' && action !== 'denied' && action !== 'home-screen') {
    return 'Notifications could not be reached just now. The rest of the app is fine. Try again when you have a signal.';
  }
  if (action === 'on') {
    return initError
      ? 'Notifications are allowed on this phone. Open the app once on a signal if a message does not arrive.'
      : 'Notifications are on for this phone. They still arrive if you do not open the app for months. Leave the home screen icon installed.';
  }
  if (action === 'home-screen') {
    return 'On iPhone, notifications only stick after you add WGL to the Home Screen and open it from that icon. A Safari tab asks again every time.';
  }
  if (action === 'denied') {
    if (ios) return 'Notifications are blocked. On your iPhone go to Settings, then Notifications, then WGL, and turn Allow on.';
    if (android) return 'Notifications are blocked. In Chrome tap the lock icon, then Permissions, then Notifications, and choose Allow.';
    return 'Notifications are blocked for this site. In the browser settings, set Notifications to Allow.';
  }
  if (action === 'unsupported') return 'This browser cannot show notifications.';
  return 'Tap the button when you want league messages. This phone will only ask once.';
}

export function pushView() {
  const ios = isIosDevice();
  const android = isAndroidDevice();
  const action = decidePush({
    permission: notificationPermission(),
    ios,
    standalone: isStandaloneDisplay(),
    subscribed
  });
  return { action, note: noteFor(action, ios, android), initError, subscribed };
}

function mark(state) {
  try { window.__wglPushReady = state; } catch { /* not a browser */ }
}

function paintOpenNotes() {
  const view = pushView();
  const hide = view.action === 'on' || view.action === 'denied' || view.action === 'unsupported';
  document.querySelectorAll('#push-note').forEach(note => { note.textContent = view.note; });
  document.querySelectorAll('[data-action=push]').forEach(btn => { btn.hidden = hide; });
}

export function paintPush() {
  try { paintOpenNotes(); } catch { /* page not ready */ }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('script'));
    document.head.appendChild(s);
  });
}

function withSdk(run) {
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async function (OneSignal) {
    try { await run(OneSignal); } catch (err) { initError = err && err.message ? err.message : 'init'; }
  });
}

async function doInit() {
  mark('starting');
  try {
    if (!window.OneSignal) await loadScript(SDK_URL);
    const target = pushWorkerTarget(window.location.href);
    if (scopesCollide(target.appScope, target.scope)) {
      throw new Error('push scope collides with the app');
    }
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err) => {
        if (settled) {
          if (!err) {
            initError = '';
            mark('ok');
            paintPush();
          }
          return;
        }
        settled = true;
        if (err) reject(err); else resolve();
      };
      withSdk(async (OneSignal) => {
        try {
          sdk = OneSignal;
          await OneSignal.init({
            appId: ONESIGNAL_APP_ID,
            // Dashboard is Typical Site, which ignores serviceWorkerPath
            // unless this override is set. Without it the SDK registers at
            // /worthington-golf-league/ and replaces the live app's worker.
            serviceWorkerOverrideForTypical: true,
            path: target.path,
            serviceWorkerPath: target.serviceWorkerPath,
            serviceWorkerParam: { scope: target.scope },
            autoResubscribe: true,
            autoRegister: false,
            notifyButton: { enable: false },
            promptOptions: {
              autoPrompt: false,
              native: { enabled: false, autoPrompt: false },
              slidedown: { prompts: [{ type: 'push', autoPrompt: false }] }
            }
          });
          const sub = OneSignal.User && OneSignal.User.PushSubscription;
          subscribed = !!(sub && sub.optedIn);
          // Permission already granted: repair the token. optIn does not
          // prompt when the browser permission is granted.
          if (notificationPermission() === 'granted' && sub && !sub.optedIn && !isHomeScreenBlock()) {
            await sub.optIn();
            subscribed = !!(sub.optedIn);
          }
          finish();
        } catch (err) {
          finish(err);
        }
      });
      setTimeout(() => finish(new Error('timeout')), 20000);
    });
    initError = '';
    mark('ok');
  } catch (err) {
    initError = err && err.message ? err.message : 'unavailable';
    mark('error');
  }
  paintPush();
}

function isHomeScreenBlock() {
  return decidePush({
    permission: notificationPermission(),
    ios: isIosDevice(),
    standalone: isStandaloneDisplay(),
    subscribed
  }) === 'home-screen';
}

export function initPush() {
  if (!starting) starting = doInit();
  return starting;
}

export async function enablePush() {
  const before = decidePush({
    permission: notificationPermission(),
    ios: isIosDevice(),
    standalone: isStandaloneDisplay(),
    subscribed
  });
  if (!shouldRequestPermission(before, true)) {
    paintPush();
    return before;
  }
  await initPush();
  const again = decidePush({
    permission: notificationPermission(),
    ios: isIosDevice(),
    standalone: isStandaloneDisplay(),
    subscribed
  });
  if (!shouldRequestPermission(again, true) || !sdk || !sdk.Notifications) {
    if (!sdk) initError = initError || 'unavailable';
    paintPush();
    return again;
  }
  try {
    const result = await sdk.Notifications.requestPermission();
    if (result === true || result === 'granted' || notificationPermission() === 'granted') {
      subscribed = true;
      const sub = sdk.User && sdk.User.PushSubscription;
      if (sub && !sub.optedIn && notificationPermission() === 'granted') {
        await sub.optIn();
        subscribed = !!sub.optedIn || subscribed;
      }
    }
  } catch {
    initError = initError || 'unavailable';
  }
  paintPush();
  return decidePush({
    permission: notificationPermission(),
    ios: isIosDevice(),
    standalone: isStandaloneDisplay(),
    subscribed
  });
}
