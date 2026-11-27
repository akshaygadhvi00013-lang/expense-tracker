/* Offline-first app shell. expense data never enters this cache or leaves the device. */
const VERSION = 'v2';
const CACHE_NAME = `quick-expenses-${VERSION}`;
const SCOPE = self.registration.scope;

const scoped = (path) => new URL(path, SCOPE).toString();
const INDEX_URL = scoped('index.html');
const CORE = [
  SCOPE,
  INDEX_URL,
  scoped('manifest.webmanifest'),
  scoped('icons/icon.svg'),
  scoped('icons/icon-192.png'),
  scoped('icons/icon-512.png'),
  scoped('icons/icon-maskable.png'),
  scoped('icons/apple-touch-icon.png'),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE))
      .catch((error) => console.warn('Precache skipped:', error))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((name) => name.startsWith('quick-expenses-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      ))
      .then(() => self.clients.claim()),
  );
});

/**
 * Serve from cache immediately (instant, works offline), then refresh silently
 * in the background. Navigations are stored under one canonical index key so
 * `?view=month` shortcuts share the same cached app shell.
 */
async function staleWhileRevalidate(request, cacheKey = request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = (await cache.match(cacheKey)) ?? (await cache.match(request));

  const network = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(cacheKey, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    // Do not let a failed or slow background refresh delay the cached response.
    network.catch(() => {});
    return cached;
  }
  return (await network) ?? Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(staleWhileRevalidate(request, INDEX_URL));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});
