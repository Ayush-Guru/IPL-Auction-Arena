/* Offline app shell and bounded photo cache. Multiplayer needs a connection. */
const STATIC_CACHE = `ipl-static-${__BUILD_ID__}`;
const PHOTO_CACHE = 'ipl-photos-v1';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => {
    // Keep the previous build for already-open tabs that may lazy-load an old chunk.
    const old = keys.filter((key) => key.startsWith('ipl-static-') && key !== STATIC_CACHE);
    return Promise.all(old.slice(0, -1).map((key) => caches.delete(key)));
  }).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(fetch(request).catch(() => caches.open(STATIC_CACHE).then((cache) => cache.match('/index.html', { ignoreVary: true }))));
    } else {
      event.respondWith(caches.match(request, { ignoreVary: true }).then((cached) => cached || fetch(request)));
    }
  } else if (url.hostname === 'upload.wikimedia.org' && request.destination === 'image') {
    event.respondWith(caches.open(PHOTO_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') {
        try {
          await cache.put(request, response.clone());
          const keys = await cache.keys();
          if (keys.length > 120) await cache.delete(keys[0]);
        } catch { /* Storage may be full; the photo still displays online. */ }
      }
      return response;
    }));
  }
});
