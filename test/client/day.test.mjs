import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import {
  BOX, BOX_DONE, BULLET, addToList, checkLogEdit, continueList, dayOf, daySummary, defaultDay, durationWords, ensureDay, formatDuration,
  logGaps, noteLines,
  groupSessions, logError, logMinutes, newBreak, newLogRow, newSession, parseMinutes, sessionStats, toggleMark, toggleSession, toggleTick,
} from '../../public/js/day.js';
import { LIMITS } from '../../public/js/config.js';
import { emptyWeek } from '../../public/js/week.js';

const require = createRequire(import.meta.url);
const { cleanDay, cleanWeek, weekFieldPaths } = require('../../server/validate.js');

test('a week without day data (saved before the section existed) reads as empty days', () => {
  assert.deepEqual(dayOf({ checks: {}, start: {}, end: {} }, 2), { t: '', n: '', l: [], w: [] });
  assert.deepEqual(dayOf(null, 0), { t: '', n: '', l: [], w: [] });
  assert.equal(dayOf({ day: { d1: 'junk' } }, 1).t, '');
  assert.equal(dayOf({ day: { d1: { t: 'nope', n: 5, l: 'x', w: null } } }, 1).n, '');
});

test('ensureDay creates the day in place, and switching type keeps the other types content', () => {
  const w = emptyWeek();
  const d = ensureDay(w, 3);
  d.n = 'ملاحظة';
  d.t = 'notes';
  d.t = 'sessions';
  d.w.push(newSession(25));
  assert.equal(w.day.d3.n, 'ملاحظة');
  assert.equal(dayOf(w, 3).w.length, 1);
  assert.equal(ensureDay({}, 0).t, '');
});

test('the first open day is today in the current week, else the first day', () => {
  assert.equal(defaultDay(4), 4);
  assert.equal(defaultDay(-1), 0);
});

test('daySummary describes only the chosen type', () => {
  assert.equal(daySummary({ t: '', n: 'x', l: [], w: [] }), '');
  assert.equal(daySummary({ t: 'notes', n: '  ', l: [], w: [] }), '');
  assert.equal(daySummary({ t: 'notes', n: 'a', l: [], w: [] }), 'ملاحظات');
  assert.equal(daySummary({ t: 'log', n: '', l: [{}, {}], w: [] }), 'فترتان');
  assert.equal(daySummary({ t: 'sessions', n: '', l: [], w: [{ k: 's', m: 25, d: 1 }, { k: 's', m: 25, d: 0 }, { k: 'b', m: 5, d: 0 }] }), '١ من ٢');
});

test('notes: bullet and checkbox marks toggle on the caret line', () => {
  let r = toggleMark('a\nb', 3, BULLET);
  assert.equal(r.text, 'a\n• b');
  r = toggleMark(r.text, r.caret, BULLET);
  assert.equal(r.text, 'a\nb');
  r = toggleMark('a\nb', 0, BOX);
  assert.equal(r.text, '☐ a\nb');
  // A bullet line switches to a box; a ticked box is cleared by pressing the box again.
  assert.equal(toggleMark('• a', 1, BOX).text, '☐ a');
  assert.equal(toggleMark('☑ a', 1, BOX).text, 'a');
});

test('notes: ticking flips a checkbox and ignores other lines', () => {
  assert.equal(toggleTick('☐ a', 0).text, '☑ a');
  assert.equal(toggleTick('☑ a', 0).text, '☐ a');
  assert.equal(toggleTick('plain', 0), null);
  assert.equal(toggleTick('x\n☐ a', 4).text, 'x\n☑ a');
});

test('notes: Enter continues a list, a ticked box continues as an empty box, an empty list line ends the list', () => {
  const t = BULLET + 'one';
  assert.deepEqual(continueList(t, t.length), { text: '• one\n• ', caret: 8 });
  assert.equal(continueList(BOX_DONE + 'x', 3).text, '☑ x\n☐ ');
  assert.deepEqual(continueList('• one\n• ', 8), { text: '• one\n', caret: 6 });
  assert.equal(continueList('plain', 5), null);
  // Enter in the middle of the mark itself is a normal newline.
  assert.equal(continueList('• one', 1), null);
});

