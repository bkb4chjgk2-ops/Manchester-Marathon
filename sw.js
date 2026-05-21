const VERSION = 'mcr27-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-maskable.svg',
  './skyline.jpg'
];
const RUNTIME = 'mcr27-runtime-v1';

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== VERSION && k !== RUNTIME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  const sameOrigin = url.origin === location.origin;
  const isCDN = url.hostname === 'cdn.jsdelivr.net';

  // Anything else (the Strava API, etc.) bypasses the worker entirely
  // so every sync hits the live network — never a stale cached response.
  if (!sameOrigin && !isCDN) return;

  // Network-first for the HTML shell so updates flow through quickly
  if (req.mode === 'navigate' || (sameOrigin && url.pathname.endsWith('index.html'))) {
    e.respondWith(
      fetch(req).then(resp => {
        const copy = resp.clone();
        caches.open(VERSION).then(c => c.put(req, copy));
        return resp;
      }).catch(() => caches.match(req).then(m => m || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for static assets only (icons, Chart.js, confetti)
  e.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(resp => {
        if (resp && resp.status === 200 && (resp.type === 'basic' || resp.type === 'cors')) {
          const copy = resp.clone();
          caches.open(RUNTIME).then(c => c.put(req, copy));
        }
        return resp;
      }).catch(() => cached);
    })
  );
});
