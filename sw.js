// Bump when any precached file other than index.html changes.
const VERSION = 'v1';
const PREFIX = 'gracie-designer-';
const SHELL_CACHE = `${PREFIX}shell-${VERSION}`;
const CDN_CACHE = `${PREFIX}cdn-v1`;

const SHELL = [
  './',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];
const OPENTYPE_URL = 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js';
const CDN_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })));
    // A CDN outage must not block installation; it is cached on first use instead.
    const cdn = await caches.open(CDN_CACHE);
    await cdn.add(OPENTYPE_URL).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Other GitHub Pages projects share this origin, so only touch our own caches.
    const names = await caches.keys();
    await Promise.all(names
      .filter(n => n.startsWith(PREFIX) && n !== SHELL_CACHE && n !== CDN_CACHE)
      .map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (!event.data || event.data.type !== 'cache-cdn') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CDN_CACHE);
    const urls = [...new Set(event.data.urls)].filter(u => CDN_HOSTS.includes(new URL(u).hostname));
    await Promise.all(urls.map(async url => {
      if (!(await cache.match(url))) await cache.add(url).catch(() => {});
    }));
  })());
});

// Network first, so a new push is visible on the next online load.
async function pageResponse(event) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(cache.put('./', response.clone()));
    return response;
  } catch (err) {
    const cached = await cache.match('./');
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);

  if (request.mode === 'navigate') {
    const isApp = url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`;
    if (isApp) event.respondWith(pageResponse(event));
  } else if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(event, CDN_CACHE));
  } else if (SHELL.some(path => new URL(path, scope).href === url.href)) {
    event.respondWith(cacheFirst(event, SHELL_CACHE));
  }
});
