/* DJ Training — offline cache.
   Gym reception is unreliable; the app must open with no network.
   Strategy: cache-first for the shell, network refresh in the background.
   BUMP `VERSION` on every deploy or clients keep serving the old shell. */

const VERSION = 'dj-train-v158'; // release history: CHANGELOG.md
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './styles.css',
  './app/config.js',
  './app/diagrams.js',
  './app/schedule.js',
  './app/plan.js',
  './app/food.js',
  './app/money.js',
  './app/car.js',
  './app/summary.js',
  './app/sync.js',
  './app/main.js',
  './data/profile.js',
  './data/program.js',
  './data/overrides.js',
  './data/seed.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* Offline and not in the cache. respondWith() must always get a Response: a page navigation (any URL
   in scope, e.g. one with a query string) falls back to the cached app shell; anything else is an
   explicit 503 instead of an undefined that the browser turns into a network error. */
function offlineMiss(req) {
  const empty = () => new Response('', { status: 503, statusText: 'Offline' });
  if (req.mode !== 'navigate') return empty();
  return caches.match('./index.html').then((page) => page || empty());
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.includes('shared-log.json')) return; // network-only, DJ's phone must see new entries the moment they're added
  if (e.request.url.includes('server-synced.json')) return; // network-only, same reason - stale synced-ids would cause pointless re-uploads
  if (e.request.url.includes('/videos/')) return; // saved reels: 30-100MB each, never cache - and range requests must hit the real server
  if (e.request.url.includes('autofill-state.json')) return; // network-only: the status strip must show the REAL last auto-fill run, never a cached one
  if (e.request.url.includes('draft-state.json')) return; // network-only: drafts appear the moment the PC writes them
  if (e.request.url.includes('summary-state.json')) return; // network-only: the workout summary's live status (v144)
  if (e.request.url.includes('money.json')) return; // network-only: budget numbers come live from the sheet; the app keeps its own last-good copy
  if (e.request.url.includes('car-state.json')) return; // network-only: the PC's answer for each car entry (v150); the app keeps its own copy
  if (e.request.url.includes('/food-photos/')) return; // meal photos: network-only, never bloat the shell cache (thumbnails just hide offline)

  e.respondWith(
    caches.match(e.request).then((hit) => {
      const live = fetch(e.request)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => hit || offlineMiss(e.request));

      return hit || live;
    })
  );
});
