// The one door to the production client's logic modules. Components import from here, never from '@legacy' directly.
export { adminAudit, adminDeleteUser, adminResetPassword, adminRevokeSessions, adminStats, adminUpdateUser, adminUser, adminUsers } from '@legacy/api.js';
export { deleteNotebook, exportNotebook, fetchSession, importNotebook, isPermanent, login, logout, onNetworkResult, register, takeAuthNotice } from '@legacy/api.js';
export { BREAK_DEFAULT_MIN, BREAK_STEP_MIN, CHECK_LABELS, DAYS, DAYS_SHORT, DAY_TYPES, LIMITS, MESSAGES, PERIODS, SESSION_DEFAULT_MIN, SESSION_STEP_MIN, SHARE, TIMING } from '@legacy/config.js';
export { addDays, fromKey, keyOf, prevKey, shiftWeek, todayKey, weekHijriText, weekKeyOf, weekRangeText } from '@legacy/dates.js';
export { MOON_RADIUS, moonPath } from '@legacy/moon.js';
export { editableItems, emptyNotebook, ensureWeek, itemsOf, createStore, startNotebook, weekOf } from '@legacy/store.js';
export { createSync } from '@legacy/sync.js';
export { createSound } from '@legacy/sound.js';
export { confetti } from '@legacy/ui/confetti.js';
export {
  activeDays, activeOnDay, allDaysOn, checkState, checksOf, dayOn, defaultItems, doneByDay, doneIn, elapsedDays, ensureChecks, isNotebook,
  newItem, nextCheck, periodOf, startValue, summarize, summarySubtitle, summaryTitle, todayIndexIn, toggleAllDays, toggleDay,
} from '@legacy/week.js';
