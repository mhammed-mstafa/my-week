// Keeps the Vue app's files on the device so /v2 opens without a connection. Generated into public/v2/sw.js by scripts/make-sw.mjs.
// The notebook data is not here (IndexedDB holds it) and /api is never touched.
// Same-origin files: network first (a new deploy shows at once), the saved copy when the network is slow or gone.
const VERSION = '0562524899c0';
const FILES = `mw2-files-${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;
const PRECACHE = [
  "/",
  "/assets/admin-DcgB2gGR.css",
  "/assets/index-B2oZPdx5.css",
  "/assets/index-C_ycVOlE.js",
  "/fonts/Phosphor-Bold.woff2",
  "/fonts/Phosphor.woff2",
  "/fonts/aref-ruqaa-400-arabic.woff2",
  "/fonts/aref-ruqaa-400-latin-ext.woff2",
  "/fonts/aref-ruqaa-400-latin.woff2",
  "/fonts/aref-ruqaa-700-arabic.woff2",
  "/fonts/aref-ruqaa-700-latin-ext.woff2",
  "/fonts/aref-ruqaa-700-latin.woff2",
  "/fonts/cairo-var-arabic.woff2",
  "/fonts/cairo-var-latin-ext.woff2",
  "/fonts/cairo-var-latin.woff2",
  "/fonts/fonts.css",
  "/fonts/phosphor-bold.css",
  "/fonts/phosphor-regular.css",
  "/icon-180.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon.svg",
  "/manifest.webmanifest",
  "/offline.css",
  "/sounds/celebrate.mp3",
  "/sounds/check.mp3",
  "/sounds/missed.mp3",
  "/style.css",
  "/theme-init.js"
];

const isHandled = (request, url, origin) =>
  request.method === 'GET' && (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === origin &&
  !(url.pathname === '/api' || url.pathname.startsWith('/api/'));

async function save(request, response) {
  if (!(response && response.ok && response.status === 200)) return;
  try { await (await caches.open(FILES)).put(request, response.clone()); } catch (_) { /* full or blocked storage */ }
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
    if (response.ok) await save(request, response);
    return response;
  } catch (error) {
    const cached = (await caches.match(request, { ignoreSearch: true })) || (fallbackUrl && (await caches.match(fallbackUrl)));
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(FILES);
    await Promise.all(PRECACHE.map(path => cache.add(path).catch(() => {})));
    await self.skipWaiting();
  })());
});

async function fillMissing() {
  const cache = await caches.open(FILES);
  await Promise.all(PRECACHE.map(async path => { if (!(await cache.match(path))) await cache.add(path).catch(() => {}); }));
}
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'warm') event.waitUntil(fillMissing());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('mw2-') && name !== FILES) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (!isHandled(request, url, self.location.origin)) return;
  // Every page under /v2 (login, week, admin) is the same single-page app.
  event.respondWith(networkFirst(request, request.mode === 'navigate' ? '/v2/' : null));
});
