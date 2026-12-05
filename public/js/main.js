// Connects the parts. The hooks below run later, once every part exists.
import { onNetworkResult, takeAuthNotice } from './api.js';
import { MESSAGES, TIMING } from './config.js';
import { fromKey, keyOf, todayKey, weekKeyOf } from './dates.js';
import { CONNECTION, createConnectivity } from './offline/connectivity.js';
import { createLocalDb, createIdbBackend } from './offline/localdb.js';
import { createPersister } from './offline/persist.js';
import { registerServiceWorker } from './offline/register.js';
import { chunk, fetchKeys } from './offline/window.js';
import { createSession } from './session.js';
import { createSound } from './sound.js';
import { createStore } from './store.js';
import { createSync } from './sync.js';
import { createAuth } from './ui/auth.js';
import { createBackup } from './ui/backup.js';
import { createBoot } from './ui/boot.js';
import { createConnectionIndicator } from './ui/connection.js';
import { createDaybook } from './ui/daybook.js';
import { initDialogs } from './ui/dialogs.js';
import { createEdit } from './ui/edit.js';
import { createGrid } from './ui/grid.js';
import { createNav } from './ui/nav.js';
import { createShare } from './ui/share.js';
import { flashSaved, renderBanner } from './ui/status.js';
import { createSummary } from './ui/summary.js';
import { initThemeSwitch } from './ui/theme.js';

initDialogs();
initThemeSwitch();

const sound = createSound();
// Browsers only start audio after a tap: unlock on the first one.
addEventListener('pointerdown', sound.unlock, { once: true, capture: true });
const soundToggle = document.querySelector('#soundToggle');
soundToggle.checked = sound.isEnabled();
soundToggle.addEventListener('change', () => {
  sound.setEnabled(soundToggle.checked);
  if (soundToggle.checked) sound.play('check');
});

// Offline support: the connection state comes from real requests, the notebook is kept on the device.
const connectionView = createConnectionIndicator();
const localdb = createLocalDb(createIdbBackend());
const connectivity = createConnectivity({
  onChange(state) {
    connectionView.render(state);
    sync.refreshStatus();
    if (state === CONNECTION.RECONNECTED) onReconnected();
  },
});
onNetworkResult(ok => connectivity.report(ok));
registerServiceWorker();

const expire = () => auth.lock(takeAuthNotice() || MESSAGES.SESSION_EXPIRED);
const store = createStore();
const sync = createSync(store, {
  onSaved: flashSaved,
  onStatus: renderBanner,
  onExpired: expire,
  onRemoteChange: () => renderWeek(false),
  isEditingItems: () => edit.isOpen() || grid.isBusy(),
  onPersist: () => persister.schedule(),
  isOffline: connectivity.isOffline,
});
const persister = createPersister({ db: localdb, store, sync });

const summary = createSummary(store);
const edit = createEdit({ store, sync, onClosed: () => renderWeek(false), onPushChanged: () => renderWeek(false) });
const grid = createGrid({ store, sync, summary, sound, edit, onItemsChanged: () => renderWeek(false) });
const share = createShare({ store });
const daybook = createDaybook({ store, sync, sound, onShareDay: index => share.openDay(index) });
const nav = createNav({ store, sync, onShow: renderWeek, onExpired: expire });
const session = createSession({
  store,
  sync,
  localdb,
  onReady(animate) {
    renderWeek(animate);
    persister.schedule();
    keepNearbyWeeks();
  },
});
const auth = createAuth({
  store,
  sync,
  session,
  onLocked() {
    persister.wipe();
    grid.clear();
    daybook.clear();
    summary.clear();
    edit.clear();
    edit.close();
    share.close();
    share.refresh();
  },
});
createBackup({ store, sync, edit, session, onReplaced: () => renderWeek(false) });

function renderWeek(animate) {
  nav.renderHeader();
  grid.render(animate);
  daybook.render();
  summary.render();
  share.refresh();
}

// Fetch the weeks around today (the server answers at most 4 keys at a time) so they are there offline.
async function keepNearbyWeeks() {
  for (const keys of chunk(fetchKeys(todayKey()), 4)) {
    try { await sync.loadWeeks(keys); } catch (_) { return; }
  }
  persister.schedule();
}

// Back online: send what was written offline, then pick up what changed elsewhere.
async function onReconnected() {
  if (!store.user) return;
  await sync.flush();
  await sync.resync(true);
  keepNearbyWeeks();
}
const OFFLINE_PROBE_MS = 15000;
const probe = () => { if (store.user && connectivity.isOffline()) sync.resync(true); };
setInterval(probe, OFFLINE_PROBE_MS);
addEventListener('online', probe);
addEventListener('offline', () => connectivity.report(false));

// The app can stay open for days on a phone. When the date changes, "today" moves;
// someone who was looking at the current week follows it into the new one.
let lastDay = keyOf(new Date());
function followClock() {
  const day = keyOf(new Date());
  if (day === lastDay) return;
  const wasThisWeek = store.cur === weekKeyOf(fromKey(lastDay));
  lastDay = day;
  if (!store.user) return;
  if (wasThisWeek && store.cur !== todayKey()) nav.goTo(todayKey());
  else renderWeek(false);
}
setInterval(followClock, TIMING.CLOCK_TICK_MS);

addEventListener('pagehide', sync.pushOnHide);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') return sync.pushOnHide();
  followClock();
  sync.resync();
});

localdb.load().then(persister.adopt);
createBoot({ store, session, lock: auth.lock, openFromDevice: session.startFromDevice })();
