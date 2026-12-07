// Runs public/sw.js against fake service-worker globals.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';

const PUBLIC = new URL('../../public/', import.meta.url).pathname;
const source = readFileSync(join(PUBLIC, 'legacy/sw.js'), 'utf8');

function load({ fetchImpl = async () => new Response('net', { status: 200 }) } = {}) {
  const store = new Map(); // cacheName -> Map(url -> Response)
  const listeners = {};
  const cache = name => ({
    put: async (req, res) => { (store.get(name) || store.set(name, new Map()).get(name)).set(typeof req === 'string' ? req : req.url, res); },
    match: async path => { const r = store.get(name)?.get(new URL(typeof path === 'string' ? path : path.url, 'https://app.test').href); return r && r.clone(); },
    add: async path => {
      const res = await fetchImpl(new URL(path, 'https://app.test').href);
      if (!res.ok) throw new Error('bad');
      (store.get(name) || store.set(name, new Map()).get(name)).set(new URL(path, 'https://app.test').href, res);
    },
  });
  const caches = {
    open: async name => { if (!store.has(name)) store.set(name, new Map()); return cache(name); },
    match: async req => {
      const url = new URL(typeof req === 'string' ? req : req.url, 'https://app.test');
      for (const m of store.values()) {
        for (const [k, v] of m) if (new URL(k).pathname === url.pathname) return v.clone();
      }
      return undefined;
    },
    keys: async () => [...store.keys()],
    delete: async n => store.delete(n),
  };
  const self = { addEventListener: (t, fn) => { listeners[t] = fn; }, location: new URL('https://app.test/legacy/sw.js'), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const calls = [];
  vm.runInNewContext(source, { self, caches, fetch: (...a) => { calls.push(a[0]); return fetchImpl(...a); }, URL, Response, Promise, setTimeout, clearTimeout, Error });
  const run = async (type, event) => { let p; listeners[type]({ ...event, waitUntil: x => { p = x; }, respondWith: x => { p = x; } }); return p; };
  return { store, run, listeners, calls };
}

const req = (path, extra = {}) => ({ url: new URL(path, 'https://app.test').href, method: 'GET', mode: 'cors', ...extra });

test('API requests and non-GET requests are left to the network', async () => {
  const sw = load();
  for (const request of [req('/api/session'), req('/api'), req('/x', { method: 'PUT' })]) {
    let handled = false;
    sw.listeners.fetch({ request, respondWith: () => { handled = true; } });
    assert.equal(handled, false, request.url);
  }
});

test('same-origin files: fresh from the network when it answers, the saved copy when it does not', async () => {
  let online = true;
  const sw = load({ fetchImpl: async () => { if (!online) throw new TypeError('offline'); return new Response('fresh', { status: 200 }); } });
  const first = await sw.run('fetch', { request: req('/js/main.js') });
  assert.equal(await first.text(), 'fresh');
  online = false;
  const offline = await sw.run('fetch', { request: req('/js/main.js') });
  assert.equal(await offline.text(), 'fresh');
  await assert.rejects(sw.run('fetch', { request: req('/js/never-seen.js') }));
});

test('offline page loads fall back to the saved start page', async () => {
  let online = true;
  const sw = load({ fetchImpl: async () => { if (!online) throw new TypeError('offline'); return new Response('<html>app</html>', { status: 200 }); } });
  await sw.run('install', {});
  online = false;
  const res = await sw.run('fetch', { request: req('/?utm=1', { mode: 'navigate' }) });
  assert.equal(await res.text(), '<html>app</html>');
});

test('install keeps going when one file is missing, and activate removes old caches', async () => {
  const sw = load({ fetchImpl: async url => (url.endsWith('/icon-512.png') ? new Response('', { status: 404 }) : new Response('ok', { status: 200 })) });
  await sw.run('install', {});
  const files = [...sw.store.get('mw-files-v5').keys()];
  assert.ok(files.length > 10);
  assert.ok(!files.some(u => u.endsWith('icon-512.png')));
  sw.store.set('mw-files-v0', new Map());
  await sw.run('activate', {});
  assert.ok(!sw.store.has('mw-files-v0'));
  assert.ok(sw.store.has('mw-files-v5'));
});

test('the precache list covers every module and every preloaded file', () => {
  const list = [...source.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const files = dir => readdirSync(dir).flatMap(n => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
  const modules = files(join(PUBLIC, 'js')).map(f => '/' + relative(PUBLIC, f)).filter(f => !f.startsWith('/js/admin/'));
  for (const m of modules) assert.ok(list.includes(m), `${m} is missing from PRECACHE`);
  const html = readFileSync(join(PUBLIC, 'legacy/index.html'), 'utf8');
  for (const [, href] of html.matchAll(/rel="modulepreload" href="([^"]+)"/g)) assert.ok(list.includes(href.startsWith('/') ? href : '/' + href), href);
  for (const [, href] of html.matchAll(/rel="stylesheet" href="\/?([a-z.]+\.css)"/g)) assert.ok(list.includes('/' + href), href);
  for (const p of list) if (p.startsWith('/js/')) assert.ok(modules.includes(p), `${p} does not exist`);
});

test('fonts are self-hosted: the pages load no outside font files, and every font file is precached', () => {
  const list = [...source.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const page of ['legacy/index.html', 'legacy/admin.html']) {
    const html = readFileSync(join(PUBLIC, page), 'utf8');
    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com/, `${page} still loads fonts from another origin`);
    assert.match(html, /fonts\/fonts\.css/);
  }
  const fontFiles = readdirSync(join(PUBLIC, 'fonts')).filter(f => f.endsWith('.woff2'));
  assert.ok(fontFiles.length > 0);
  for (const f of fontFiles) assert.ok(list.includes(`/fonts/${f}`), `${f} is missing from PRECACHE`);
  for (const css of readdirSync(join(PUBLIC, 'fonts')).filter(f => f.endsWith('.css'))) {
    const text = readFileSync(join(PUBLIC, 'fonts', css), 'utf8');
    for (const [, file] of text.matchAll(/url\(['"]?\.?\/?([^'")#]+\.woff2)/g)) assert.ok(fontFiles.includes(file), `${css} points at missing ${file}`);
  }
});

test('the saved-files version was bumped when the font files were added', () => {
  assert.notEqual(source.match(/const VERSION = '([^']+)'/)[1], 'v2');
});

test('a warm message fills in files a failed install left out, and keeps what is saved', async () => {
  let broken = true;
  const sw = load({ fetchImpl: async url => (broken && url.endsWith('/fonts/Phosphor.woff2') ? new Response('', { status: 404 }) : new Response('ok', { status: 200 })) });
  await sw.run('install', {});
  const url = 'https://app.test/fonts/Phosphor.woff2';
  assert.ok(!sw.store.get('mw-files-v5').has(url));
  broken = false;
  await sw.run('message', { data: { type: 'warm' } });
  assert.ok(sw.store.get('mw-files-v5').has(url));
  await sw.run('message', { data: { type: 'other' } }).catch(() => {});
});
