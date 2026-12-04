// The edit dialog: the account line and the list of habit rows of the week on screen.
// Edits belong to that week only; "apply to the coming weeks" copies its rows to the weeks after it.
import { LIMITS } from '../config.js';
import { weekRangeText } from '../dates.js';
import { $ } from '../dom.js';
import { editableItems } from '../store.js';
import { dropIndex, moveItem, newItem } from '../week.js';
import { ask, say } from './dialogs.js';
import { bindCard, cardHtml } from './itemCard.js';
import { createPushSettings } from './pushSettings.js';

export function createEdit({ store, sync, onClosed }) {
  const dialog = $('#dlg'), listEl = $('#editList');
  let busy = false;
  const openDays = new Set(); // items whose day chips are unfolded
  // The week these rows belong to, fixed while the dialog is open (a background refresh must not move it).
  let weekKey = store.cur;

  const items = () => editableItems(store, weekKey);
  const itemById = id => items().find(x => x.id === id);
  const changed = () => sync.markItemsDirty(weekKey);
  const pushUi = createPushSettings({ items, onItemsChanged: render });
  let pushReady = false;

  function render() {
    const list = items();
    $('#acctName').textContent = store.user ? store.user.name : '';
    $('#acctMail').textContent = store.user ? store.user.email : '';
    $('#adminLink').hidden = !(store.user && store.user.isAdmin);
    $('#scopeNote').textContent = `التعديلات هنا تخص أسبوع ${weekRangeText(weekKey)} فقط، ولا تغيّر الأسابيع السابقة.`;
    listEl.innerHTML = list.map((item, i) => cardHtml(item, pushUi.itemState(item.id), openDays.has(item.id))).join('');
    const full = list.length >= LIMITS.MAX_ITEMS;
    $('#addItem').disabled = full;
    $('#addHint').hidden = !full;
    pushUi.render();
  }

  function open() {
    weekKey = store.cur;
    render();
    dialog.showModal();
    if (!pushReady) { pushReady = true; pushUi.init(); } else pushUi.render();
  }

  function addItem() {
    if (items().length >= LIMITS.MAX_ITEMS) return;
    items().push(newItem());
    changed();
    render();
    const name = listEl.lastElementChild.querySelector('input[type=text]');
    name.focus();
    name.select();
  }

  async function runRowAction(action, id) {
    if (action !== 'del') return;
    if (!await ask('حذف هذه المهمة من هذا الأسبوع؟ (بياناته السابقة تبقى محفوظة)', 'حذف المهمة', true)) return;
    // Look it up again: the list may have changed while the question was open.
    const index = items().findIndex(x => x.id === id);
    if (index < 0) return;
    items().splice(index, 1);
    changed();
    render();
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

  bindCard(listEl, { itemById, changed, rerender: render, openDays, pushUi, onAction: runRowAction });

  // Drag a card by its grip to move it. The card follows the finger, a gold line shows where it lands,
  // and the dialog scrolls itself when the finger nears its top or bottom edge.
  const scroller = () => { for (let el = listEl; el; el = el.parentElement) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; } return null; };
  listEl.addEventListener('pointerdown', e => {
    const grip = e.target.closest('[data-grip]');
    if (!grip || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const row = grip.closest('.edit-row'), id = row.dataset.id;
    const from = items().findIndex(x => x.id === id);
    if (from < 0) return;
    const line = document.createElement('div');
    line.className = 'drop-line';
    const sc = scroller();
    let y = e.clientY, startY = e.clientY, startScroll = sc ? sc.scrollTop : 0, to = from, raf = 0;
    const others = () => [...listEl.children].filter(c => c !== row && c.classList.contains('edit-row'));
    grip.setPointerCapture(e.pointerId);
    row.classList.add('lifted');
    document.body.classList.add('dragging');
    function place() {
      const rows = others();
      to = dropIndex(rows.map(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }), y);
      const ref = rows[to] || null;
      if (ref) listEl.insertBefore(line, ref); else listEl.appendChild(line);
      row.style.transform = `translateY(${y - startY + (sc ? sc.scrollTop - startScroll : 0)}px) scale(1.02)`;
    }
    function tick() {
      if (sc) {
        const b = sc.getBoundingClientRect(), edge = 70;
        const v = y < b.top + edge ? -(b.top + edge - y) / 4 : y > b.bottom - edge ? (y - (b.bottom - edge)) / 4 : 0;
        if (v) { sc.scrollTop += Math.max(-18, Math.min(18, v)); place(); }
      }
      raf = requestAnimationFrame(tick);
    }
    const move = ev => { y = ev.clientY; place(); };
    const finish = commit => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', cancel);
      document.body.classList.remove('dragging');
      line.remove();
      row.classList.remove('lifted');
      row.style.transform = '';
      if (commit && moveItem(items(), from, to)) { changed(); render(); }
    };
    const up = () => finish(true), cancel = () => finish(false);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
    place();
    tick();
  });

  $('#editBtn').onclick = open;
  $('#dlgClose').onclick = () => dialog.close();
  $('#addItem').onclick = addItem;
  $('#applyForward').onclick = applyForward;
  $('#pushManage').onclick = () => pushUi.openManage();
  dialog.addEventListener('click', e => { if (e.target === dialog && !busy) dialog.close(); });
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('close', () => { if (store.user) onClosed(); });

  return {
    render,
    open,
    openAndAdd() { open(); addItem(); },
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
      listEl.innerHTML = '';
      $('#acctName').textContent = '';
      $('#acctMail').textContent = '';
      $('#adminLink').hidden = true;
    },
  };
}
