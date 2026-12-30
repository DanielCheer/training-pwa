/* DJ Training — offline cache.
   Gym reception is unreliable; the app must open with no network.
   v165: the shell is FIXED PER VERSION. It is fetched once, all of it, by the install of a new VERSION (atomic:
   one missing file and the install fails, the old worker stays) and then served from that cache only. Before v165
   every shell response was also written back into the running version's cache as it arrived, so an interrupted
   background refresh could leave files from two versions together (a new plan.js with an old schedule.js).
   Only the shell is intercepted. Everything else - the PC-written state files (serve.py STATE_FILES), photos,
   videos, the POSTs - goes straight to the network: nothing outside the shell can be served stale, so there is no
   separate network-only list to keep in step (tests/test_sw_registry.py checks the server's state files never
   join the shell).
   BUMP `VERSION` on every deploy or clients keep serving the old shell.
   v202: one more cache, FORM3D_CACHE, for the 3D form demos the owner saved for offline use ("Download this week's
   demos" on Home, app/form3d.js). The PAGE writes it, only on that tap; this worker never writes any cache. Requests
   under vendor/form3d/ are answered from it first, else the network (unstored) - except data/index.json, which is
   network-first (what the PC installed now) and falls back to the saved copy (what the phone saved) with no signal.
   The name carries the pinned upstream commit (vendor/form3d/pin.json, checked by tests/test_sw_registry.py), so a
   new pin starts an empty cache and activate deletes the old one with the old shell. */

const VERSION = 'dj-train-v213'; // release history: CHANGELOG.md
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './styles.css',
  './app/config.js',
  './app/store.js',
  './app/theme.js',
  './app/util.js',
  './app/server.js',
  './app/sheet.js',
  './app/diagrams.js',
  './app/body.js',
  './app/schedule.js',
  './app/plan.js',
  './app/game.js',
  './app/gamecard.js',
  './app/form3d.js',
  './app/formcheck.js',
  './app/food.js',
  './app/nutrition.js',
  './app/statements.js',
  './app/money.js',
  './app/car.js',
  './app/summary.js',
  './app/sync.js',
  './app/settings.js',
  './app/main.js',
  './data/profile.js',
  './data/program.js',
  './data/overrides.js',
  './data/seed.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

const FORM3D_CACHE = 'dj-form3d-61230a8e997d'; // the pinned upstream commit's first 12 characters
const FORM3D_SCOPE = new URL('./vendor/form3d/', self.registration.scope).href;
const FORM3D_INDEX = FORM3D_SCOPE + 'data/index.json';

const SHELL_URLS = new Set(SHELL.map((p) => new URL(p, self.registration.scope).href));
/* A request's shell URL (query and hash dropped: a navigation may carry ?source=…), or null if it is not shell. */
function shellUrl(req) {
  const u = new URL(req.url);
  u.search = ''; u.hash = '';
  return SHELL_URLS.has(u.href) ? u.href : null;
}
/* A request's URL under vendor/form3d/ (query and hash dropped), or null. A prefix of the scope's own URL. */
function form3dUrl(req) {
  const u = new URL(req.url);
  u.search = ''; u.hash = '';
  return u.href.startsWith(FORM3D_SCOPE) ? u.href : null;
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: 'reload' })))) // fresh from the server, never the HTTP cache
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== VERSION && k !== FORM3D_CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* Offline and not in the cache. respondWith() must always get a Response: a page navigation falls back to the cached
   app shell; anything else is an explicit 503 instead of an undefined that the browser turns into a network error. */
function offlineMiss(req) {
  const empty = () => new Response('', { status: 503, statusText: 'Offline' });
  if (req.mode !== 'navigate') return empty();
  return caches.match(new URL('./index.html', self.registration.scope).href, { cacheName: VERSION }).then((page) => page || empty());
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const shell = shellUrl(e.request);
  if (shell) {
    // the shell: this version's cache only, never written here; a file missing from it (a cache the browser
    // evicted) comes from the network without being stored - the next VERSION's install repairs the set
    e.respondWith(caches.match(shell, { cacheName: VERSION })
      .then((hit) => hit || fetch(e.request).catch(() => offlineMiss(e.request))));
    return;
  }
  const f3d = form3dUrl(e.request);
  if (f3d) {
    const saved = () => caches.match(f3d, { cacheName: FORM3D_CACHE });
    e.respondWith(f3d === FORM3D_INDEX
      ? fetch(e.request).catch(() => saved().then((hit) => hit || offlineMiss(e.request)))
      : saved().then((hit) => hit || fetch(e.request).catch(() => offlineMiss(e.request))));
    return;
  }
  if (e.request.mode === 'navigate') {
    // a page that is not the shell (the upload page): the network, or the app shell when offline
    e.respondWith(fetch(e.request).catch(() => offlineMiss(e.request)));
  }
  // anything else (state files, photos, videos): not intercepted, straight to the network
});
