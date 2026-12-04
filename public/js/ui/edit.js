// The notebook settings dialog: account, sound, notifications, apply to the coming weeks, backup and reset.
// The tasks themselves are edited on the grid (the + on each period and the ⋮ menu on each row).
import { $ } from '../dom.js';
import { editableItems } from '../store.js';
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
