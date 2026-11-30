// The notebook kept on this device, so the app opens and edits without a connection.
//
// One record for the signed-in account: the user, the nearby weeks, and the edits still waiting to be sent.
// The storage behind it is a small interface ({ get, set, del }, all async) with an IndexedDB version and an
// in-memory one for tests. Nothing here may throw: a device without storage just behaves like before.
export const DB_NAME = 'my-week-offline';
export const STORE_NAME = 'kv';
export const RECORD_KEY = 'notebook';
export const RECORD_VERSION = 1;

export function createMemoryBackend() {
  const data = new Map();
  return {
    get: async k => (data.has(k) ? JSON.parse(data.get(k)) : undefined),
    set: async (k, v) => { data.set(k, JSON.stringify(v)); },
    del: async k => { data.delete(k); },
  };
}

const wrap = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function createIdbBackend(idb = globalThis.indexedDB) {
  if (!idb) return null;
  let opened;
  const open = () => (opened ||= new Promise((resolve, reject) => {
    const request = idb.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opened = null; reject(request.error); };
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return wrap(fn(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)));
  };
  return {
    get: k => run('readonly', s => s.get(k)),
    set: (k, v) => run('readwrite', s => s.put(v, k)),
    del: k => run('readwrite', s => s.delete(k)),
  };
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// A record from disk is trusted for shape only: anything else is treated as "nothing saved".
export function validRecord(r) {
  return isObject(r) && r.v === RECORD_VERSION && isObject(r.user) && isObject(r.weeks) && isObject(r.pending);
}

export function createLocalDb(backend, now = () => Date.now()) {
  const safe = async (fn, fallback) => {
    if (!backend) return fallback;
    try { return await fn(); } catch (_) { return fallback; }
  };
  return {
    available: !!backend,
    load: () => safe(async () => {
      const record = await backend.get(RECORD_KEY);
      return validRecord(record) ? record : null;
    }, null),
    save: ({ user, weeks, pending }) => safe(async () => {
      await backend.set(RECORD_KEY, { v: RECORD_VERSION, user, weeks, pending, savedAt: now() });
      return true;
    }, false),
    clear: () => safe(async () => { await backend.del(RECORD_KEY); return true; }, false),
  };
}
