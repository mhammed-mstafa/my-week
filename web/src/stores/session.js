// Who is signed in and what the screen should show: booting, a connection failure, the login form, or the notebook.
// The notebook data itself stays in the production store object (made reactive here), so the old sync logic runs unchanged.
import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { ask, dismissAsk, say } from '@/lib/dialogs.js';
import * as legacy from '@/lib/legacy.js';
import { CONNECTION, chunk, connection, createOnline, createPersister, fetchKeys, localdb, registerV2Worker } from '@/lib/offline.js';

const LEGACY_KEY = 'my-week:v1';
const LEGACY_OFFERED_KEY = 'my-week:legacy-offered';
// Storage can throw (private mode, blocked site data): the app must work without it.
const storage = {
  get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} },
  del: k => { try { localStorage.removeItem(k); } catch (_) {} },
};
function legacyNotebook() {
  try {
    const parsed = JSON.parse(storage.get(LEGACY_KEY));
    return legacy.isNotebook(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

const BANNERS = {
  saveFailed: 'تعذّر الحفظ على الخادم. سنعيد المحاولة تلقائيًا — لا تغلق الصفحة قبل ظهور «تم الحفظ».',
  limitHit: 'رُفض آخر تعديل لأنه تجاوز الحدود المسموحة.',
  loadFailed: 'تعذّر تحميل هذا الأسبوع، تحقق من الإنترنت وحاول مرة أخرى.',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

export const formError = ({ registering, name, email, password }) => {
  if (registering && !name) return 'اكتب اسمك';
  if (!(email.length <= legacy.LIMITS.MAX_EMAIL && EMAIL_RE.test(email))) return 'اكتب إيميلًا صحيحًا';
  if (!password) return 'اكتب كلمة المرور';
  if (registering && password.length < legacy.LIMITS.PASSWORD_MIN) return 'كلمة المرور ٨ أحرف على الأقل';
  return '';
};

export const useSession = defineStore('session', () => {
  const phase = ref('booting'); // booting | failed | locked | ready
  const failMessage = ref('');
  const authError = ref('');
  const notebook = reactive(legacy.createStore());
  // Screen state the old code kept in the DOM.
  const savedOn = ref(false);
  const savedNote = ref('');
  const status = ref({});
  const editOpen = ref(false);
  const animateRows = ref(false);
  const rowsKey = ref(0);
  const tick = ref(0); // bumped each minute and on resume: "today" and elapsed days depend on the clock
  let savedTimer = 0;

  function hideSaved() {
    clearTimeout(savedTimer);
    savedOn.value = false;
    savedNote.value = '';
  }
  function flashSaved() {
    savedOn.value = true;
    savedNote.value = 'تم الحفظ';
    clearTimeout(savedTimer);
    savedTimer = setTimeout(hideSaved, legacy.TIMING.SAVED_FLASH_MS);
  }
  const bannerText = computed(() => {
    const st = status.value;
    if (st.saveFailed) return BANNERS.saveFailed;
    if (st.limitHit) return BANNERS.limitHit;
    if (st.loadFailed) return BANNERS.loadFailed;
    return '';
  });

  const online = createOnline(state => {
    sync.refreshStatus();
    if (state === CONNECTION.RECONNECTED) onReconnected();
  });
  const persister = createPersister({ db: localdb, store: notebook, sync: { exportPending: () => sync.exportPending() } });
  const sync = legacy.createSync(notebook, {
    onSaved: flashSaved,
    onStatus(st) {
      if (st.saveFailed) hideSaved();
      status.value = { ...st };
    },
    onExpired: () => lock(legacy.takeAuthNotice() || legacy.MESSAGES.SESSION_EXPIRED),
    onRemoteChange: () => { animateRows.value = false; },
    onPersist: () => persister.schedule(),
    isEditingItems: () => editOpen.value,
    isOffline: online.isOffline,
  });
  let running = false;

  const summaryData = computed(() => {
    tick.value; // eslint-disable-line no-unused-expressions
    const items = legacy.itemsOf(notebook);
    const week = legacy.weekOf(notebook, notebook.cur);
    const elapsed = legacy.elapsedDays(notebook.cur);
    return { items, week, elapsed, ...legacy.summarize(items, week, elapsed) };
  });

  function showWeek(animate) {
    animateRows.value = animate;
    if (animate) rowsKey.value++;
  }

  // A click while a fetch is in flight supersedes it.
  async function goTo(key) {
    const seq = ++notebook.navSeq, epoch = sync.epoch();
    notebook.target = key;
    let error;
    try {
      await sync.loadWeeks([key, legacy.prevKey(key)]);
    } catch (e) {
      error = e;
    }
    const latest = seq === notebook.navSeq;
    if (epoch !== sync.epoch()) {
      if (latest) notebook.target = notebook.cur;
      return;
    }
    if (error) {
      if (error.status === 401) return lock(legacy.takeAuthNotice() || legacy.MESSAGES.SESSION_EXPIRED);
      if (latest) {
        notebook.target = notebook.cur;
        sync.setLoadFailed(true);
      }
      return;
    }
    if (!latest) return;
    sync.setLoadFailed(false);
    notebook.cur = key;
    showWeek(true);
  }

  function step(direction) {
    const key = legacy.shiftWeek(notebook.target, direction);
    goTo(key);
    const ahead = legacy.shiftWeek(key, direction);
    sync.loadWeeks([ahead, legacy.prevKey(ahead)]).catch(() => {});
  }

  function lock(message = '') {
    notebook.user = null;
    notebook.state = legacy.emptyNotebook();
    sync.clear();
    persister.wipe();
    editOpen.value = false;
    dismissAsk(false);
    hideSaved();
    status.value = {};
    authError.value = message;
    phase.value = 'locked';
  }

  async function load(weekKey) {
    const keys = [weekKey, legacy.prevKey(weekKey)];
    const session = await legacy.fetchSession(keys);
    sync.adoptSession(keys);
    notebook.user = session.user;
    notebook.state = { weeks: session.weeks };
    return session;
  }

  async function start() {
    const thisWeek = legacy.todayKey();
    const session = await load(thisWeek);
    if (!session.items) {
      if (await uploadLegacyNotebook()) {
        await load(thisWeek);
      } else {
        const items = legacy.defaultItems();
        legacy.startNotebook(notebook, [thisWeek, legacy.prevKey(thisWeek)], items);
        sync.markBaseDirty(items);
      }
    }
    notebook.cur = notebook.target = thisWeek;
    sync.setLoadFailed(false);
    showWeek(true);
    phase.value = 'ready';
    persister.schedule();
    keepNearbyWeeks();
  }

  // First sign-in: offer, once per device, the notebook that lived here before accounts existed.
  async function uploadLegacyNotebook() {
    const old = storage.get(LEGACY_OFFERED_KEY) ? null : legacyNotebook();
    if (!old) return false;
    storage.set(LEGACY_OFFERED_KEY, '1');
    if (!await ask('وجدنا بيانات محفوظة على هذا الجهاز. هل ترفعها إلى حسابك؟', 'رفع البيانات')) return false;
    try {
      await legacy.importNotebook(old);
    } catch (_) {
      await say('تعذّر رفع البيانات القديمة، سنبدأ بدفتر جديد.');
      return false;
    }
    storage.del(LEGACY_KEY);
    return true;
  }

  // No connection at start-up: open the notebook kept on this device, edits still waiting to be sent included.
  async function startFromDevice() {
    const record = await localdb.load();
    const thisWeek = legacy.todayKey();
    if (!record || !record.weeks[thisWeek]) return false;
    sync.adoptSession([]); // every week is refreshed (and merged with pending edits) once online
    notebook.user = record.user;
    notebook.state = { weeks: record.weeks };
    sync.restorePending(record.pending);
    notebook.cur = notebook.target = thisWeek;
    sync.setLoadFailed(false);
    showWeek(true);
    phase.value = 'ready';
    return true;
  }

  // Fetch the weeks around today (the server answers at most 4 keys at a time) so they are there offline.
  async function keepNearbyWeeks() {
    for (const keys of chunk(fetchKeys(legacy.todayKey()), 4)) {
      try { await sync.loadWeeks(keys); } catch (_) { return; }
    }
    persister.schedule();
  }

  // Back online: send what was written offline, then pick up what changed elsewhere.
  async function onReconnected() {
    if (!notebook.user) return;
    await sync.flush();
    await sync.resync(true);
    keepNearbyWeeks();
  }

  // Wires the page-level listeners once: connection reports, the 15 s offline probe, the clock and leaving the page.
  let initialised = false;
  function init() {
    if (initialised) return;
    initialised = true;
    legacy.onNetworkResult(ok => online.report(ok));
    registerV2Worker();
    localdb.load().then(record => persister.adopt(record));
    const probe = () => { if (notebook.user && online.isOffline()) sync.resync(true); };
    setInterval(probe, 15000);
    addEventListener('online', probe);
    addEventListener('offline', () => online.report(false));
    // The app can stay open for days. When the date changes "today" moves; someone on the current week follows it.
    let lastDay = legacy.keyOf(new Date());
    const followClock = () => {
      const day = legacy.keyOf(new Date());
      tick.value++;
      if (day === lastDay) return;
      const wasThisWeek = notebook.cur === legacy.weekKeyOf(legacy.fromKey(lastDay));
      lastDay = day;
      if (!notebook.user) return;
      if (wasThisWeek && notebook.cur !== legacy.todayKey()) goTo(legacy.todayKey());
    };
    setInterval(followClock, legacy.TIMING.CLOCK_TICK_MS);
    addEventListener('pagehide', sync.pushOnHide);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') return sync.pushOnHide();
      followClock();
      sync.resync();
    });
  }

  // Same rules as production: the form shows only on a real 401/4xx; a network failure retries, then offers a retry button.
  async function boot() {
    if (running) return;
    running = true;
    phase.value = 'booting';
    failMessage.value = '';
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          return await start();
        } catch (e) {
          if (legacy.isPermanent(e) || notebook.user) return lock(e.status === 401 && e.code !== 'disabled' ? '' : e.message);
          if (attempt >= legacy.TIMING.BOOT_RETRY_MS.length) {
            if (await startFromDevice()) return; // can't reach the server: open what this device kept
            failMessage.value = e.message;
            return (phase.value = 'failed');
          }
          await sleep(legacy.TIMING.BOOT_RETRY_MS[attempt]);
        }
      }
    } finally {
      running = false;
    }
  }

  async function submit({ registering, name, email, password }) {
    const invalid = formError({ registering, name, email, password });
    if (invalid) return (authError.value = invalid);
    authError.value = '';
    try {
      await (registering ? legacy.register(name, email, password) : legacy.login(email, password));
      await start();
    } catch (e) {
      if (notebook.user) lock(e.message);
      else authError.value = e.message;
    }
  }

  async function signOut() {
    await sync.flush();
    if (!notebook.user) return; // the final push found the session expired
    if (sync.hasDirty() && !await ask('لديك تعديلات غير محفوظة. تسجيل الخروج وفقدانها؟', 'خروج دون حفظ', true)) {
      sync.schedulePush();
      return;
    }
    if (!notebook.user) return;
    try {
      await legacy.logout();
    } catch (_) {
      sync.schedulePush();
      return say('تعذّر تسجيل الخروج، تحقق من الإنترنت وحاول مرة أخرى. ما زلت مسجّلًا الدخول.');
    }
    lock();
  }

  return {
    phase, failMessage, authError, notebook, sync, init, boot, submit, signOut, load, lock,
    savedOn, savedNote, bannerText, editOpen, animateRows, rowsKey, tick, summaryData, showWeek, goTo, step,
  };
});
