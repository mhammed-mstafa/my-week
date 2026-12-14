const test = require('node:test');
const assert = require('node:assert/strict');
const { dueReminders, dayStamp, payloadFor, DISPATCH_WINDOW_MIN } = require('./push');

test('daily is due inside the look-back window, not outside it', () => {
  const s = { daily: { on: true, hour: 21, minute: 30 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };
  const due = [{ kind: 'daily', key: 'daily' }];
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 30)), due); // on the minute
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 44)), due); // jittered run, 14 min late
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 59)), due); // 29 min late, still inside
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 22, 0)), []); // window passed
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 29)), []); // not yet due
});

test('the window wraps midnight', () => {
  const s = { daily: { on: true, hour: 23, minute: 55 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 2, 0, 10)), [{ kind: 'daily', key: 'daily' }]);
});

test('the hourly dispatch catches every reminder in its hour, and one run later', () => {
  const s = { daily: { on: true, hour: 21, minute: 1 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };
  const due = [{ kind: 'daily', key: 'daily' }];
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 0), { windowMin: DISPATCH_WINDOW_MIN }), []); // not yet due
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 22, 0), { windowMin: DISPATCH_WINDOW_MIN }), due); // 59 min late, inside
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 23, 0), { windowMin: DISPATCH_WINDOW_MIN }), []); // window passed
});

test('the hourly window covers a late or skipped run without reaching two hours back', () => {
  const s = { daily: { on: true, hour: 21, minute: 59 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };
  const due = [{ kind: 'daily', key: 'daily' }];
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 22, 0), { windowMin: DISPATCH_WINDOW_MIN }), due); // 1 min late
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 22, 59), { windowMin: DISPATCH_WINDOW_MIN }), due); // run 59 min late
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 23, 13), { windowMin: DISPATCH_WINDOW_MIN }), due); // last minute of slack
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 23, 14), { windowMin: DISPATCH_WINDOW_MIN }), []); // slack spent
});

test('dayStamp is the local calendar day', () => {
  assert.equal(dayStamp(new Date(2026, 11, 4, 21, 0)), '2026-12-04');
});

test('weekly fires only on Friday', () => {
  const s = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: true, hour: 20, minute: 0 }, items: {} };
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 4, 20, 0)), [{ kind: 'weekly', key: 'weekly' }]); // 2026-12-04 is a Friday
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 5, 20, 0)), []); // Saturday
});

test('per-item reminders carry the item id', () => {
  const s = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: false, hour: 20, minute: 0 }, items: { abc: { on: true, hour: 9, minute: 0 }, off: { on: false, hour: 9, minute: 0 } } };
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 9, 0)), [{ kind: 'item', itemId: 'abc', key: 'item:abc' }]);
});

test('messages match the mobile app texts', () => {
  assert.equal(payloadFor('daily', { total: 4, open: 2 }).body, 'فاضل 2 من 4 مهام النهاردة. افتح أسبوعك.');
  assert.equal(payloadFor('daily', { total: 0, open: 0 }).body, 'وقت تراجع أسبوعك وتسجل اللي خلصته.');
  assert.equal(payloadFor('weekly', { done: 8, total: 16, percent: 50 }).body, 'أنجزت 8 من 16 خانة هذا الأسبوع (50%). راجع أسبوعك قبل ما يخلص.');
  assert.equal(payloadFor('item', { itemName: 'قراءة' }).body, 'قراءة');
});
