// The notebook settings dialog: account, sound, notifications, apply to the coming weeks, backup and reset.
// The tasks themselves are edited on the grid (the + on each period and the ⋮ menu on each row).
import { $ } from '../dom.js';
import { LIMITS } from '../config.js';
import { editableItems, goalMinutes } from '../store.js';
import { ask, say } from './dialogs.js';
import { createPushSettings } from './pushSettings.js';

export function createEdit({ store, sync, onClosed, onPushChanged = () => {} }) {
  const dialog = $('#dlg');
  let busy = false;

  const items = () => editableItems(store, store.cur);
  // Reminders change from the grid rows too, so the grid redraws whenever the settings load or change.
  const pushUi = createPushSettings({ items, onItemsChanged: () => { render(); onPushChanged(); } });
  let pushReady = false;

  function render() {
    $('#acctName').textContent = store.user ? store.user.name : '';
    $('#acctMail').textContent = store.user ? store.user.email : '';
    $('#adminLink').hidden = !(store.user && store.user.isAdmin);
    const hours = $('#goalHours');
    hours.max = String(Math.round(LIMITS.MAX_DAY_GOAL / 60));
    hours.value = String(Math.round(goalMinutes(store) / 60));
    pushUi.render();
  }

  function open() {
    render();
    dialog.showModal();
    if (!pushReady) { pushReady = true; pushUi.init(); } else pushUi.render();
  }

  async function applyForward() {
    if (!await ask('ستصبح مهام هذا الأسبوع وأيام تتبّعها هي مهام كل الأسابيع القادمة. بياناتها لا تُمسح. متابعة؟', 'تطبيق')) return;
    const button = $('#applyForward');
    button.disabled = true;
    try {
      await sync.applyForward();
      await say('تم تطبيق مهام هذا الأسبوع على الأسابيع القادمة.');
    } catch (err) {
      await say(err.message);
    } finally {
      button.disabled = false;
    }
  }

  // The day's goal: hours in the dialog, minutes on the server.
  function saveGoal() {
    const input = $('#goalHours');
    const hours = Math.round(Number(input.value));
    if (!Number.isFinite(hours) || hours < 1) { input.value = String(Math.round(goalMinutes(store) / 60)); return; }
    const minutes = Math.min(LIMITS.MAX_DAY_GOAL, hours * 60);
    input.value = String(Math.round(minutes / 60));
    if (minutes === goalMinutes(store)) return;
    store.goal = minutes;
    sync.markGoalDirty();
    onClosed();
  }
  $('#goalHours').addEventListener('change', saveGoal);
  $('#goalHours').addEventListener('blur', saveGoal);

  $('#editBtn').onclick = open;
  $('#dlgClose').onclick = () => dialog.close();
  $('#applyForward').onclick = applyForward;
  $('#pushManage').onclick = () => pushUi.openManage();
  dialog.addEventListener('click', e => { if (e.target === dialog && !busy) dialog.close(); });
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('close', () => { if (store.user) onClosed(); });

  return {
    render,
    open,
    isOpen: () => dialog.open,
    pushUi,
    // Reminders need the push settings loaded once; the inline add card on the grid uses the same ones.
    ensurePush() { if (!pushReady) { pushReady = true; pushUi.init(); } },
    close() { if (dialog.open) dialog.close(); },
    // While a request replaces the notebook the dialog is frozen: an edit made now would be lost or overwrite it.
    setBusy(value) {
      busy = value;
      dialog.inert = value;
    },
    clear() {
      $('#acctName').textContent = '';
      $('#acctMail').textContent = '';
      $('#adminLink').hidden = true;
    },
  };
}
