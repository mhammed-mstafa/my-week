// Which weeks are kept on the device: the current week, a few before it and a few after it.
// Pure functions over week maps, so they are easy to test.
import { prevKey, shiftWeek } from '../dates.js';

export const KEEP_BEFORE = 2;
export const KEEP_AFTER = 2;

// The weeks worth having offline, oldest first.
export function windowKeys(center, before = KEEP_BEFORE, after = KEEP_AFTER) {
  const keys = [];
  for (let n = -before; n <= after; n++) keys.push(shiftWeek(center, n));
  return keys;
}

// The same weeks plus the one before the oldest: a week shows its "start" values inherited from the week before it.
export const fetchKeys = (center, before = KEEP_BEFORE, after = KEEP_AFTER) => {
  const keys = windowKeys(center, before, after);
  return [prevKey(keys[0]), ...keys];
};

export function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// What to store: weeks inside the window, plus any week that still has edits waiting to be sent (never drop those).
// `previous` are weeks stored earlier, kept for keys the page no longer holds in memory; memory wins when both exist.
export function pickWeeks({ weeks, previous = {}, center, pendingKeys = [] }) {
  const keep = new Set([...fetchKeys(center), ...pendingKeys]);
  const out = {};
  for (const source of [previous, weeks]) {
    for (const [k, week] of Object.entries(source)) if (keep.has(k)) out[k] = week;
  }
  return out;
}