test('the total reads in words: hours, minutes, and the Arabic counts that go with each', () => {
  assert.equal(durationWords(230), '٣ ساعات و٥٠ دقيقة');
  assert.equal(durationWords(46), '٤٦ دقيقة');
  assert.equal(durationWords(300), '٥ ساعات');
  // 3–10 take the plural, 11 and up go back to the singular.
  assert.equal(durationWords(46), '٤٦ دقيقة');
  assert.equal(durationWords(50), '٥٠ دقيقة');
  assert.equal(durationWords(4), '٤ دقائق');
  assert.equal(durationWords(11), '١١ دقيقة');
  assert.equal(durationWords(226), '٣ ساعات و٤٦ دقيقة');
  assert.equal(durationWords(110), 'ساعة و٥٠ دقيقة');
  assert.equal(durationWords(2), 'دقيقتين');
  assert.equal(durationWords(1), 'دقيقة');
  // The day chips count in Arabic digits too, with the same plural rule.
  assert.equal(daySummary({ t: 'log', l: [{ s: '05:00', e: '06:00' }] }), 'فترة واحدة');
  assert.equal(daySummary({ t: 'log', l: [{}, {}, {}] }), '٣ فترات');
  assert.equal(daySummary({ t: 'log', l: new Array(11).fill({}) }), '١١ فترة');
  assert.equal(durationWords(45), '٤٥ دقيقة');
  assert.equal(durationWords(60), 'ساعة');
  assert.equal(durationWords(120), 'ساعتين');
  assert.equal(durationWords(61), 'ساعة ودقيقة');
  assert.equal(durationWords(0), '٠ دقيقة');
  assert.equal(durationWords(12 * 60), '١٢ ساعة');
});

test('the gaps between periods are the empty minutes between one end and the next start', () => {
  const rows = [{ s: '05:30', e: '06:16' }, { s: '07:01', e: '08:00' }, { s: '08:00', e: '09:00' }, { s: '08:30', e: '09:00' }, { s: '', e: '' }];
  assert.deepEqual(logGaps(rows), [45, 0, 0, 0]);
  assert.deepEqual(logGaps([]), []);
});

test('a note is one bullet per non-empty line', () => {
  assert.deepEqual(noteLines('قهوة\n\nرياضة \n'), ['قهوة', 'رياضة']);
  assert.deepEqual(noteLines(''), []);
  assert.deepEqual(noteLines(null), []);
});

test('time log: the end must be after the start, and a row cannot start before the previous one ends', () => {
  const rows = [{ s: '09:00', e: '10:00' }, { s: '10:00', e: '11:30' }];
  assert.equal(logError(rows, 0), null);
  assert.equal(logError(rows, 1), null); // starting exactly when the last one ended is allowed
  assert.equal(checkLogEdit(rows, 0, 'e', '08:00'), 'end');
  assert.equal(checkLogEdit(rows, 0, 'e', '09:00'), 'end');
  assert.equal(checkLogEdit(rows, 1, 's', '09:30'), 'start');
  assert.equal(checkLogEdit(rows, 0, 'e', '10:30'), 'next');
  assert.equal(checkLogEdit(rows, 0, 'e', '09:30'), null);
  // Blank times are "not set yet", never an error.
  assert.equal(checkLogEdit([{ s: '', e: '' }, { s: '', e: '' }], 1, 's', '08:00'), null);
  assert.equal(checkLogEdit([{ s: '09:00', e: '' }], 0, 'e', ''), null);
});

test('time log: new rows start where the last ended; totals count complete rows only', () => {
  assert.deepEqual(newLogRow([]), { s: '', e: '', x: '' });
  assert.deepEqual(newLogRow([{ s: '09:00', e: '10:15', x: '' }]), { s: '10:15', e: '', x: '' });
  assert.equal(logMinutes([{ s: '09:00', e: '10:35' }, { s: '11:00', e: '' }, { s: '12:00', e: '11:00' }]), 95);
  assert.equal(formatDuration(95), '1:35');
  assert.equal(formatDuration(5), '0:05');
});

