// Who is signed in and what the screen should show: booting, a connection failure, the login form, or the notebook.
// The notebook data itself stays in the production store object (made reactive here), so the old sync logic runs unchanged.
import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { ask, dismissAsk, say } from '@/lib/dialogs.js';
import * as legacy from '@/lib/legacy.js';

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

  const sync = legacy.createSync(notebook, {
    onSaved: flashSaved,
    onStatus(st) {
      if (st.saveFailed) hideSaved();
      status.value = { ...st };
    },
    onExpired: () => lock(legacy.takeAuthNotice() || legacy.MESSAGES.SESSION_EXPIRED),
    onRemoteChange: () => { animateRows.value = false; },
    onPersist() {},
    isEditingItems: () => editOpen.value,
    isOffline: () => false,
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
      const items = legacy.defaultItems();
      legacy.startNotebook(notebook, [thisWeek, legacy.prevKey(thisWeek)], items);
      sync.markBaseDirty(items);
    }
    notebook.cur = notebook.target = thisWeek;
    sync.setLoadFailed(false);
    showWeek(true);
    phase.value = 'ready';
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
    phase, failMessage, authError, notebook, sync, boot, submit, signOut, load, lock,
    savedOn, savedNote, bannerText, editOpen, animateRows, rowsKey, tick, summaryData, showWeek, goTo, step,
  };
});
