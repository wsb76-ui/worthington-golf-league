// Headless Chrome check for the permission rules.
// Run: node v2/test/push-chrome.mjs
// Needs puppeteer-core on NODE_PATH and google-chrome on PATH.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function startServer() {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let path = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (path.endsWith('/') || path === '') path += 'index.html';
    const file = normalize(join(repoRoot, path));
    if (!file.startsWith(repoRoot)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      statSync(file);
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    } catch {
      res.writeHead(404);
      res.end('missing');
    }
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const STUB = `
window.__calls = window.__calls || { osReq: 0, optIn: 0, nativeReq: 0, geoWatch: 0, geoGet: 0, geoClear: 0, unreg: 0 };
const api = {
  init: async (cfg) => { window.__osInit = cfg; },
  Notifications: {
    requestPermission: async () => {
      window.__calls.osReq += 1;
      if (window.__setPerm) window.__setPerm('granted');
      api.User.PushSubscription.optedIn = true;
      return true;
    },
    isPushSupported: () => true
  },
  User: { PushSubscription: { optedIn: false, id: null, optIn: async () => {
    window.__calls.optIn += 1;
    if (window.Notification && Notification.permission !== 'granted') window.__calls.osReq += 1;
    api.User.PushSubscription.optedIn = true;
  } } }
};
window.OneSignal = api;
const queued = Array.isArray(window.OneSignalDeferred) ? window.OneSignalDeferred.slice() : [];
window.OneSignalDeferred = { push(fn) { return Promise.resolve(fn(api)); } };
queued.forEach(fn => fn(api));
`;

function hooks() {
  return `
    window.__calls = { osReq: 0, optIn: 0, nativeReq: 0, geoWatch: 0, geoGet: 0, geoClear: 0, unreg: 0 };
    const params = new URLSearchParams(location.search);
    let perm = params.get('perm') || 'default';
    window.__setPerm = (p) => { perm = p; };
    try {
      Object.defineProperty(Notification, 'permission', { configurable: true, get() { return perm; } });
    } catch (err) { window.__permLock = String(err); }
    Notification.requestPermission = async () => {
      window.__calls.nativeReq += 1;
      perm = 'granted';
      return 'granted';
    };
    if (navigator.geolocation) {
      navigator.geolocation.watchPosition = () => { window.__calls.geoWatch += 1; return 7; };
      navigator.geolocation.getCurrentPosition = () => { window.__calls.geoGet += 1; };
      navigator.geolocation.clearWatch = () => { window.__calls.geoClear += 1; };
    } else {
      window.__calls.noGeo = 1;
    }
    if (navigator.permissions) {
      const orig = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = (desc) => {
        if (desc && desc.name === 'geolocation') return Promise.resolve({ state: 'prompt', addEventListener() {} });
        return orig(desc);
      };
    }
    const origUn = ServiceWorkerRegistration.prototype.unregister;
    ServiceWorkerRegistration.prototype.unregister = function () {
      window.__calls.unreg += 1;
      return origUn.apply(this, arguments);
    };
    try {
      localStorage.setItem('wgl_welcome_done', '1');
      localStorage.setItem('wgl_identity', 'Ada Golfer');
    } catch (err) {}
  `;
}

function arm(page, { blockSdk }) {
  return page.setRequestInterception(true).then(() => {
    page.on('request', req => {
      const u = req.url();
      const blocked = u.includes('script.google.com')
        || u.includes('raw.githubusercontent.com')
        || u.includes('open-meteo.com')
        || u.includes('fonts.googleapis.com')
        || u.includes('fonts.gstatic.com')
        || u.includes('arcgisonline.com');
      if (blocked) { req.abort(); return; }
      if (u.includes('OneSignalSDK.page.js')) {
        if (blockSdk) req.abort();
        else req.respond({ status: 200, contentType: 'application/javascript', body: STUB });
        return;
      }
      if (u.includes('onesignal.com') || u.includes('cdn.onesignal.com')) { req.abort(); return; }
      req.continue();
    });
  });
}

async function ready(page) {
  await page.waitForFunction(() => {
    const screen = document.getElementById('screen');
    return !!(screen && screen.childElementCount && !screen.querySelector('.splash'));
  }, { timeout: 15000 });
  await page.waitForFunction(() => window.__wglPushReady === 'ok' || window.__wglPushReady === 'error', { timeout: 10000 });
}

