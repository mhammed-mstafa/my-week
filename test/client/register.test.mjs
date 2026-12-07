import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerServiceWorker } from '../../public/js/offline/register.js';

function fakes({ ready = true } = {}) {
  const posted = []; const updates = []; const registerArgs = [];
  const worker = { postMessage: m => posted.push(m) };
  const reg = { active: worker, update: async () => { updates.push(1); } };
  const swListeners = {};
  const nav = {
    onLine: true,
    serviceWorker: {
      controller: worker,
      register: async (...a) => { registerArgs.push(a); return reg; },
      ready: ready ? Promise.resolve(reg) : Promise.reject(new Error('no')),
      addEventListener: (t, fn) => { swListeners[t] = fn; },
    },
  };
  const docListeners = {}; const winListeners = {};
  const doc = { readyState: 'complete', visibilityState: 'visible', addEventListener: (t, fn) => { docListeners[t] = fn; } };
  const win = { document: doc, addEventListener: (t, fn) => { winListeners[t] = fn; } };
  return { nav, win, posted, updates, registerArgs, docListeners, winListeners, swListeners };
}
const tick = () => new Promise(r => setTimeout(r, 5));

test('registers without the HTTP cache, then checks for a new worker and asks it to fill missing files', async () => {
  const f = fakes();
  registerServiceWorker(f.nav, f.win);
  await tick();
  assert.deepEqual(f.registerArgs[0], ['/legacy/sw.js', { scope: '/legacy/', updateViaCache: 'none' }]);
  assert.equal(f.updates.length, 1);
  assert.deepEqual(f.posted, [{ type: 'warm' }]);
});

test('coming back to the app or getting the connection back checks again', async () => {
  const f = fakes();
  registerServiceWorker(f.nav, f.win);
  await tick();
  f.docListeners.visibilitychange();
  f.winListeners.online();
  assert.equal(f.updates.length, 3);
  assert.equal(f.posted.length, 3);
});

test('offline, nothing is posted to the worker', async () => {
  const f = fakes();
  f.nav.onLine = false;
  registerServiceWorker(f.nav, f.win);
  await tick();
  assert.equal(f.posted.length, 0);
});

test('no service worker support is fine', () => {
  registerServiceWorker({}, { document: {} });
});
