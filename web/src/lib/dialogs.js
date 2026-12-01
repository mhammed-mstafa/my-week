// In-page confirm() and alert() (same behaviour as production), plus the phone bottom-sheet swipe-to-close.
import { onBeforeUnmount, onMounted, reactive } from 'vue';

export const askState = reactive({ open: false, message: '', okLabel: '', danger: false, noHidden: false });
let settle = null;

// Resolves false when dismissed: "back", Esc, the backdrop, or the session ending underneath it.
export function dismissAsk(result = false) {
  const done = settle;
  settle = null;
  askState.open = false;
  if (done) done(result);
}

export function ask(message, okLabel, danger = false) {
  dismissAsk(false);
  Object.assign(askState, { message, okLabel, danger, noHidden: false, open: true });
  return new Promise(resolve => { settle = resolve; });
}

export function say(message) {
  const answered = ask(message, 'حسنًا');
  askState.noHidden = true;
  return answered;
}

const GRAB_ZONE = 32; // px from the sheet's top edge that count as the grab handle
const CLOSE_DISTANCE = 100; // px dragged down that closes the sheet
const CLOSE_VELOCITY = 0.5; // px/ms flick that closes it regardless of distance

// Same path as Esc: a dialog that vetoes `cancel` (edit dialog while a request runs) stays open.
function requestClose(dialog) {
  if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
}

function enableSwipeClose(dialog, phone) {
  let drag = null;
  const reset = () => ['transform', 'transition', 'animation'].forEach(p => dialog.style.removeProperty(p));
  const settleTo = (y, done) => {
    dialog.style.transition = 'transform .2s var(--ease-out)';
    dialog.style.transform = `translateY(${y}px)`;
    dialog.addEventListener('transitionend', done, { once: true });
  };
  const down = e => {
    if (!phone.matches || !e.isPrimary || e.button > 0 || drag) return;
    if (e.target.closest('button, input, label, a')) return;
    const inHead = e.target.closest('.dlg-head');
    if (!inHead && e.clientY - dialog.getBoundingClientRect().top > GRAB_ZONE) return;
    drag = { id: e.pointerId, y0: e.clientY, dy: 0, t0: e.timeStamp, moved: false };
  };
  const move = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = Math.max(0, e.clientY - drag.y0);
    if (!drag.moved) {
      if (dy < 4) return;
      drag.moved = true;
      dialog.setPointerCapture(drag.id);
      dialog.style.animation = 'none'; // the open animation's fill would override the inline transform
      dialog.style.transition = 'none';
    }
    drag.dy = dy;
    dialog.style.transform = `translateY(${dy}px)`;
  };
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, dy, t0 } = drag;
    drag = null;
    if (!moved) return;
    const flick = dy / Math.max(1, e.timeStamp - t0) > CLOSE_VELOCITY;
    if (e.type === 'pointercancel' || (dy < CLOSE_DISTANCE && !flick)) { settleTo(0, reset); return; }
    settleTo(dialog.offsetHeight, () => {
      requestClose(dialog);
      if (dialog.open) settleTo(0, reset); // vetoed: slide back
    });
  };
  dialog.addEventListener('pointerdown', down);
  dialog.addEventListener('pointermove', move);
  dialog.addEventListener('pointerup', end);
  dialog.addEventListener('pointercancel', end);
  dialog.addEventListener('close', reset);
}

// Call from a component's setup with the ref of its <dialog>.
export function useSwipeClose(dialogRef) {
  onMounted(() => {
    if (dialogRef.value) enableSwipeClose(dialogRef.value, matchMedia('(max-width: 600px)'));
  });
  onBeforeUnmount(() => {});
}
