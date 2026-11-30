// The offline pieces that have no DOM: connection state, which weeks are kept, the device record, the pending queue.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { CONNECTION, createConnectivity } from '../../public/js/offline/connectivity.js';
import { createLocalDb, createMemoryBackend, RECORD_VERSION } from '../../public/js/offline/localdb.js';
import { createPersister } from '../../public/js/offline/persist.js';
import { chunk, fetchKeys, pickWeeks, windowKeys } from '../../public/js/offline/window.js';
import { createSync } from '../../public/js/sync.js';

const WEEK = '2026-10-24';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

// ---- connectivity ----

function fakeTimers() {
  const timers = [];
  return {
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length - 1; },
    clearTimer: id => { if (timers[id]) timers[id].fn = null; },
    fire: () => timers.forEach(t => { const fn = t.fn; t.fn = null; if (fn) fn(); }),
    timers,
  };
}

test('offline stays until the server answers; "connected" shows briefly, then goes away', () => {
  const t = fakeTimers(), seen = [];
  const c = createConnectivity({ onChange: s => seen.push(s), setTimer: t.setTimer, clearTimer: t.clearTimer });
  c.report(true);
  assert.deepEqual(seen, [], 'answers while online change nothing');
  c.report(false);
  c.report(false);
  assert.equal(c.isOffline(), true);
  t.fire();
  assert.equal(c.state(), CONNECTION.OFFLINE, 'time alone never ends the offline state');
  c.report(true);
  assert.equal(c.state(), CONNECTION.RECONNECTED);
  assert.equal(t.timers.at(-1).ms, 2500);
  t.fire();
  assert.deepEqual(seen, ['offline', 'reconnected', 'online']);
});

test('dropping again while "connected" is showing goes straight back to offline', () => {
  const t = fakeTimers(), seen = [];
  const c = createConnectivity({ onChange: s => seen.push(s), setTimer: t.setTimer, clearTimer: t.clearTimer });
  c.report(false);
  c.report(true);
  c.report(false);
  t.fire();
  assert.equal(c.state(), CONNECTION.OFFLINE);
  assert.deepEqual(seen, ['offline', 'reconnected', 'offline']);
});

// ---- which weeks are kept ----

test('the window is the current week, two before and two after', () => {
  assert.deepEqual(windowKeys(WEEK), ['2026-10-10', '2026-10-17', '2026-10-24', '2026-10-31', '2026-11-07']);
  assert.deepEqual(fetchKeys(WEEK)[0], '2026-10-03', 'the oldest week also needs the one before it');
  assert.equal(fetchKeys(WEEK).length, 6);
});

test('weeks are fetched in groups the server accepts', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5, 6], 4), [[1, 2, 3, 4], [5, 6]]);
  assert.deepEqual(chunk([], 4), []);
});

test('pickWeeks keeps the window and weeks with pending edits, drops the rest, memory wins over stored', () => {
  const far = '2025-01-04';
  const weeks = { [WEEK]: { v: 'memory' }, [far]: { v: 'far, with edits' }, '2024-01-06': { v: 'old' } };
  const previous = { [WEEK]: { v: 'stored' }, '2026-10-31': { v: 'stored next' } };
  const out = pickWeeks({ weeks, previous, center: WEEK, pendingKeys: [far] });
  assert.deepEqual(Object.keys(out).sort(), [far, WEEK, '2026-10-31'].sort());
  assert.equal(out[WEEK].v, 'memory');
  assert.equal(out['2026-10-31'].v, 'stored next');
});

// ---- the record on the device ----

test('the device record round-trips and anything malformed counts as empty', async () => {
  const backend = createMemoryBackend();
  const db = createLocalDb(backend, () => 42);
  assert.equal(await db.load(), null);
  assert.equal(await db.save({ user: { name: 'n' }, weeks: { [WEEK]: { checks: {} } }, pending: { base: null, itemWeeks: [], dirty: {} } }), true);
  const record = await db.load();
  assert.equal(record.v, RECORD_VERSION);
  assert.equal(record.savedAt, 42);
  assert.deepEqual(record.weeks[WEEK], { checks: {} });
  await backend.set('notebook', { v: 999, user: {}, weeks: {}, pending: {} });
  assert.equal(await db.load(), null, 'unknown version');
  await backend.set('notebook', 'garbage');
  assert.equal(await db.load(), null);
  await db.clear();
  assert.equal(await db.load(), null);
});

