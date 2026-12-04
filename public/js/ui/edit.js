// The edit dialog: the account line and the list of habit rows of the week on screen.
// Edits belong to that week only; "apply to the coming weeks" copies its rows to the weeks after it.
import { DAYS, DAYS_SHORT, LIMITS, PERIODS } from '../config.js';
import { weekRangeText } from '../dates.js';
import { $, esc } from '../dom.js';
import { editableItems } from '../store.js';
import { allDaysOn, dayOn, daysSummary, dropIndex, moveItem, newItem, periodOf, toggleAllDays, toggleDay } from '../week.js';
import { ask, say } from './dialogs.js';
import { createPushSettings, toTime } from './pushSettings.js';

const periodChips = selected => Object.entries(PERIODS)
  .map(([key, name]) => `<button type="button" class="pchip" data-period="${key}" style="--pc:var(--p-${key})" aria-pressed="${key === selected}">${name}</button>`)
  .join('');

const dayButtons = item => DAYS.map((day, i) => {
  const on = dayOn(item, i);
  return `<button type="button" class="day-chip" data-day="${i}" aria-pressed="${on}" aria-label="${day}">${DAYS_SHORT[i]}</button>`;
}).join('');

// One button above the chips: selects every day, or (when all are on) clears them all but Saturday.
const allLabel = item => (allDaysOn(item)
  ? '<i class="ph-bold ph-x"></i> إلغاء الكل'
  : '<i class="ph-bold ph-checks"></i> تحديد الكل');
const allButton = item => `<button type="button" class="all-days" data-all>${allLabel(item)}</button>`;

const sumHtml = item => { const s = daysSummary(item); return `<span class="ds-t">${s.text}</span><b>${s.count}</b>`; };

// The card of one item: name, period, days behind a caret, then icon controls (bell + time, task tracking, delete).
const rowHtml = (item, index, count, rem, daysOpen) => `
  <div class="edit-row" data-id="${esc(item.id)}">
    <div class="l1">
      <button type="button" class="grip" data-grip aria-label="اسحب لتغيير الترتيب"><i class="ph-bold ph-dots-six-vertical"></i></button>
      <input type="text" data-k="name" maxlength="${LIMITS.MAX_NAME}" value="${esc(item.name)}" aria-label="اسم البند">
    </div>
    <div class="period-pick" role="group" aria-label="الفترة">${periodChips(periodOf(item.period))}</div>
    <div class="days-bar"><span>أيام المتابعة</span>${daysOpen ? allButton(item) : ''}</div>
    <button type="button" class="days-sum" data-daysum aria-expanded="${daysOpen}">
      <span class="ds-l">${sumHtml(item)}</span><i class="ph-bold ph-caret-down"></i>
    </button>
    <div class="days-pick" role="group" aria-label="أيام المتابعة" ${daysOpen ? '' : 'hidden'}>${dayButtons(item)}</div>
    <div class="tools">
      <button type="button" class="sm-btn bell${rem.on ? ' on' : ''}" data-a="bell" aria-pressed="${rem.on}" aria-label="تذكير ${esc(item.name)}"><i class="ph-bold ${rem.on ? 'ph-bell-ringing' : 'ph-bell'}"></i></button>
      ${rem.on ? `<label class="rem-chip"><input type="time" class="rem-time" data-rtime step="900" value="${toTime(rem)}" aria-label="وقت تذكير ${esc(item.name)}"></label>` : ''}
      <button type="button" class="sm-btn track${item.track ? ' on' : ''}" data-a="track" aria-pressed="${!!item.track}"><i class="ph ph-timer"></i><span>تتبع المهمة</span></button>
      <button type="button" class="sm-btn danger" data-a="del" aria-label="حذف"><i class="ph-bold ph-trash"></i></button>
    </div>
  </div>`;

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
    listEl.innerHTML = list.map((item, i) => rowHtml(item, i, list.length, pushUi.itemState(item.id), openDays.has(item.id))).join('');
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
    if (action === 'track') {
      const item = itemById(id);
      if (!item) return;
      item.track = !item.track;
      changed();
      return render();
    }
    if (action === 'del') {
      if (!await ask('حذف هذا البند من هذا الأسبوع؟ (بياناته السابقة تبقى محفوظة)', 'حذف البند', true)) return;
      // Look it up again: the list may have changed while the question was open.
      const index = items().findIndex(x => x.id === id);
      if (index < 0) return;
      items().splice(index, 1);
      changed();
      render();
    }
  }

  // Patch the chips in place so focus stays where it is.
  function showDays(row, item) {
    row.querySelectorAll('[data-day]').forEach(c => c.setAttribute('aria-pressed', dayOn(item, +c.dataset.day)));
    const all = row.querySelector('[data-all]');
    if (all) all.innerHTML = allLabel(item); // same button, so keyboard focus stays on it
    row.querySelector('.days-sum .ds-l').innerHTML = sumHtml(item);
  }

  // Flip one day (the last remaining day can't be switched off), or all of them.
  function pickDay(chip) {
    const item = itemById(chip.closest('.edit-row').dataset.id);
    if (!item) return;
    item.days = 'all' in chip.dataset ? toggleAllDays(item) : toggleDay(item, +chip.dataset.day);
    changed();
    showDays(chip.closest('.edit-row'), item);
  }

  async function applyForward() {
    if (!await ask('ستصبح بنود هذا الأسبوع وأيام تتبّعها هي بنود كل الأسابيع القادمة. بياناتها لا تُمسح. متابعة؟', 'تطبيق')) return;
    const button = $('#applyForward');
    button.disabled = true;
    try {
      await sync.applyForward();
      await say('تم تطبيق بنود هذا الأسبوع على الأسابيع القادمة.');
    } catch (err) {
      await say(err.message);
    } finally {
      button.disabled = false;
    }
  }

  listEl.addEventListener('input', e => {
    const field = e.target.closest('[data-k]');
    if (!field) return;
    const item = itemById(field.closest('.edit-row').dataset.id);
    if (!item) return;
    item[field.dataset.k] = field.value;
    changed();
  });
  listEl.addEventListener('change', e => {
    const tm = e.target.closest('[data-rtime]');
    if (tm) pushUi.setItemTime(tm.closest('.edit-row').dataset.id, tm.value);
  });
  listEl.addEventListener('click', e => {
    const chip = e.target.closest('[data-day], [data-all]');
    if (chip) return pickDay(chip);
    const pc = e.target.closest('[data-period]');
    if (pc) {
      const row = pc.closest('.edit-row'), item = itemById(row.dataset.id);
      if (!item) return;
      item.period = pc.dataset.period;
      changed();
      return row.querySelectorAll('[data-period]').forEach(b => b.setAttribute('aria-pressed', b === pc));
    }
    const sum = e.target.closest('[data-daysum]');
    if (sum) {
      const row = sum.closest('.edit-row'), id = row.dataset.id;
      if (openDays.has(id)) openDays.delete(id); else openDays.add(id);
      const item = itemById(id), open = openDays.has(id);
      sum.setAttribute('aria-expanded', open);
      row.querySelector('.days-pick').hidden = !open;
      row.querySelector('.days-bar').innerHTML = `<span>أيام المتابعة</span>${open ? allButton(item) : ''}`;
      return;
    }
    const button = e.target.closest('[data-a]');
    if (!button) return;
    const id = button.closest('.edit-row').dataset.id;
    if (button.dataset.a === 'bell') return pushUi.toggleItem(id);
    runRowAction(button.dataset.a, id);
  });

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
