const CACHE_NAME = 'ecunga-v3';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/e-Cunga.webp',
  '/ecunga-stock.webp',
  '/ecunga-supplier.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(cacheNames.map((name) => (name !== CACHE_NAME ? caches.delete(name) : undefined)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (!url.protocol.startsWith('http')) return;
  if (request.method !== 'GET') return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open('api-cache').then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || Response.error()))
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            // Do not keep OAuth callback pages or URLs that carry a token.
            const sensitive = url.pathname.startsWith('/auth/callback') || ['token', 'department', 'google', 'code'].some((key) => url.searchParams.has(key));
            if (!sensitive) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }
        } catch (err) {
          console.warn('[SW] Navigation fetch failed, using SPA shell:', request.url, err);
        }
        const shell = await caches.match('/index.html');
        return shell || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })()
    );
    return;
  }

  // Leave cross-origin requests and non-asset requests to the browser.
  // Handling them here turns a failed fetch into a synthetic 504 Offline.
  if (
    url.origin !== self.location.origin ||
    !['script', 'style', 'image', 'font'].includes(request.destination)
  ) {
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      } catch (err) {
        console.warn('[SW] Asset fetch failed:', request.url, err);
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    })()
  );
});
