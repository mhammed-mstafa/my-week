// Touch gestures for v2. Each gesture is a small composable on top of pointer events, so a new one
// (long press, pull to refresh...) is another function here, not another pile of listeners in a component.
import { onBeforeUnmount, onMounted } from 'vue';

export const SWIPE = {
  lock: 12, // px of horizontal travel before we treat the touch as a swipe and stop it being a tap
  dominance: 1.6, // the move must be this much more horizontal than vertical (keeps vertical scrolling safe)
  distance: 64, // px that commits a swipe
  flickDistance: 36, // a quick flick commits from this distance...
  flickSpeed: 0.45, // ...when it moves faster than this (px/ms)
  maxDrag: 56, // visual drag feedback never moves further than this
};

// Pure decision: 'right' (finger moved right), 'left', or null. No DOM, so it is unit tested.
export function swipeIntent({ dx, dy, dt }, cfg = SWIPE) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax < cfg.flickDistance || ax < ay * cfg.dominance) return null;
  const fast = ax / Math.max(1, dt) >= cfg.flickSpeed;
  if (ax < cfg.distance && !fast) return null;
  return dx > 0 ? 'right' : 'left';
}

// True when a swipe must not start here: text fields (selecting text), anything marked data-no-swipe.
export const defaultIgnore = target => !!target.closest?.('input, textarea, select, [contenteditable], [data-no-swipe]');

/**
 * Horizontal swipe on touch screens only (mouse and pen are untouched, so desktop behaves as before).
 * `onSwipe('left' | 'right')` fires once per gesture. While the finger drags, the element follows it a little
 * (CSS var --swipe-x and class `swiping`), then settles back.
 */
export function useSwipe(elRef, { onSwipe, enabled = () => true, ignore = defaultIgnore, cfg = SWIPE } = {}) {
  let g = null; // the gesture in progress: { id, x0, y0, t0, locked }
  let el = null;

  const settle = () => {
    if (!el) return;
    el.classList.remove('swiping');
    el.style.removeProperty('--swipe-x');
  };
  const end = () => {
    g = null;
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    settle();
  };

  function down(e) {
    if (e.pointerType !== 'touch' || !e.isPrimary || g || !enabled() || ignore(e.target)) return;
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, locked: false };
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
  }
  function move(e) {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.locked) {
      if (Math.abs(dy) > cfg.lock && Math.abs(dy) * cfg.dominance > Math.abs(dx)) return end(); // a vertical scroll
      if (Math.abs(dx) < cfg.lock || Math.abs(dx) < Math.abs(dy) * cfg.dominance) return;
      g.locked = true;
      el.classList.add('swiping');
    }
    el.style.setProperty('--swipe-x', `${Math.max(-cfg.maxDrag, Math.min(cfg.maxDrag, dx * 0.4))}px`);
  }
  function up(e) {
    if (!g || e.pointerId !== g.id) return;
    const intent = swipeIntent({ dx: e.clientX - g.x0, dy: e.clientY - g.y0, dt: e.timeStamp - g.t0 }, cfg);
    end();
    if (intent) onSwipe(intent);
  }
  const cancel = e => { if (g && e.pointerId === g.id) end(); }; // the browser took the touch (vertical scroll)

  onMounted(() => {
    el = elRef.value;
    el?.addEventListener('pointerdown', down);
  });
  onBeforeUnmount(() => {
    el?.removeEventListener('pointerdown', down);
    if (g) end();
  });
}
