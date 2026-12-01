import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { SWIPE, swipeIntent, useSwipe } from '@/lib/gestures.js';

describe('swipeIntent', () => {
  it('commits a long, mostly horizontal move in its direction', () => {
    expect(swipeIntent({ dx: 90, dy: 10, dt: 400 })).toBe('right');
    expect(swipeIntent({ dx: -90, dy: -20, dt: 400 })).toBe('left');
  });
  it('ignores short slow moves and taps', () => {
    expect(swipeIntent({ dx: 40, dy: 0, dt: 600 })).toBeNull();
    expect(swipeIntent({ dx: 0, dy: 0, dt: 80 })).toBeNull();
  });
  it('accepts a short fast flick', () => {
    expect(swipeIntent({ dx: -50, dy: 4, dt: 90 })).toBe('left');
  });
  it('never treats a vertical scroll as a swipe', () => {
    expect(swipeIntent({ dx: 80, dy: 70, dt: 300 })).toBeNull();
    expect(swipeIntent({ dx: 30, dy: 200, dt: 300 })).toBeNull();
  });
  it('has the thresholds the feature relies on', () => {
    expect(SWIPE.distance).toBeGreaterThan(SWIPE.flickDistance);
  });
});

function setup(opts = {}) {
  const onSwipe = vi.fn();
  const C = defineComponent({
    setup() {
      const el = ref(null);
      useSwipe(el, { onSwipe, ...opts });
      return () => h('main', { ref: el }, [h('p', { class: 'cell' }, 'x'), h('input', { type: 'text' })]);
    },
  });
  const w = mount(C, { attachTo: document.body });
  return { w, onSwipe };
}
const ptr = (type, init) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  for (const [k, v] of Object.entries({ pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 0, clientY: 0, timeStamp: 0, ...init })) Object.defineProperty(e, k, { value: v });
  return e;
};
const drag = (target, from, to, ms = 200, extra = {}) => {
  target.dispatchEvent(ptr('pointerdown', { clientX: from[0], clientY: from[1], timeStamp: 0, ...extra }));
  window.dispatchEvent(ptr('pointermove', { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2, timeStamp: ms / 2, ...extra }));
  window.dispatchEvent(ptr('pointermove', { clientX: to[0], clientY: to[1], timeStamp: ms - 1, ...extra }));
  window.dispatchEvent(ptr('pointerup', { clientX: to[0], clientY: to[1], timeStamp: ms, ...extra }));
};

describe('useSwipe', () => {
  it('fires once with the direction, and clears the drag feedback', () => {
    const { w, onSwipe } = setup();
    const main = w.element;
    drag(main.querySelector('.cell'), [100, 300], [220, 310]);
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith('right');
    expect(main.classList.contains('swiping')).toBe(false);
    expect(main.style.getPropertyValue('--swipe-x')).toBe('');
    drag(main.querySelector('.cell'), [220, 300], [90, 300]);
    expect(onSwipe).toHaveBeenLastCalledWith('left');
    w.unmount();
  });
  it('follows the finger while dragging', () => {
    const { w } = setup();
    const main = w.element;
    main.dispatchEvent(ptr('pointerdown', { clientX: 100, clientY: 300, timeStamp: 0 }));
    window.dispatchEvent(ptr('pointermove', { clientX: 150, clientY: 302, timeStamp: 50 }));
    expect(main.classList.contains('swiping')).toBe(true);
    expect(main.style.getPropertyValue('--swipe-x')).toBe('20px');
    window.dispatchEvent(ptr('pointercancel', {}));
    expect(main.classList.contains('swiping')).toBe(false);
    w.unmount();
  });
  it('leaves vertical scrolls alone', () => {
    const { w, onSwipe } = setup();
    drag(w.element.querySelector('.cell'), [100, 100], [130, 400], 300);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(w.element.classList.contains('swiping')).toBe(false);
    w.unmount();
  });
  it('ignores mouse and pen, text fields, multi-touch and disabled state', () => {
    const { w, onSwipe } = setup();
    drag(w.element.querySelector('.cell'), [100, 300], [260, 300], 200, { pointerType: 'mouse' });
    drag(w.element.querySelector('.cell'), [100, 300], [260, 300], 200, { pointerType: 'pen' });
    drag(w.element.querySelector('input'), [100, 300], [260, 300]);
    drag(w.element.querySelector('.cell'), [100, 300], [260, 300], 200, { isPrimary: false });
    expect(onSwipe).not.toHaveBeenCalled();
    w.unmount();
    const off = setup({ enabled: () => false });
    drag(off.w.element.querySelector('.cell'), [100, 300], [260, 300]);
    expect(off.onSwipe).not.toHaveBeenCalled();
    off.w.unmount();
  });
  it('stops listening after unmount', () => {
    const { w, onSwipe } = setup();
    const main = w.element;
    w.unmount();
    drag(main, [100, 300], [260, 300]);
    expect(onSwipe).not.toHaveBeenCalled();
  });
});