test('sessions: groups are runs of sessions with breaks between them, and every item keeps its index', () => {
  const list = [newSession(25), newSession(25), newBreak(5), newSession(25), newBreak(15), newBreak(5)];
  const groups = groupSessions(list);
  assert.deepEqual(groups.map(g => g.type), ['set', 'break', 'set', 'break', 'break']);
  assert.deepEqual(groups[0].items.map(i => i.index), [0, 1]);
  assert.equal(groups[2].items[0].index, 3);
  assert.equal(groups[3].item.index, 4);
  assert.deepEqual(groupSessions([]), []);
});

test('sessions: tapping marks a session done and back; breaks cannot be ticked; stats count done sessions only', () => {
  const list = [newSession(25), newBreak(5), newSession(50)];
  assert.equal(toggleSession(list, 0), true);
  assert.equal(toggleSession(list, 1), false);
  assert.equal(toggleSession(list, 9), false);
  assert.deepEqual(sessionStats(list), { total: 2, done: 1, minutes: 25 });
  toggleSession(list, 0);
  assert.equal(sessionStats(list).done, 0);
});

test('sessions: minutes are validated, and the list has a size limit', () => {
  assert.equal(parseMinutes('25'), 25);
  assert.equal(parseMinutes('0'), null);
  assert.equal(parseMinutes(''), null);
  assert.equal(parseMinutes('abc'), null);
  assert.equal(parseMinutes(String(LIMITS.MAX_SESSION_MIN + 1)), null);
  assert.equal(newSession(9999).m, LIMITS.MAX_SESSION_MIN);
  const list = [];
  for (let i = 0; i < LIMITS.MAX_SESSIONS; i++) assert.equal(addToList(list, newSession(25)), true);
  assert.equal(addToList(list, newSession(25)), false);
});

test('server: cleanDay rebuilds a day field by field', () => {
  const out = cleanDay({
    t: 'log', n: 'x'.repeat(LIMITS.MAX_DAY_NOTES + 10), extra: 1,
    l: [{ s: '09:00', e: '25:00', x: 'y'.repeat(500), z: 1 }, 'junk', null],
    w: [{ k: 's', m: 25, d: 1 }, { k: 'b', m: 5, d: 1 }, { k: 's', m: 0 }, { k: 's', m: 'x' }, { k: 's', m: 1000 }, { k: 's', m: 30 }],
  });
  assert.equal(out.t, 'log');
  assert.equal(out.n.length, LIMITS.MAX_DAY_NOTES);
  assert.deepEqual(out.l, [{ s: '09:00', e: '', x: 'y'.repeat(LIMITS.MAX_LOG_TEXT) }]);
  assert.deepEqual(out.w, [{ k: 's', m: 25, d: 1 }, { k: 'b', m: 5, d: 0 }, { k: 's', m: 30, d: 0 }]);
  assert.equal(out.extra, undefined);
  assert.equal(cleanDay('x'), null);
  assert.equal(cleanDay({ t: 'evil' }).t, '');
});

test('server: list sizes are capped', () => {
  const out = cleanDay({ l: Array.from({ length: 100 }, () => ({ s: '01:00' })), w: Array.from({ length: 100 }, () => ({ m: 5 })) });
  assert.equal(out.l.length, LIMITS.MAX_LOG_ROWS);
  assert.equal(out.w.length, LIMITS.MAX_SESSIONS);
});

test('server: cleanWeek keeps only d0..d6 and saves each day as one unit; old payloads still work', () => {
  const c = cleanWeek({ day: { d0: { t: 'notes', n: 'hi' }, d7: { t: 'notes' }, x: {}, d3: 'bad', __proto__: {} } });
  assert.deepEqual(Object.keys(c.day), ['d0']);
  assert.deepEqual(weekFieldPaths(c), { 'day.d0': { t: 'notes', n: 'hi', l: [], w: [] } });
  assert.deepEqual(cleanWeek({ checks: {} }).day, {});
  assert.deepEqual(weekFieldPaths(cleanWeek({ checks: { a: [1, 0, 0, 0, 0, 0, 0] } })), { 'checks.a': [1, 0, 0, 0, 0, 0, 0] });
});
