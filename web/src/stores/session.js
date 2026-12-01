// Who is signed in and what the screen should show: booting, a connection failure, the login form, or the notebook.
// The notebook data itself stays in the production store object (made reactive here), so the old sync logic runs unchanged.
import { defineStore } from 'pinia';
import { reactive, ref } from 'vue';
import * as legacy from '@/lib/legacy.js';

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
  const sync = legacy.createSync(notebook, { onSaved() {}, onStatus() {}, onExpired: () => lock(legacy.takeAuthNotice() || legacy.MESSAGES.SESSION_EXPIRED), onRemoteChange() {}, onPersist() {}, isEditingItems: () => false, isOffline: () => false });
  let running = false;

  function lock(message = '') {
    notebook.user = null;
    notebook.state = legacy.emptyNotebook();
    sync.clear();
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
    if (!notebook.user) return;
    try {
      await legacy.logout();
    } catch (_) {
      sync.schedulePush();
      return;
    }
    lock();
  }

  return { phase, failMessage, authError, notebook, boot, submit, signOut };
});
