// The one door to the production client's logic modules. Components import from here, never from '@legacy' directly.
export { fetchSession, login, logout, register, isPermanent, onNetworkResult, takeAuthNotice } from '@legacy/api.js';
export { LIMITS, MESSAGES, TIMING } from '@legacy/config.js';
export { prevKey, todayKey } from '@legacy/dates.js';
export { createStore, emptyNotebook, startNotebook } from '@legacy/store.js';
export { createSync } from '@legacy/sync.js';
export { defaultItems } from '@legacy/week.js';
