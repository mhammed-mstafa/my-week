// Keeps the app files on the device so the page opens without a connection.
// The notebook data itself is not here: it lives in IndexedDB (public/js/offline/). Requests to /api are never touched.
//
// Same-origin files: network first (so a new deploy shows up right away), the saved copy when the network is
// slow or gone. Anything from another origin: saved copy first, refreshed in the background.
// Bump VERSION to drop every saved file.
const VERSION = 'v5';
const FILES = `mw-files-${VERSION}`;
const CROSS_ORIGIN = `mw-cdn-${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;

// Every module the page loads (test/client/offline.test.mjs checks this against index.html and public/js).
const PRECACHE = [
  '/', '/style.css', '/offline.css', '/theme-init.js', '/icon.svg', '/manifest.webmanifest',
  '/icon-180.png', '/icon-192.png', '/icon-512.png',
  '/sounds/check.mp3', '/sounds/missed.mp3', '/sounds/celebrate.mp3',
  '/js/main.js', '/js/config.js', '/js/dates.js', '/js/gestures.js', '/js/day.js', '/js/moon.js', '/js/share.js', '/js/shareDay.js', '/js/week.js', '/js/api.js',
  '/js/store.js', '/js/sync.js', '/js/sound.js', '/js/dom.js', '/js/session.js',
  '/js/push.js', '/js/offline/connectivity.js', '/js/offline/localdb.js', '/js/offline/persist.js',
  '/js/offline/register.js', '/js/offline/window.js',
  '/js/ui/pushSettings.js', '/js/ui/auth.js', '/js/ui/backup.js', '/js/ui/boot.js', '/js/ui/confetti.js', '/js/ui/connection.js', '/js/ui/daybook.js',
  '/js/ui/dialogs.js', '/js/ui/edit.js', '/js/ui/itemCard.js', '/js/ui/grid.js', '/js/ui/nav.js', '/js/ui/share.js',
  '/js/ui/shareCanvas.js', '/js/ui/shareDayCanvas.js', '/js/ui/shareDraw.js', '/js/ui/status.js', '/js/ui/summary.js', '/js/ui/theme.js',
  // Self-hosted fonts and icon fonts (public/fonts/).
  '/fonts/Phosphor-Bold.woff2', '/fonts/Phosphor.woff2', '/fonts/aref-ruqaa-400-arabic.woff2',
  '/fonts/aref-ruqaa-400-latin-ext.woff2', '/fonts/aref-ruqaa-400-latin.woff2',
  '/fonts/aref-ruqaa-700-arabic.woff2', '/fonts/aref-ruqaa-700-latin-ext.woff2',
  '/fonts/aref-ruqaa-700-latin.woff2', '/fonts/cairo-var-arabic.woff2', '/fonts/cairo-var-latin-ext.woff2',
  '/fonts/cairo-var-latin.woff2', '/fonts/fonts.css', '/fonts/phosphor-bold.css',
  '/fonts/phosphor-regular.css',
];

// Which requests this worker answers: GETs for pages and files, never the API.
function isHandled(request, url, origin) {
  if (request.method !== 'GET') return false;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.origin === origin && (url.pathname === '/api' || url.pathname.startsWith('/api/'))) return false;
  return true;
}

// A response worth keeping: a full answer (a 206 partial can't be stored) or an opaque cross-origin one.
const storable = res => !!res && ((res.ok && res.status === 200) || res.type === 'opaque');

async function save(cacheName, request, response) {
  if (!storable(response)) return;
  try { await (await caches.open(cacheName)).put(request, response.clone()); } catch (_) { /* full or blocked storage */ }
}

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request).then(res => { clearTimeout(timer); resolve(res); }, err => { clearTimeout(timer); reject(err); });
  });
}

async function networkFirst(request, fallbackUrl) {
  try {
    const response = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
    if (response.ok) await save(FILES, request, response);
    return response;
  } catch (error) {
    const cached = (await caches.match(request, { ignoreSearch: true })) || (fallbackUrl && (await caches.match(fallbackUrl)));
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  const refresh = fetch(request).then(async response => { await save(CROSS_ORIGIN, request, response); return response; });
  if (cached) { refresh.catch(() => {}); return cached; }
  return refresh;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(FILES);
    // One by one: a file that is missing must not stop the others from being saved.
    await Promise.all(PRECACHE.map(path => cache.add(path).catch(() => {})));
    await self.skipWaiting();
  })());
});

// The page asks for this after it loads online: anything in PRECACHE that is missing (a failed or interrupted
// install, a cleared cache) is fetched again, so the app never stays half saved.
async function fillMissing() {
  const cache = await caches.open(FILES);
  await Promise.all(PRECACHE.map(async path => {
    if (!(await cache.match(path))) await cache.add(path).catch(() => {});
  }));
}

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'warm') event.waitUntil(fillMissing());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set([FILES, CROSS_ORIGIN]);
    // The Vue app (/v2) keeps its own caches, named mw2-*; leave them alone.
    for (const name of await caches.keys()) if (!keep.has(name) && !name.startsWith('mw2-')) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isHandled(request, url, self.location.origin)) return;
  if (url.origin !== self.location.origin) return void event.respondWith(cacheFirst(request));
  event.respondWith(networkFirst(request, request.mode === 'navigate' ? '/' : null));
});

// Web Push: the server (Vercel cron dispatch) sends a reminder; show it even with the page closed.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { /* keep defaults */ }
  event.waitUntil(self.registration.showNotification(data.title || 'أسبوعي', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find(c => c.url.startsWith(self.location.origin));
    if (open) { await open.focus(); if (open.url !== self.location.origin + target) open.navigate(target); }
    else await self.clients.openWindow(target);
  })());
});
