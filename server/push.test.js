const test = require('node:test');
const assert = require('node:assert/strict');
const { dueReminders, payloadFor } = require('./push');

test('daily fires only at its exact local minute', () => {
  const s = { daily: { on: true, hour: 21, minute: 30 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 30)), [{ kind: 'daily' }]);
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 21, 31)), []);
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 20, 30)), []);
});

test('weekly fires only on Friday', () => {
  const s = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: true, hour: 20, minute: 0 }, items: {} };
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 4, 20, 0)), [{ kind: 'weekly' }]); // 2026-12-04 is a Friday
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 5, 20, 0)), []); // Saturday
});

test('per-item reminders carry the item id', () => {
  const s = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: false, hour: 20, minute: 0 }, items: { abc: { on: true, hour: 9, minute: 0 }, off: { on: false, hour: 9, minute: 0 } } };
  assert.deepEqual(dueReminders(s, new Date(2026, 11, 1, 9, 0)), [{ kind: 'item', itemId: 'abc' }]);
});

test('messages match the mobile app texts', () => {
  assert.equal(payloadFor('daily', { total: 4, open: 2 }).body, 'فاضل 2 من 4 بنود النهاردة. افتح أسبوعك.');
  assert.equal(payloadFor('daily', { total: 0, open: 0 }).body, 'وقت تراجع أسبوعك وتسجل اللي خلصته.');
  assert.equal(payloadFor('weekly', { done: 8, total: 16, percent: 50 }).body, 'أنجزت 8 من 16 خانة هذا الأسبوع (50%). راجع أسبوعك قبل ما يخلص.');
  assert.equal(payloadFor('item', { itemName: 'قراءة' }).body, 'قراءة');
});
