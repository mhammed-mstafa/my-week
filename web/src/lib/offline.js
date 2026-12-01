// Offline support for /v2: connection state from real requests, the notebook kept on the device, the /v2 service worker.
import { reactive } from 'vue';
import { CONNECTION, createConnectivity } from '@legacy/offline/connectivity.js';
import { createIdbBackend, createLocalDb } from '@legacy/offline/localdb.js';
import { createPersister } from '@legacy/offline/persist.js';
import { registerServiceWorker } from '@legacy/offline/register.js';
import { chunk, fetchKeys } from '@legacy/offline/window.js';

export { CONNECTION, chunk, fetchKeys, createPersister };
export const connection = reactive({ state: CONNECTION.ONLINE });
const rawDb = createLocalDb(createIdbBackend());
// The notebook is a Vue proxy, which IndexedDB can't clone: store a plain copy.
export const localdb = { ...rawDb, save: record => rawDb.save(JSON.parse(JSON.stringify(record))) };

export function createOnline(onChange) {
  return createConnectivity({
    onChange(state) {
      connection.state = state;
      onChange(state);
    },
  });
}

// registerServiceWorker() registers '/sw.js'; the Vue app registers its own worker, scoped to /v2/.
export function registerV2Worker() {
  const sw = typeof navigator !== 'undefined' && navigator.serviceWorker;
  if (!sw) return;
  const nav = {
    serviceWorker: {
      register: (_url, options) => sw.register('/v2/sw.js', { ...options, scope: '/v2/' }),
      addEventListener: (...args) => sw.addEventListener(...args),
      get ready() { return sw.ready; },
      get controller() { return sw.controller; },
    },
    get onLine() { return navigator.onLine; },
  };
  registerServiceWorker(nav);
}
