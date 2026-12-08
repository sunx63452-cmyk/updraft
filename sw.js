// Offline support. The first visit caches the whole app; after that it starts
// instantly from the cache (even with no network at the venue) and quietly
// refreshes the cache in the background when a connection is available.
const CACHE = 'updraft-v1.1.0';
const APP = [
  './',
  'index.html',
  'leaderboard.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/main.js',
  'src/crowd.js',
  'src/config.js',
  'src/rng.js',
  'src/scoring.js',
  'src/game.js',
  'src/bot.js',
  'src/render.js',
  'src/audio.js',
  'src/leaderboard.js',
  'src/board-view.js',
  'src/channel.js',
  'src/settings.js',
  'src/initials.js',
  'src/i18n.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const refresh = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || refresh;
    }),
  );
});