test('storage that throws, or is missing, never throws out of the db', async () => {
  const broken = { get: async () => { throw new Error('x'); }, set: async () => { throw new Error('x'); }, del: async () => { throw new Error('x'); } };
  for (const backend of [broken, null]) {
    const db = createLocalDb(backend);
    assert.equal(await db.load(), null);
    assert.equal(await db.save({ user: {}, weeks: {}, pending: {} }), false);
    assert.equal(await db.clear(), false);
  }
  assert.equal(createLocalDb(null).available, false);
});

// ---- the pending queue in sync ----

const realFetch = globalThis.fetch;
let requests, respond;
beforeEach(() => {
  requests = [];
  respond = () => json({ ok: true });
  globalThis.fetch = async (url, init = {}) => {
    const request = { url, method: init.method, body: init.body && JSON.parse(init.body) };
    requests.push(request);
    return respond(request);
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

function setup(extraHooks = {}) {
  const store = {
    user: { name: 'n' },
    state: { weeks: { [WEEK]: { checks: {}, start: {}, end: {}, items: [{ id: 'a' }], own: true } } },
    cur: WEEK, target: WEEK, navSeq: 0,
  };
  const events = { statuses: [], persists: 0 };
  const sync = createSync(store, {
    onSaved() {}, onExpired() {}, onRemoteChange() {}, isEditingItems: () => false,
    onStatus: s => events.statuses.push({ ...s }),
    onPersist: () => { events.persists++; },
    ...extraHooks,
  });
  return { store, sync, events };
}

test('pending edits export as plain data and restore into a fresh session, then get sent', async () => {
  const first = setup();
  first.store.state.weeks[WEEK].checks.a = 1;
  first.sync.markDirty(WEEK, 'checks', 'a');
  first.sync.markItemsDirty(WEEK);
  const saved = JSON.parse(JSON.stringify(first.sync.exportPending()));
  assert.deepEqual(saved.dirty[WEEK].checks, ['a']);
  assert.deepEqual(saved.itemWeeks, [WEEK]);
  assert.ok(first.events.persists >= 2, 'every edit asks for a write to the device');
  first.sync.clear();

  const second = setup();
  second.store.state.weeks[WEEK].checks.a = 1;
  second.sync.restorePending(saved);
  assert.equal(second.sync.hasDirty(), true);
  await second.sync.flush();
  const sent = requests.filter(r => r.method === 'PUT').map(r => r.body);
  assert.ok(sent.some(b => b.weeks[WEEK].checks.a === 1), 'the check made earlier is sent');
  assert.equal(second.sync.hasDirty(), false);
  second.sync.clear();
});

test('restorePending ignores anything of the wrong shape', () => {
  const { sync } = setup();
  for (const junk of [null, 'x', 5, { dirty: 'x' }, { dirty: { [WEEK]: { checks: 'a', nope: ['z'] } } }, { dirty: { [WEEK]: { checks: [1, {}] } } }, { base: 'x', itemWeeks: [1] }]) {
    sync.restorePending(junk);
    assert.equal(sync.hasDirty(), false);
  }
  sync.clear();
});

test('exportPending waits while a save is on its way, so queued edits are never recorded as gone', async () => {
  const { store, sync } = setup();
  let release;
  respond = () => new Promise(resolve => { release = () => resolve(json({ ok: true })); });
  store.state.weeks[WEEK].end.a = 'x';
  sync.markDirty(WEEK, 'end', 'a');
  const pushing = sync.push();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(sync.exportPending(), null);
  release();
  await pushing;
  assert.deepEqual(sync.exportPending(), { base: null, itemWeeks: [], dirty: {} });
  sync.clear();
});

test('offline: a failed save is not shown as an error, stays queued, and goes out when the server answers again', async () => {
  let offline = true;
  const { store, sync, events } = setup({ isOffline: () => offline });
  respond = () => { if (offline) throw new TypeError('network'); return json({ ok: true }); };
  store.state.weeks[WEEK].end.a = 'typed offline';
  sync.markDirty(WEEK, 'end', 'a');
  await sync.flush();
  assert.equal(events.statuses.at(-1).saveFailed, false, 'no red banner while offline');
  assert.equal(sync.hasDirty(), true, 'the edit is still queued');
  offline = false;
  sync.refreshStatus();
  assert.equal(events.statuses.at(-1).saveFailed, true, 'the failure shows again if it is still failing once online');
  respond = () => json({ ok: true });
  await sync.flush();
  assert.equal(sync.hasDirty(), false);
  assert.equal(requests.at(-1).body.weeks[WEEK].end.a, 'typed offline');
  sync.clear();
});

test('last edit wins per field: coming back online keeps the offline value over the server copy, other fields follow the server', async () => {
  const { store, sync } = setup();
  store.state.weeks[WEEK].end.mine = 'offline text';
  sync.markDirty(WEEK, 'end', 'mine');
  respond = () => { throw new TypeError('network'); };
  await sync.flush();
  respond = r => (r.url.includes('/session')
    ? json({ user: { name: 'n' }, items: [], weeks: { [WEEK]: { checks: { b: 2 }, start: {}, end: { mine: 'server text', theirs: 'other device' }, items: [{ id: 'a' }], own: true } } })
    : json({ ok: true }));
  await sync.resync(true);
  const week = store.state.weeks[WEEK];
  assert.equal(week.end.mine, 'offline text');
  assert.equal(week.end.theirs, 'other device');
  assert.equal(week.checks.b, 2);
  await sync.flush();
  assert.equal(requests.filter(r => r.method === 'PUT').at(-1).body.weeks[WEEK].end.mine, 'offline text');
  sync.clear();
});

test('offline, weeks kept on the device count as loaded; weeks that are not kept still fail', async () => {
  const { store, sync } = setup({ isOffline: () => true });
  respond = () => { throw new TypeError('network'); };
  await sync.loadWeeks([WEEK]);
  assert.equal(requests.length, 0, 'no request for a week that is already here');
  await assert.rejects(sync.loadWeeks(['2026-11-07']));
  sync.clear();
});

test('resync can be forced past the minimum gap', async () => {
  const { sync } = setup();
  sync.adoptSession([WEEK]);
  respond = () => json({ user: {}, items: [], weeks: {} });
  await sync.resync();
  assert.equal(requests.length, 0);
  await sync.resync(true);
  assert.equal(requests.length, 1);
  sync.clear();
});

// ---- the persister ----

test('the persister writes pending edits with the nearby weeks, waits for a save in flight, and wipes on sign-out', async () => {
  const backend = createMemoryBackend();
  const db = createLocalDb(backend);
  const { store, sync } = setup();
  store.state.weeks['2020-01-04'] = { checks: {}, start: {}, end: {} }; // far from today: not kept
  const t = fakeTimers();
  const persister = createPersister({ db, store, sync, today: () => WEEK, setTimer: t.setTimer, clearTimer: t.clearTimer });
  store.state.weeks[WEEK].end.a = 'x';
  sync.markDirty(WEEK, 'end', 'a');
  persister.schedule();
  persister.schedule();
  assert.equal(t.timers.filter(x => x.fn).length, 1, 'rapid changes become one write');
  await persister.flushNow();
  const record = await db.load();
  assert.deepEqual(record.pending.dirty[WEEK].end, ['a']);
  assert.ok(record.weeks[WEEK]);
  assert.equal(record.weeks['2020-01-04'], undefined);
  await persister.wipe();
  assert.equal(await db.load(), null);
  sync.clear();
});
