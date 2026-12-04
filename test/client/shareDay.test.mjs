import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHARE } from '../../public/js/config.js';
import {
  DEFAULT_SECTIONS, buildDayModel, chooseDaySize, dayShareFileName, layoutDay, logTotalText, moreInApp, wrapText,
} from '../../public/js/shareDay.js';
import { emptyWeek, newItem } from '../../public/js/week.js';

const KEY = '2026-11-28'; // a Saturday; d3 is Tuesday
const DAY = 3;
const items = n => Array.from({ length: n }, (_, i) => ({ ...newItem(`بند ${i}`, 'sobh', i % 2 === 0), id: 'i' + i }));
// A stand-in for the canvas: every character is 16px wide, so the layout is exercised without a browser.
const measure = s => String(s).length * 16;
const S = (m, d) => ({ k: 's', m, d }), B = m => ({ k: 'b', m, d: 0 });

function modelOf(day, list = items(3), extra = {}) {
  const week = emptyWeek();
  week.day['d' + DAY] = day;
  return buildDayModel({ items: list, week, weekKey: KEY, index: DAY, userName: ' محمد ', ...extra });
}
const fullDay = () => ({
  t: 'sessions',
  n: 'خلصت شاشة الشير.\nبكرة: أبدأ بالجلسة الطويلة.',
  l: [{ s: '09:00', e: '11:00', x: 'تصميم' }, { s: '12:30', e: '13:15', x: 'اجتماع' }],
  w: [S(25, 1), S(25, 1), S(45, 1), B(10), S(25, 1), S(40, 0)],
});

test('the model carries the day habits, their state and the day counters', () => {
  const list = items(3);
  const week = emptyWeek();
  week.day.d3 = fullDay();
  week.checks.i0 = [0, 0, 0, 1, 0, 0, 0];
  week.checks.i1 = [0, 0, 0, 2, 0, 0, 0];
  const m = buildDayModel({ items: list, week, weekKey: KEY, index: DAY, userName: ' محمد ' });
  assert.equal(m.userName, 'محمد');
  assert.deepEqual(m.rows.map(r => r.state), [1, 2, 0]);
  assert.equal(m.done, 1);
  assert.equal(m.total, 3);
  assert.equal(m.percent, 33);
  assert.equal(m.sessions.total, 5);
  assert.equal(m.sessions.done, 4);
  assert.equal(m.sessions.minutes, 120);
  assert.equal(m.log.rows.length, 2);
  assert.equal(m.notes.length, 2);
  assert.equal(m.empty, false);
  assert.equal(m.title, 'يوم الثلاثاء');
});

test('a habit that is not tracked on that day is left out of the day picture', () => {
  const list = items(2);
  list[1].days = 0b0000011; // Saturday and Sunday only
  const m = modelOf(fullDay(), list);
  assert.equal(m.rows.length, 1);
  assert.equal(m.total, 1);
});

test('breaks are counted apart from sessions and stay in their place', () => {
  const m = modelOf({ t: 'sessions', n: '', l: [], w: [S(25, 1), B(5), B(10), S(25, 0)] });
  assert.equal(m.sessions.total, 2);
  assert.deepEqual(m.sessions.groups.map(g => g.type), ['set', 'break', 'break', 'set']);
});

test('an empty day keeps its habits, faded, and says the page is blank', () => {
  const m = modelOf({ t: '', n: '', l: [], w: [] });
  assert.equal(m.empty, true);
  assert.equal(m.percent, '—');
  assert.equal(m.ratio, 0);
  assert.equal(m.subtitle, 'يوم فاضي');
  assert.equal(m.rows.length, 3);
  const lay = layoutDay(m, { sizeKey: 'portrait', sections: DEFAULT_SECTIONS, measure });
  assert.ok(lay.sections.some(s => s.key === 'empty'), 'the blank-page block is on the picture');
});

test('the cut is always announced, with the Arabic number agreement', () => {
  assert.deepEqual([1, 2, 5, 12].map(n => moreInApp(n, 'item')), [
    '+ مهمة أكتر في التطبيق', '+ مهمتين أكتر في التطبيق', '+ 5 مهام أكتر في التطبيق', '+ 12 مهمة أكتر في التطبيق',
  ]);
  assert.deepEqual([1, 2, 5, 12].map(n => moreInApp(n, 'session')), [
    '+ جلسة أكتر في التطبيق', '+ جلستين أكتر في التطبيق', '+ 5 جلسات أكتر في التطبيق', '+ 12 جلسة أكتر في التطبيق',
  ]);
});

