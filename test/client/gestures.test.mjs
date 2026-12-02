import assert from 'node:assert/strict';
import { test } from 'node:test';
import { swipeIntent } from '../../public/js/gestures.js';

test('a long horizontal drag commits, in the right direction', () => {
  assert.equal(swipeIntent({ dx: 120, dy: 5, dt: 400 }), 'right');
  assert.equal(swipeIntent({ dx: -120, dy: 5, dt: 400 }), 'left');
});
test('a quick short flick commits, a slow short drag does not', () => {
  assert.equal(swipeIntent({ dx: 45, dy: 0, dt: 60 }), 'right');
  assert.equal(swipeIntent({ dx: 45, dy: 0, dt: 600 }), null);
});
test('mostly vertical movement never swipes', () => {
  assert.equal(swipeIntent({ dx: 100, dy: 90, dt: 200 }), null);
});
