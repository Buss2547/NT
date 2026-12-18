/* Service Worker: caches static player shell and uploaded images for offline resilience.
 * Intentionally bypasses Range requests & video streams so iOS Safari MP4 playback never breaks.
 */
const CACHE_NAME = 'ad-signage-v13';
const IMAGE_CACHE = 'ad-signage-images-v1';
const SHELL_URLS = [
  '/screen',
  '/screen.css',
  '/screen.js',
  '/vendor/hls.min.js',
  '/icon.svg',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== IMAGE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Never intercept byte-range requests (critical for iPad Safari <video>)
  if (req.headers.has('range')) return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API, WebSocket, live streams, or video files
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;
  if (/\.(mp4|webm|mov|m4v|m3u8|ts|m4s)$/i.test(url.pathname)) return;

  // Cache-first for uploaded images
  if (url.pathname.startsWith('/uploads/') && /\.(jpg|jpeg|png|webp|gif)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const netResp = await fetch(req);
        if (netResp && netResp.status === 200) {
          cache.put(req, netResp.clone()).catch(() => {});
        }
        return netResp;
      })
    );
    return;
  }

  // Network-first with cache fallback for player shell files
  if (url.pathname === '/screen' || url.pathname.startsWith('/screen/') || SHELL_URLS.includes(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200) {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match(req).then((c) => c || caches.match('/screen')))
    );
  }
});
