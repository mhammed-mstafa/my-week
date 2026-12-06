// Pure rules for the per-day section (notes, time log, work sessions): no DOM, no network.
//
// A day is stored in week.day['d0'..'d6'] as one object, saved as one unit (last edit wins per day):
//   t: chosen type ('' | 'notes' | 'log' | 'sessions')   n: notes text
//   l: time log rows [{ s: 'HH:MM', e: 'HH:MM', x: text }]
//   w: work sessions and breaks [{ k: 's' | 'b', m: minutes, d: 0 | 1 (session done) }]
// The three types live side by side, so switching a day's type never throws away what was written.
import { BREAK_DEFAULT_MIN, DAY_TYPES, DAYS_IN_WEEK, LIMITS, SESSION_DEFAULT_MIN } from './config.js';

export const dayId = i => 'd' + i;
export const isDayType = t => Object.prototype.hasOwnProperty.call(DAY_TYPES, t);

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const clampMin = m => Math.min(LIMITS.MAX_SESSION_MIN, Math.max(1, Math.round(Number(m)) || SESSION_DEFAULT_MIN));

// The stored day for reading (never mutates). Missing or malformed data reads as an empty day.
export function dayOf(week, index) {
  const raw = week && week.day && hasOwn(week.day, dayId(index)) ? week.day[dayId(index)] : null;
  const d = raw && typeof raw === 'object' ? raw : {};
  return {
    t: isDayType(d.t) ? d.t : '',
    n: typeof d.n === 'string' ? d.n : '',
    l: Array.isArray(d.l) ? d.l.filter(r => r && typeof r === 'object') : [],
    w: Array.isArray(d.w) ? d.w.filter(r => r && typeof r === 'object') : [],
  };
}

// The stored day, created if missing, for editing in place.
export function ensureDay(week, index) {
  week.day ||= {};
  const id = dayId(index), d = week.day[id];
  if (!d || typeof d !== 'object') week.day[id] = { t: '', n: '', l: [], w: [] };
  const day = week.day[id];
  if (typeof day.n !== 'string') day.n = '';
  if (!Array.isArray(day.l)) day.l = [];
  if (!Array.isArray(day.w)) day.w = [];
  if (!isDayType(day.t)) day.t = '';
  return day;
}

// Which day opens first: today when the week on screen is this week, otherwise the first day.
export const defaultDay = todayIdx => (todayIdx >= 0 && todayIdx < DAYS_IN_WEEK ? todayIdx : 0);

// A short line for the day chips: what the day holds (of its chosen type only), '' when empty.
// Counts read as Arabic prose, the same way the day section writes them: "٣ فترات", "١١ فترة".
export function daySummary(day) {
  if (day.t === 'notes') return day.n.trim() ? 'ملاحظات' : '';
  if (day.t === 'log') {
    const n = day.l.length;
    if (!n) return '';
    const t = n % 100;
    return n === 1 ? 'فترة واحدة' : n === 2 ? 'فترتان' : `${arNumber(n)} ${t >= 3 && t <= 10 ? 'فترات' : 'فترة'}`;
  }
  if (day.t === 'sessions') {
    const s = sessionStats(day.w);
    return s.total ? `${arNumber(s.done)} من ${arNumber(s.total)}` : '';
  }
  return '';
}

// ---- notes: plain text, with bullet and checkbox lines ----

export const BULLET = '• ', BOX = '☐ ', BOX_DONE = '☑ ';
const MARKS = [BULLET, BOX, BOX_DONE];

// The line the caret is on: [start, end) offsets of its text, without the newline.
export function lineBounds(text, caret) {
  const c = Math.max(0, Math.min(caret, text.length));
  const start = text.lastIndexOf('\n', c - 1) + 1;
  const next = text.indexOf('\n', c);
  return [start, next === -1 ? text.length : next];
}
const markOf = line => MARKS.find(m => line.startsWith(m)) || '';

// Puts a bullet / checkbox on the caret's line, or takes it off when the line already has that one.
export function toggleMark(text, caret, mark) {
  const [a, b] = lineBounds(text, caret), line = text.slice(a, b), had = markOf(line);
  const body = line.slice(had.length);
  // A ticked box counts as the box: pressing "box" on it clears it.
  const same = had === mark || (mark === BOX && had === BOX_DONE);
  const next = same ? body : mark + body;
  return { text: text.slice(0, a) + next + text.slice(b), caret: a + next.length };
}

// Ticks or unticks the checkbox on the caret's line. Null when the line has no checkbox.
export function toggleTick(text, caret) {
  const [a, b] = lineBounds(text, caret), line = text.slice(a, b), had = markOf(line);
  if (had !== BOX && had !== BOX_DONE) return null;
  const next = (had === BOX ? BOX_DONE : BOX) + line.slice(had.length);
  return { text: text.slice(0, a) + next + text.slice(b), caret: Math.min(caret, a + next.length) };
}

// Enter on a list line: the new line gets the same mark; Enter on an empty list line ends the list.
// Null when the line is not a list line (the browser's normal newline applies).
export function continueList(text, caret) {
  const [a, b] = lineBounds(text, caret), line = text.slice(a, b), had = markOf(line);
  if (!had || caret < a + had.length) return null;
  const fresh = had === BOX_DONE ? BOX : had;
  if (line.slice(had.length).trim() === '') {
    return { text: text.slice(0, a) + text.slice(b), caret: a };
  }
  const head = text.slice(0, caret), tail = text.slice(caret);
  return { text: head + '\n' + fresh + tail, caret: caret + 1 + fresh.length };
}

