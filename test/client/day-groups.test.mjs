// Removing a break merges the sessions around it; breaks in a row or at the ends stay.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupSessions, newBreak, newSession } from '../../public/js/day.js';
test('sessions: removing a break merges the sessions around it in order; breaks in a row and at the ends stay', () => {
  const list = [newSession(25), newBreak(5), newSession(15), newBreak(10), newBreak(5), newSession(45)];
  list.splice(1, 1); // the break between the first two groups
  assert.deepEqual(groupSessions(list).map(g => g.type), ['set', 'break', 'break', 'set']);
  assert.deepEqual(groupSessions(list)[0].items.map(i => i.m), [25, 15]);
  list.splice(2, 1); // one of the two breaks in a row
  assert.deepEqual(groupSessions(list).map(g => g.type), ['set', 'break', 'set']);
  list.splice(list.length - 1, 1); // the last session: the break ends the list
  assert.deepEqual(groupSessions(list).map(g => g.type), ['set', 'break']);
  list.splice(list.length - 1, 1); // the end break
  assert.deepEqual(groupSessions(list).map(g => g.type), ['set']);
});
