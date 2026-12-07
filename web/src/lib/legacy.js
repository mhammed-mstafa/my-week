// The one door to the production client's logic modules. Components import from here, never from '@legacy' directly.
export { adminAudit, adminDeleteUser, adminResetPassword, adminRevokeSessions, adminStats, adminUpdateUser, adminUser, adminUsers } from '@legacy/api.js';
export { deleteNotebook, exportNotebook, fetchSession, importNotebook, isPermanent, login, logout, onNetworkResult, register, takeAuthNotice } from '@legacy/api.js';
export { BREAK_DEFAULT_MIN, BREAK_STEP_MIN, CHECK_LABELS, DAYS, DAYS_SHORT, DAY_TYPES, DEFAULT_PERIOD, LIMITS, MESSAGES, PERIODS, SESSION_DEFAULT_MIN, SESSION_STEP_MIN, SHARE, TIMING } from '@legacy/config.js';
export { addDays, fromKey, keyOf, prevKey, shiftWeek, todayKey, weekHijriText, weekKeyOf, weekRangeText } from '@legacy/dates.js';
export { MOON_RADIUS, moonPath } from '@legacy/moon.js';
export { editableItems, emptyNotebook, ensureWeek, goalMinutes, itemsOf, createStore, startNotebook, weekOf } from '@legacy/store.js';
export { pushGetSettings, pushPutSettings, pushSubscribe, pushTest, pushUnsubscribe, pushVapidKey } from '@legacy/api.js';
export { createSync } from '@legacy/sync.js';
export { createSound } from '@legacy/sound.js';
export { confetti } from '@legacy/ui/confetti.js';
export {
  activeDays, activeOnDay, allDaysOn, checkState, checksOf, dayOn, daysSummary, defaultItems, doneByDay, doneIn, dropTarget, elapsedDays,
  ensureChecks, isNotebook, moveItem, newItem, nextCheck, periodOf, placeInPeriod, startValue, summarize, summarySubtitle, summaryTitle,
  todayIndexIn, toggleAllDays, toggleDay,
} from '@legacy/week.js';
export {
  BOX, BULLET, LOG_ERRORS, addToList, checkLogEdit, continueList, dayId, dayOf, daySummary, defaultDay, durationWords, ensureDay,
  formatDuration, groupSessions, isDayType, logGaps, logMinutes, newBreak, newLogRow, newSession, noteLines, parseMinutes,
  sessionStats, toMinutes, toggleMark, toggleSession, toggleTick,
} from '@legacy/day.js';
export { buildShareModel, chooseSize, shareAlt, shareFileName } from '@legacy/share.js';
export { DEFAULT_SECTIONS, buildDayModel, chooseDaySize, dayShareAlt, dayShareFileName } from '@legacy/shareDay.js';
export { loadShareFonts } from '@legacy/ui/shareDraw.js';
export { drawShare } from '@legacy/ui/shareCanvas.js';
export { dayMeasure, drawShareDay } from '@legacy/ui/shareDayCanvas.js';
// The day section's plain digit formatter; the admin dashboard has its own `num`, so it gets its own name here.
export { num as dayNum } from '@legacy/day.js';
export { ACTION_LABELS, actionLabel, ago, barHeights, barReadout, dateText, dateTimeText, indexAt, monthDay, num, percent } from '@legacy/admin/format.js';
export { FILTERS, TABS, buildHash, parseHash } from '@legacy/admin/route.js';