// ---- time log ----

export const isTime = v => typeof v === 'string' && TIME_RE.test(v);
export const toMinutes = v => (isTime(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : null);

// Why a row's times are not allowed, or null. Rules: the end is after the start, and a row starts at or after the
// end of the row before it. A blank time is "not set yet" and is never an error.
export function logError(rows, index) {
  const row = rows[index];
  const s = toMinutes(row.s), e = toMinutes(row.e);
  if (s !== null && e !== null && e <= s) return 'end';
  const prev = index > 0 ? toMinutes(rows[index - 1].e) : null;
  if (s !== null && prev !== null && s < prev) return 'start';
  const next = index < rows.length - 1 ? toMinutes(rows[index + 1].s) : null;
  if (e !== null && next !== null && e > next) return 'next';
  return null;
}
export const LOG_ERRORS = {
  end: 'وقت النهاية يجب أن يكون بعد البداية',
  start: 'لا يمكن أن تبدأ قبل نهاية الفترة السابقة',
  next: 'تتداخل مع الفترة التالية',
};

// Would setting row[field] = value break the rules? Returns the error key, or null.
export function checkLogEdit(rows, index, field, value) {
  const trial = rows.map((r, i) => (i === index ? { ...r, [field]: value } : r));
  return logError(trial, index);
}

// A new row starts where the last one ended.
export const newLogRow = rows => ({ s: rows.length ? rows[rows.length - 1].e || '' : '', e: '', x: '' });

// Minutes covered by rows with both times set.
export const logMinutes = rows =>
  rows.reduce((sum, r) => {
    const s = toMinutes(r.s), e = toMinutes(r.e);
    return s !== null && e !== null && e > s ? sum + (e - s) : sum;
  }, 0);

// 95 -> "1:35"
export const formatDuration = min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

// ---- words for a length of time ----
// The total of the day reads as words, not digits: "٣ ساعات و٥٠ دقيقة". The app's numbers are Arabic-Indic here
// because this line is prose, while the times themselves stay as the phone writes them (05:30 AM).
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export const arNumber = n => String(n).replace(/\d/g, d => AR_DIGITS[+d]);
// Arabic counts by the last two digits: 3–10 take the plural, 11 and up go back to the singular.
const count = (n, few, many) => { const t = n % 100; return t >= 3 && t <= 10 ? few : many; };
const hoursWords = n => (n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : `${arNumber(n)} ${count(n, 'ساعات', 'ساعة')}`);
const minutesWords = n => (n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : `${arNumber(n)} ${count(n, 'دقائق', 'دقيقة')}`);
// 230 -> "٣ ساعات و٥٠ دقيقة"; 46 -> "٤٦ دقيقة"; 300 -> "٥ ساعات"; 0 -> "٠ دقيقة"
export function durationWords(total) {
  const m = Math.max(0, Math.round(Number(total) || 0));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return minutesWords(r);
  const head = hoursWords(h);
  return r ? `${head} و${minutesWords(r)}` : head;
}
// The empty minutes between each period and the one before it (0 when they touch or overlap).
export function logGaps(rows) {
  return rows.slice(1).map((r, i) => {
    const end = toMinutes(rows[i].e), start = toMinutes(r.s);
    return end !== null && start !== null && start > end ? start - end : 0;
  });
}
// A note is one bullet per line; blank lines are not bullets.
export const noteLines = text => String(text == null ? '' : text).split('\n').map(line => line.trim()).filter(Boolean);

// ---- work sessions ----

export const isSession = r => r.k !== 'b';
export const newSession = m => ({ k: 's', m: clampMin(m), d: 0 });
export const newBreak = (m = BREAK_DEFAULT_MIN) => ({ k: 'b', m: clampMin(m), d: 0 });

export function sessionStats(list) {
  const sessions = list.filter(isSession);
  const done = sessions.filter(r => r.d === 1);
  return { total: sessions.length, done: done.length, minutes: done.reduce((sum, r) => sum + r.m, 0) };
}

// Consecutive sessions form a set; a break closes the set and stands between sets. Every item keeps its list index.
// Breaks in a row, or at the ends, are kept as they are.
export function groupSessions(list) {
  const out = [];
  let set = null;
  list.forEach((r, index) => {
    const item = { ...r, index };
    if (isSession(r)) {
      if (!set) { set = { type: 'set', items: [] }; out.push(set); }
      set.items.push(item);
    } else {
      set = null;
      out.push({ type: 'break', item });
    }
  });
  return out;
}

// Mark a session done / not done. Breaks cannot be ticked.
export const toggleSession = (list, index) => {
  const r = list[index];
  if (!r || !isSession(r)) return false;
  r.d = r.d === 1 ? 0 : 1;
  return true;
};

// Adds to the end; false when the list is full.
export function addToList(list, item) {
  if (list.length >= LIMITS.MAX_SESSIONS) return false;
  list.push(item);
  return true;
}

export const parseMinutes = v => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= LIMITS.MAX_SESSION_MIN ? n : null;
};
