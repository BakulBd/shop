/*
 * Service worker.
 *
 * The job here is narrow on purpose: make the app open instantly on a repeat
 * visit, and show something honest instead of the browser's dinosaur when the
 * network is gone. It is deliberately NOT a general-purpose cache.
 *
 * The security rule that shapes everything below: this cache is shared by every
 * visitor to this browser profile, and a service worker cannot tell one signed-in
 * session from another. So nothing that could be personal is ever written to it —
 * no HTML documents, no API responses, no authenticated routes. Caching a page
 * that says "Hello Ayesha" and replaying it to the next person is a data leak,
 * and it is the single easiest mistake to make with a service worker.
 *
 * What is cached: the offline fallback page, and immutable build assets.
 * What is never cached: everything else.
 */

const VERSION = 'v3';
const SHELL_CACHE = `bazario-shell-${VERSION}`;
const ASSET_CACHE = `bazario-assets-${VERSION}`;
const OFFLINE_URL = '/offline';

/** Paths that must always hit the network, whatever else changes. */
const NEVER_CACHE = [
  '/api/',
  '/auth/',
  '/account',
  '/vendor',
  '/admin',
  '/checkout',
  '/cart',
  '/login',
  '/register',
  '/reset-password',
  '/forgot-password',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL]))
      // A failed precache must not leave a half-installed worker in charge.
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('bazario-') && !key.endsWith(VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  // Lets the page activate a waiting update without a manual reload.
  if (event.data === 'skip-waiting') self.skipWaiting();
});

function isImmutableAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/_next/static/') ||
      url.pathname.startsWith('/icon-') ||
      url.pathname === '/manifest.webmanifest')
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Only GET is ever considered. A cached POST would be a correctness bug and
  // a security one at the same time.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((path) => url.pathname.startsWith(path))) return;

  // Build output is content-hashed, so it can be served from cache forever and
  // refreshed in the background.
  if (isImmutableAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => hit);
        return hit || network;
      }),
    );
    return;
  }

  // Navigations: always the network, because prices, stock and sign-in state
  // must never come from a cache. The only fallback is a static offline page
  // that contains nobody's data.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return (
          cached ||
          new Response('<h1>You are offline</h1>', {
            status: 503,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          })
        );
      }),
    );
  }
});