async function clickSel(page, sel) {
  await page.waitForSelector(sel);
  await page.evaluate(selector => {
    const el = [...document.querySelectorAll(selector)].find(node => node.isConnected && !node.hidden);
    if (!el) throw new Error('missing ' + selector);
    el.click();
  }, sel);
}

const failures = [];
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failures.push(name + (detail ? ' — ' + detail : ''));
    console.log('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

async function main() {
  const require = createRequire(import.meta.url);
  const puppeteer = require('puppeteer-core');
  const server = await startServer();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/v2/`;
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    await flowDefault(browser, base);
    await flowGranted(browser, base);
    await flowSdkDown(browser, base);
    await flowScore(browser, base);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  if (failures.length) {
    console.log('\n' + failures.length + ' failed');
    process.exit(1);
  }
  console.log('\nall chrome checks passed');
}

async function flowDefault(browser, base) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(new Function(hooks()));
  await arm(page, { blockSdk: false });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await ready(page);
  const early = await page.evaluate(() => ({ ...window.__calls, ready: window.__wglPushReady, permLock: window.__permLock || '' }));
  check('no native prompt on load', early.nativeReq === 0, JSON.stringify(early));
  check('no OneSignal prompt on load', early.osReq === 0, JSON.stringify(early));
  check('no opt-in prompt on load when undecided', early.optIn === 0, JSON.stringify(early));
  check('no geolocation on load', early.geoWatch === 0 && early.geoGet === 0, JSON.stringify(early));
  check('push init finished', early.ready === 'ok', JSON.stringify(early));
  const setup = await page.$eval('#phone-setup-title', el => el.textContent).catch(() => '');
  check('phone setup shows once', setup === 'Phone setup', setup);
  const body = await page.$eval('.setup-steps', el => el.textContent);
  check('setup mentions keeping the icon', /icon/i.test(body), body.slice(0, 180));
  await clickSel(page, '[data-action=push]');
  await page.waitForFunction(() => window.__calls.osReq === 1);
  const afterTap = await page.evaluate(() => ({ ...window.__calls }));
  check('notification request fires on the button', afterTap.osReq === 1 && afterTap.nativeReq === 0, JSON.stringify(afterTap));
  await clickSel(page, '[data-action=setup-done]');
  await page.waitForFunction(() => !document.getElementById('phone-setup-title'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(page);
  const again = await page.evaluate(() => ({
    setup: !!document.getElementById('phone-setup-title'),
    calls: { ...window.__calls }
  }));
  check('phone setup stays dismissed', again.setup === false);
  check('reload does not request permission', again.calls.osReq === 0 && again.calls.nativeReq === 0, JSON.stringify(again.calls));
  await clickSel(page, '[data-go=settings]');
  await page.waitForSelector('[data-action=phone-setup]');
  await clickSel(page, '[data-action=phone-setup]');
  await page.waitForSelector('#phone-setup-title');
  check('phone setup opens from settings', true);
  await clickSel(page, '[data-action=setup-done]');
  await page.waitForSelector('[data-action=push]');
  const beforeGps = await page.evaluate(() => window.__calls.geoWatch);
  await clickSel(page, '[data-go=home]');
  await page.waitForSelector('[data-go=gps]');
  check('home still has not asked for location', beforeGps === 0);
  await clickSel(page, '[data-go=gps]');
  await page.waitForFunction(() => window.__calls.geoWatch >= 1);
  const onGps = await page.evaluate(() => ({ ...window.__calls }));
  check('geolocation starts on the GPS screen', onGps.geoWatch === 1 && onGps.geoGet === 0, JSON.stringify(onGps));
  await clickSel(page, '[data-go=home]');
  await page.waitForFunction(() => window.__calls.geoClear >= 1);
  const left = await page.evaluate(() => ({ ...window.__calls }));
  check('watch stops when leaving GPS', left.geoClear >= 1 && left.geoWatch === 1, JSON.stringify(left));
  const regs = await page.evaluate(async () => {
    const list = await navigator.serviceWorker.getRegistrations();
    return {
      unreg: window.__calls.unreg,
      init: window.__osInit,
      regs: list.map(r => ({ scope: r.scope, script: (r.active || r.installing || r.waiting) && (r.active || r.installing || r.waiting).scriptURL }))
    };
  });
  check('nothing unregistered a service worker', regs.unreg === 0);
  check('OneSignal scope is the nested push folder', regs.init && regs.init.serviceWorkerParam.scope.endsWith('/v2/onesignal/'), JSON.stringify(regs.init && regs.init.serviceWorkerParam));
  check('OneSignal does not use the live app scope', regs.init && regs.init.serviceWorkerParam.scope !== '/worthington-golf-league/', JSON.stringify(regs.init));
  check('override is set so the dashboard path is not used', regs.init && regs.init.serviceWorkerOverrideForTypical === true);
  const swReg = regs.regs.find(r => (r.script || '').endsWith('/sw.js'));
  check('app worker is sw.js', !!swReg, JSON.stringify(regs.regs));
  check('app worker scope is not the push scope', swReg && !swReg.scope.endsWith('/onesignal/'), JSON.stringify(swReg));
  const hidden = await page.evaluate(() => {
    const el = document.createElement('div');
    el.id = 'onesignal-slidedown-container';
    el.textContent = 'Subscribe';
    document.body.appendChild(el);
    return getComputedStyle(el).display;
  });
  check('dashboard slide prompt is not shown', hidden === 'none', hidden);
  await page.close();
}

async function flowGranted(browser, base) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(new Function(hooks()));
  await arm(page, { blockSdk: false });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('wgl2_phone_setup_done', '1');
  });
  await page.goto(base + '?perm=granted', { waitUntil: 'domcontentloaded' });
  await ready(page);
  const info = await page.evaluate(() => ({ ...window.__calls, ready: window.__wglPushReady, perm: Notification.permission }));
  check('already granted does not prompt', info.nativeReq === 0 && info.osReq === 0, JSON.stringify(info));
  check('already granted reuses the subscription', info.optIn === 1, JSON.stringify(info));
  await page.close();
}

async function flowSdkDown(browser, base) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(new Function(hooks()));
  await page.evaluateOnNewDocument(() => localStorage.setItem('wgl2_phone_setup_done', '1'));
  await arm(page, { blockSdk: true });
  const errors = [];
  page.on('pageerror', err => errors.push(String(err)));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await ready(page);
  await clickSel(page, '[data-go=settings]');
  await page.waitForSelector('[data-action=push]');
  await clickSel(page, '[data-action=push]');
  await page.waitForFunction(() => (document.getElementById('push-note') || {}).textContent);
  const info = await page.evaluate(() => ({
    calls: { ...window.__calls },
    note: document.getElementById('push-note').textContent,
    hero: !!document.querySelector('.t-label')
  }));
  check('app still renders when OneSignal fails', info.hero === true && errors.length === 0, errors.join(' | '));
  check('failed OneSignal does not fall back to a browser prompt', info.calls.nativeReq === 0 && info.calls.osReq === 0, JSON.stringify(info));
  check('failure is explained', /could not be reached|rest of the app/i.test(info.note), info.note);
  await page.close();
}

async function flowScore(browser, base) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(new Function(hooks()));
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('wgl2_phone_setup_done', '1');
    localStorage.setItem('wgl2_session', JSON.stringify({
      players: [{ name: 'Ada Golfer', purpose: 'practice' }],
      scores: { 'Ada Golfer': [null, null, null, null, null, null, null, null, null] },
      hole: 0,
      side: 'back',
      cardType: 'practice',
      started: true,
      completedSegments: []
    }));
  });
  await arm(page, { blockSdk: false });
  await page.goto(base + '#/score', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await page.waitForSelector('[data-gps-strip], .pcard, .score-top', { timeout: 10000 });
  await new Promise(r => setTimeout(r, 400));
  const onScore = await page.evaluate(() => ({ ...window.__calls, hash: location.hash }));
  check('scorecard does not call geolocation', onScore.geoWatch === 0 && onScore.geoGet === 0, JSON.stringify(onScore));
  await page.evaluate(() => { location.hash = '#/gps'; });
  await page.waitForFunction(() => window.__calls.geoWatch >= 1);
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.waitForFunction(() => window.__calls.geoClear >= 1);
  const done = await page.evaluate(() => ({ ...window.__calls }));
  check('leaving GPS from a hash change stops the watch', done.geoClear >= 1 && done.geoGet === 0, JSON.stringify(done));
  await page.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
