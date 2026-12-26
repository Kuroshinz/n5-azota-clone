// Zenox Exam PWA Service Worker
const CACHE_NAME = 'n5exam-pwa-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Never serve a cached HTML navigation, RSC payload, API response or
  // cross-origin content after an account changes or while offline.
  // Only fingerprinted Next.js static assets may use the existing fallback.
  if (url.origin !== self.location.origin ||
      !url.pathname.startsWith('/_next/static/') ||
      event.request.mode === 'navigate') return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      return new Response('Network offline', { status: 503, statusText: 'Offline' });
    })
  );
});
