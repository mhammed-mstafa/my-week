import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_DAYS } from '../../public/js/config.js';
import { dropIndex, daysSummary, moveItem } from '../../public/js/week.js';

const item = days => ({ id: 'x', name: 'x', period: 'sobh', track: false, days });

test('daysSummary: every day, all but one, a few', () => {
  assert.deepEqual(daysSummary(item(ALL_DAYS)), { text: 'كل يوم', count: '٧ أيام' });
  const sixNoFriday = daysSummary(item(ALL_DAYS ^ (1 << 6)));
  assert.equal(sixNoFriday.text, 'كل يوم ما عدا الجمعة');
  assert.equal(sixNoFriday.count, '٦ أيام');
  assert.equal(daysSummary(item(1)).count, 'يوم واحد');
  assert.equal(daysSummary(item(0b11)).count, 'يومان');
  assert.equal(daysSummary(item(0b111)).count, '٣ أيام');
  assert.equal(daysSummary({ id: 'old' }).text, 'كل يوم'); // rows saved before the mask existed
});

test('moveItem moves in place, clamps, and reports a no-op', () => {
  const l = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItem(l, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(l, 3, 0), ['d', 'b', 'c', 'a']);
  assert.equal(moveItem(l, 1, 1), null);
  assert.deepEqual(moveItem(l, 0, 99), ['b', 'c', 'a', 'd']);
  assert.equal(moveItem(l, 9, 0), null);
});

test('dropIndex counts the rows above the pointer', () => {
  assert.equal(dropIndex([50, 150, 250], 10), 0);
  assert.equal(dropIndex([50, 150, 250], 200), 2);
  assert.equal(dropIndex([50, 150, 250], 999), 3);
  assert.equal(dropIndex([], 5), 0);
});