test('the time log total reads as hours and minutes', () => {
  assert.equal(logTotalText(0), '');
  assert.equal(logTotalText(45), '45 د');
  assert.equal(logTotalText(195), '3 س 15 د');
  assert.equal(logTotalText(120), '2 س');
});

test('wrapping keeps every word and never exceeds the width it was given', () => {
  const text = 'كلمة قصيرة وبعدها كلمات أطول قليلًا لنرى أين ينكسر السطر';
  const lines = wrapText(text, 160, measure);
  assert.equal(lines.join(' '), text);
  for (const line of lines) assert.ok(measure(line) <= 160 || !line.includes(' '), line);
});

test('every section of every picture stays inside the page', () => {
  const scenarios = {
    full: modelOf(fullDay()),
    long: modelOf({
      t: 'sessions', n: 'سطر طويل جدًا '.repeat(60), l: [{ s: '09:00', e: '11:00', x: 'عمل' }],
      w: Array.from({ length: 20 }, (_, i) => (i % 4 === 3 ? B(5) : S(25, i % 2))),
    }, items(12)),
    empty: modelOf({ t: '', n: '', l: [], w: [] }),
  };
  for (const [name, model] of Object.entries(scenarios)) {
    for (const sizeKey of ['portrait', 'story']) {
      const lay = layoutDay(model, { sizeKey, sections: DEFAULT_SECTIONS, measure });
      assert.equal(lay.H, SHARE.SIZES[sizeKey], name);
      for (const sec of lay.sections) {
        assert.ok(sec.y >= 0, `${name}/${sizeKey}: ${sec.key} starts above the page`);
        assert.ok(sec.y + sec.h <= lay.y.footer - 10, `${name}/${sizeKey}: ${sec.key} runs into the footer`);
      }
    }
  }
});

test('a day too long for the picture is cut, and the cut is announced', () => {
  const model = modelOf({
    t: 'sessions', n: 'كلمة '.repeat(400), l: [], w: Array.from({ length: 30 }, (_, i) => S(25, i % 2)),
  }, items(30));
  const lay = layoutDay(model, { sizeKey: 'portrait', sections: DEFAULT_SECTIONS, measure });
  assert.equal(lay.truncated, true);
  const cut = lay.sections.filter(s => s.shown < s.total);
  assert.ok(cut.length > 0);
  for (const sec of cut) assert.ok(sec.total - sec.shown > 0, sec.key);
});

test('a section switched off is not on the picture', () => {
  const model = modelOf(fullDay());
  const lay = layoutDay(model, { sizeKey: 'story', sections: { ...DEFAULT_SECTIONS, notes: false, log: false }, measure });
  const keys = lay.sections.map(s => s.key);
  assert.ok(keys.includes('items') && keys.includes('sessions'));
  assert.ok(!keys.includes('notes') && !keys.includes('log'));
});

test('auto takes the portrait picture while everything fits, and the tall one otherwise', () => {
  const light = modelOf({ t: 'sessions', n: 'ملاحظة قصيرة.', l: [{ s: '09:00', e: '10:00', x: 'عمل' }], w: [S(25, 1), S(25, 0)] });
  assert.equal(chooseDaySize(light, DEFAULT_SECTIONS, measure), 'portrait');
  // A day holding all four sections needs the tall picture, exactly like the approved full-day mockup.
  assert.equal(chooseDaySize(modelOf(fullDay()), DEFAULT_SECTIONS, measure), 'story');
  const long = modelOf({
    t: 'sessions', n: 'كلمة '.repeat(400), l: [], w: Array.from({ length: 30 }, (_, i) => S(25, i % 2)),
  }, items(30));
  assert.equal(chooseDaySize(long, DEFAULT_SECTIONS, measure), 'story');
});

test('the file name carries the day it belongs to', () => {
  assert.equal(dayShareFileName(KEY, DAY), 'my-week-2026-12-01.png');
  assert.equal(dayShareFileName(KEY, 0), 'my-week-2026-11-28.png');
});
