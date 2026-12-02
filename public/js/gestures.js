// Horizontal swipe on touch screens, to change week on the main page. Mouse and pen are untouched.
// Same rules as the v2 app (web/src/lib/gestures.js), so both pages feel alike.
export const SWIPE = { lock: 12, dominance: 1.6, distance: 64, flickDistance: 36, flickSpeed: 0.45, maxDrag: 56 };

// Pure decision: 'right' (finger moved right), 'left', or null.
export function swipeIntent({ dx, dy, dt }, cfg = SWIPE) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax < cfg.flickDistance || ax < ay * cfg.dominance) return null;
  const fast = ax / Math.max(1, dt) >= cfg.flickSpeed;
  if (ax < cfg.distance && !fast) return null;
  return dx > 0 ? 'right' : 'left';
}

export const defaultIgnore = target => !!(target && target.closest && target.closest('input, textarea, select, [contenteditable], [data-no-swipe], dialog'));

// With `pager` the element follows the finger for real while the neighbour page slides in:
// pager.prep() -> panes promise, pager.drag(dx, panes), pager.finish(intent, panes, commit), pager.drop(panes).
export function addSwipe(el, { onSwipe, enabled = () => true, ignore = defaultIgnore, cfg = SWIPE, pager = null }) {
  let g = null;
  const settle = () => { el.classList.remove('swiping'); el.style.removeProperty('--swipe-x'); };
  const end = () => {
    g = null;
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    settle();
  };
  function down(e) {
    if (e.pointerType !== 'touch' || !e.isPrimary || g || !enabled() || ignore(e.target)) return;
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, locked: false, dx: 0, panes: null, prepping: false };
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
  }
  function move(e) {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.locked) {
      if (Math.abs(dy) > cfg.lock && Math.abs(dy) * cfg.dominance > Math.abs(dx)) return end();
      if (Math.abs(dx) < cfg.lock || Math.abs(dx) < Math.abs(dy) * cfg.dominance) return;
      g.locked = true;
      if (pager) {
        g.prepping = true;
        Promise.resolve(pager.prep()).then(panes => {
          if (g && g.locked && panes) { g.panes = panes; pager.drag(g.dx, panes); }
          else if (panes) pager.drop(panes);
        });
      } else el.classList.add('swiping');
    }
    g.dx = dx;
    if (pager) { if (g.panes) pager.drag(dx, g.panes); return; }
    el.style.setProperty('--swipe-x', `${Math.max(-cfg.maxDrag, Math.min(cfg.maxDrag, dx * 0.4))}px`);
  }
  function up(e) {
    if (!g || e.pointerId !== g.id) return;
    const intent = swipeIntent({ dx: e.clientX - g.x0, dy: e.clientY - g.y0, dt: e.timeStamp - g.t0 }, cfg);
    const panes = g.panes, prepping = g.prepping;
    end();
    if (pager && (panes || prepping)) { pager.finish(intent, panes, dir => onSwipe(dir)); return; }
    if (intent) onSwipe(intent);
  }
  const cancel = e => {
    if (!g || e.pointerId !== g.id) return;
    const panes = g.panes;
    end();
    if (pager && panes) pager.finish(null, panes, () => {});
  };
  el.addEventListener('pointerdown', down);
}
