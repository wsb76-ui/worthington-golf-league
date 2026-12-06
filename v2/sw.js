// WGL v2. Scope is this folder only (/v2/ on GitHub Pages).
// Do not claim or cache anything outside that path — the live app has its own worker.
// This file's URL must stay ./sw.js. The push worker is ./onesignal/OneSignalSDKWorker.js
// at its own scope. Never unregister either worker. A merge conflict on CACHE
// should keep the highest wgl-v2-N.
const CACHE = 'wgl-v2-15';

function scopePath() {
  return new URL('./', self.location).pathname;
}

const SHELL = [
  new URL('./', self.location).href,
  new URL('./index.html', self.location).href,
  new URL('./css/app.css', self.location).href,
  new URL('./js/app.js', self.location).href,
  new URL('./manifest.json', self.location).href
];

self.addEventListener('install', event => {
  // Activate only after the new shell is cached. A failed precache must
  // leave the previous worker in place so the icon does not go blank.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('wgl-v2-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const scope = scopePath();
  if (!url.pathname.startsWith(scope)) return;
  // The push worker updates itself. Do not cache it or answer for it.
  if (url.pathname.includes('/onesignal/')) return;
  event.respondWith(
    fetch(event.request).then(res => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
      }
      return res;
    }).catch(() => caches.match(event.request))
  );
});
