// Writes the notebook to the device a moment after it changes. Several changes in a row become one write.
import { todayKey } from '../dates.js';
import { pickWeeks } from './window.js';

export function createPersister({
  db, store, sync, delay = 250, today = todayKey,
  setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  let timer = null;
  let previous = {}; // weeks already on the device, kept for weeks the page has dropped from memory
  let writing = Promise.resolve();
  let stopped = false;

  const dirtyKeys = pending => [...new Set([...Object.keys(pending.dirty), ...pending.itemWeeks])];

  async function write() {
    timer = null;
    if (stopped || !store.user) return;
    const pending = sync.exportPending();
    if (!pending) return schedule(); // a save is on its way: wait until it is settled, so nothing pending is lost
    const weeks = pickWeeks({ weeks: store.state.weeks, previous, center: today(), pendingKeys: dirtyKeys(pending) });
    const ok = await db.save({ user: store.user, weeks, pending });
    if (ok) previous = weeks;
  }

  function schedule() {
    if (stopped) return;
    clearTimer(timer);
    timer = setTimer(() => { writing = writing.then(write); }, delay);
  }

  // Remember what is already stored, so the nearby weeks survive until they are fetched again.
  async function adopt(record) {
    previous = record ? record.weeks : {};
  }

  // Signing out: nothing of this account may stay on the device.
  async function wipe() {
    clearTimer(timer);
    timer = null;
    previous = {};
    stopped = true;
    await writing;
    await db.clear();
    stopped = false;
  }

  // For tests and for leaving the page: write now.
  async function flushNow() {
    clearTimer(timer);
    timer = null;
    writing = writing.then(write);
    await writing;
  }

  return { schedule, adopt, wipe, flushNow };
}
