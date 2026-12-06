import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_DAYS } from '../../public/js/config.js';
import { daysSummary, moveItem } from '../../public/js/week.js';

const item = days => ({ id: 'x', name: 'x', period: 'sobh', track: false, days });

test('daysSummary: every day, all but one, a few', () => {
  assert.deepEqual(daysSummary(item(ALL_DAYS)), { text: 'كل يوم', count: '7 أيام' });
  const sixNoFriday = daysSummary(item(ALL_DAYS ^ (1 << 6)));
  assert.equal(sixNoFriday.text, 'كل يوم ما عدا الجمعة');
  assert.equal(sixNoFriday.count, '6 أيام');
  assert.equal(daysSummary(item(1)).count, 'يوم واحد');
  assert.equal(daysSummary(item(0b11)).count, 'يومان');
  assert.equal(daysSummary(item(0b111)).count, '3 أيام');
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

import { placeInPeriod } from '../../public/js/week.js';

const row = (id, period) => ({ id, name: id, period });

test('placeInPeriod puts a row at the end of its period, or where an empty period belongs', () => {
  const l = [row('a', 'sobh'), row('b', 'sobh'), row('c', 'asr')];
  const a = l[0];
  a.period = 'asr';
  assert.deepEqual(placeInPeriod(l, a).map(x => x.id), ['b', 'c', 'a']);
  const d = row('d', 'maghrib');
  assert.deepEqual(placeInPeriod(l, d).map(x => x.id), ['b', 'c', 'a', 'd']);
  const e = row('e', 'dhuhr');
  assert.deepEqual(placeInPeriod(l, e).map(x => x.id), ['b', 'e', 'c', 'a', 'd']);
});

