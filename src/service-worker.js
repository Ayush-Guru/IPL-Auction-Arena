/* Offline app shell and bounded photo cache. Multiplayer needs a connection.
   Rule: ek deploy = ek cache. Purane build ka cache poora delete hota hai, warna
   naya HTML purani CSS/JS ke saath mix ho jaata hai aur layout bikhar jaata hai. */
const STATIC_CACHE = `ipl-static-${__BUILD_ID__}`;
const PHOTO_CACHE = 'ipl-photos-v1';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    // Ek saath saari files mangane par ek 404 purane worker ko hamesha ke liye
    // atka deta tha, isliye har file alag-alag try karte hain.
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch {
        /* Ek file miss ho gayi to bhi naya build live hona chahiye. */
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('ipl-static-') && key !== STATIC_CACHE)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    if (url.hostname === 'upload.wikimedia.org' && request.destination === 'image') {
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
    return;
  }

  // HTML: hamesha network se, fail hone par hi cache.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(STATIC_CACHE);
        cache.put('/index.html', fresh.clone()).catch(() => {});
        return fresh;
      } catch {
        const cached = await caches.match('/index.html', { ignoreVary: true });
        return cached ?? Response.error();
      }
    })());
    return;
  }

  // Worker aur manifest kabhi cache se nahi — warna naya deploy kabhi detect nahi hota.
  if (url.pathname === '/sw.js' || url.pathname === '/manifest.webmanifest') {
    event.respondWith(fetch(request));
    return;
  }

  // Baaki same-origin files: sirf apne build ke cache se, warna network se.
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreVary: true, cacheName: STATIC_CACHE });
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch {
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
