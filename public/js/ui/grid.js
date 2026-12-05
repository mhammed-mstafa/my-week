// The habits x days grid. render() rebuilds the structure (week change / items edit);
// clicks and typing patch the row in place, so nothing flashes and text boxes keep their focus.
import { CHECK_LABELS, DAYS, DAYS_SHORT, DEFAULT_PERIOD, LIMITS, PERIODS } from '../config.js';
import { addDays, fromKey, prevKey } from '../dates.js';
import { $, cls, esc } from '../dom.js';
import { confetti } from './confetti.js';
import { ask, say } from './dialogs.js';
import { editableItems, ensureWeek, itemsOf, weekOf } from '../store.js';
import { bindCard, cardHtml } from './itemCard.js';
import { toTime } from './pushSettings.js';
import {
  activeDays, checkState, dropTarget, newItem, checksOf, dayOn, doneIn, elapsedDays, ensureChecks, moveItem, nextCheck, periodOf,
  placeInPeriod, startValue, todayIndexIn,
} from '../week.js';

const LIMIT_MSG = 'وصلت للحد الأقصى للمهام. احذف مهمة لإضافة غيرها.';
const CELL_ICONS = '<i class="ph-bold ph-check ck"></i><i class="ph-bold ph-minus x"></i>';
const EMPTY_HTML = `<div class="empty">
  <svg class="logo" aria-hidden="true"><use href="#logo"/></svg>
  <p>دفترك فارغ. أضف أول مهمة، وليكن شيئًا صغيرًا تفعله كل يوم.</p>
  <button class="btn primary" id="emptyAdd" type="button"><i class="ph-bold ph-plus"></i> أضف أول مهمة</button>
</div>`;

const cellLabel = (item, day, value) => `${item.name} — ${DAYS[day]}: ${CHECK_LABELS[value]}`;
const notesPreview = (start, end) => {
  if (!start && !end) return 'أين بدأت؟ أين وصلت؟';
  return [start && `بدأت: ${start}`, end && `وصلت: ${end}`].filter(Boolean).join(' · ');
};

// A period header with its "+" (opens the inline add card under it). `at` is where in the rows a new item lands.
const periodHead = (period, colour, at, adding, quiet) => `<h3 class="period${quiet && !adding ? ' quiet' : ''}" style="${colour}" data-p="${period}">${PERIODS[period]}
  <button type="button" class="p-add${adding ? ' on' : ''}" data-add="${at}" aria-expanded="${adding}" aria-label="${adding ? 'إلغاء الإضافة' : `أضف مهمة في ${PERIODS[period]}`}"><i class="ph-bold ${adding ? 'ph-x' : 'ph-plus'}"></i></button></h3>`;

function headHtml(weekKey, todayIdx) {
  const first = fromKey(weekKey);
  const days = DAYS.map((day, i) => `<span class="${i === todayIdx ? 'today' : ''}">
    <b class="f">${day}</b><b class="s">${DAYS_SHORT[i]}</b><small>${addDays(first, i).getDate()}</small>
  </span>`).join('');
  return `<div class="h-name">المهمة</div><div class="dh">${days}</div>
    <div class="h-start">بداية الأسبوع</div><div class="h-end">نهاية الأسبوع</div><div class="h-cnt">العدد</div>`;
}

function cellHtml(item, day, raw, todayIdx, elapsed) {
  // A day this habit isn't tracked on keeps its place (the grid never changes shape) but is faded and can't be pressed.
  if (!dayOn(item, day)) {
    return `<div class="${cls('dc', 'off', day === todayIdx && 'today')}"><span class="cb s0" aria-hidden="true"></span></div>`;
  }
  const value = checkState(raw);
  return `<div class="${cls('dc', day === todayIdx && 'today', day >= elapsed && 'future')}">
    <button class="cb s${value}" data-d="${day}" aria-label="${esc(cellLabel(item, day, value))}">${CELL_ICONS}</button>
  </div>`;
}

// Only tracked habits have notes.
function notesHtml(start, end, open) {
  const inherited = start.inherited ? 'title="مأخوذة من نهاية الأسبوع الماضي"' : '';
  return `<button class="note-tg" type="button" aria-expanded="${open}">
      <i class="ph ph-pencil-simple-line"></i><span>${esc(notesPreview(start.value, end))}</span><i class="ph-bold ph-caret-down"></i>
    </button>
    <label class="fld st"><span>بداية الأسبوع</span>
      <input type="text" data-f="start" maxlength="${LIMITS.MAX_TEXT}" class="${start.inherited ? 'inh' : ''}" value="${esc(start.value)}" placeholder="أين بدأت؟" ${inherited}>
    </label>
    <label class="fld en"><span>نهاية الأسبوع</span>
      <input type="text" data-f="end" maxlength="${LIMITS.MAX_TEXT}" value="${esc(end)}" placeholder="أين وصلت؟">
    </label>`;
}

export function createGrid({ store, sync, summary, sound, edit, onItemsChanged }) {
  const rowsEl = $('#rows');
  const openNotes = new Set(); // rows whose start/end fields are unfolded on small screens

  function rowHtml(item, index, view) {
    const { week, prevWeek, todayIdx, elapsed, items } = view;
    const checks = checksOf(week, item.id);
    const period = periodOf(item.period);
    const colour = `--pc:var(--p-${period});--i:${index}`;
    const open = openNotes.has(item.id);
    const rem = edit.pushUi.itemState(item.id);
    const notes = item.track
      ? notesHtml(startValue(week, prevWeek, item.id), (week && week.end[item.id]) || '', open)
      : '';
    return `<article class="${cls('row', !item.track && 'notrack', open && 'open')}" data-id="${esc(item.id)}" style="${colour}">
        <div class="r-name">
          <button type="button" class="grip" data-grip aria-label="اسحب لتغيير الترتيب"><i class="ph-bold ph-dots-six-vertical"></i></button>
          <h4>${esc(item.name)}</h4>
          ${rem.on ? `<button type="button" class="r-bell on" data-bell aria-haspopup="dialog" aria-expanded="false" aria-label="تذكير ${esc(item.name)}"><i class="ph-bold ph-bell-ringing"></i></button>` : ''}
          <button type="button" class="r-menu" data-menu aria-haspopup="menu" aria-expanded="false" aria-label="خيارات ${esc(item.name)}"><i class="ph-bold ph-dots-three-vertical"></i></button>
          <div class="r-count m"><b>${doneIn(item, checks)}</b> / ${activeDays(item)}</div>
        </div>
        <div class="r-days">${checks.map((v, day) => cellHtml(item, day, v, todayIdx, elapsed)).join('')}</div>
        ${notes}
        <div class="r-count"><b>${doneIn(item, checks)}</b> / ${activeDays(item)}</div>
      </article>`;
  }

  // The open inline add card: { week, period, at, item }. It lives under one period header until saved or cancelled.
  let adding = null;
  const draftOpenDays = new Set();
  const slotHtml = () => `<div class="add-slot">${cardHtml(adding.item, edit.pushUi.itemState(adding.item.id), draftOpenDays.has(adding.item.id), { add: true, locked: true })}</div>`;
  // The same card, opened on an existing row to edit it. The edits live on a copy until "حفظ".
  let editing = null; // { week, id, item }
  let dragging = false;
  const draftOf = () => (adding && adding.item) || (editing && editing.item) || null;
  const editSlotHtml = () => `<div class="add-slot" style="--pc:var(--p-${periodOf(editing.item.period)})">${cardHtml(editing.item, edit.pushUi.itemState(editing.item.id), draftOpenDays.has(editing.item.id), { add: true, saveLabel: 'حفظ' })}</div>`;
  const colourOf = (period, i) => `--pc:var(--p-${period});--i:${i}`;

  // Rows grouped under a header per run of one period; a period with no rows still gets its header (and "+")
  // at its place in the usual order, so an item can be added to any period.
  function groupsHtml(items, view) {
    const order = Object.keys(PERIODS), present = new Set(items.map(it => periodOf(it.period)));
    const shown = new Set();
    let html = '';
    const head = (period, at, i, quiet = false) => {
      const open = !!adding && adding.period === period && adding.at === at;
      return periodHead(period, colourOf(period, i), at, open, quiet) + (open ? slotHtml() : '');
    };
    const emptiesBefore = (period, at, i) => {
      const limit = period ? order.indexOf(period) : order.length;
      order.forEach((p, k) => { if (k < limit && !present.has(p) && !shown.has(p)) { shown.add(p); html += head(p, at, i, true); } });
    };
    items.forEach((item, i) => {
      const period = periodOf(item.period);
      if (!i || periodOf(items[i - 1].period) !== period) {
        emptiesBefore(period, i, i);
        let end = i;
        while (end + 1 < items.length && periodOf(items[end + 1].period) === period) end++;
        html += head(period, end + 1, i);
      }
      html += editing && editing.id === item.id ? editSlotHtml() : rowHtml(item, i, view);
    });
    emptiesBefore(null, items.length, items.length);
    return html;
  }

  function openAdd(button) {
    const list = itemsOf(store);
    if (list.length >= LIMITS.MAX_ITEMS) return say(LIMIT_MSG);
    const at = +button.dataset.add, period = button.closest('.period').dataset.p;
    const same = adding && adding.at === at && adding.period === period;
    if (adding) cancelAdd(false);
    if (editing) cancelEdit(false);
    if (same) return render(false);
    startAdd(period, at);
  }
  function startAdd(period, at) {
    if (itemsOf(store).length >= LIMITS.MAX_ITEMS) return say(LIMIT_MSG);
    if (editing) cancelEdit(false);
    edit.ensurePush();
    adding = { week: store.cur, period, at, item: newItem('', period) };
    render(false);
    const name = rowsEl.querySelector('.add-slot input[type=text]');
    name.focus();
    name.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function cancelAdd(redraw = true) {
    if (!adding) return;
    // A reminder set on the draft is saved by item id: switch it off again so nothing is left behind.
    if (edit.pushUi.itemState(adding.item.id).on) edit.pushUi.toggleItem(adding.item.id);
    draftOpenDays.delete(adding.item.id);
    adding = null;
    if (redraw) render(false);
  }
  function saveAdd() {
    if (!adding) return; // a second tap on a card that was already saved
    const item = adding.item, name = item.name.trim();
    if (!name) { const input = rowsEl.querySelector('.add-slot input[type=text]'); input.focus(); return input.classList.add('bad'); }
    const list = editableItems(store, store.cur);
    if (list.length >= LIMITS.MAX_ITEMS) return say(LIMIT_MSG);
    item.name = name;
    list.splice(Math.min(adding.at, list.length), 0, item);
    draftOpenDays.delete(item.id);
    adding = null;
    sync.markItemsDirty(store.cur);
    onItemsChanged();
  }
  const refreshSlot = () => {
    const slot = rowsEl.querySelector('.add-slot');
    if (slot && adding) slot.outerHTML = slotHtml();
    else if (slot && editing) slot.outerHTML = editSlotHtml();
  };

  // ---- editing a row in place ----
  function startEdit(id) {
    const item = itemsOf(store).find(x => x.id === id);
    if (!item) return;
    if (adding) cancelAdd(false);
    if (editing) cancelEdit(false);
    edit.ensurePush();
    editing = { week: store.cur, id, item: structuredClone(item) };
    render(false);
    const name = rowsEl.querySelector('.add-slot input[type=text]');
    name.focus();
    name.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function cancelEdit(redraw = true) {
    if (!editing) return;
    draftOpenDays.delete(editing.id);
    editing = null;
    if (redraw) render(false);
  }
  function saveEdit() {
    if (!editing) return;
    const draft = editing.item, name = draft.name.trim();
    if (!name) { const input = rowsEl.querySelector('.add-slot input[type=text]'); input.focus(); return input.classList.add('bad'); }
    const list = editableItems(store, store.cur), item = list.find(x => x.id === editing.id);
    if (!item) return cancelEdit();
    const moved = periodOf(item.period) !== periodOf(draft.period);
    Object.assign(item, { name, period: draft.period, days: draft.days, track: draft.track });
    if (moved) placeInPeriod(list, item); // the row joins the end of its new period
    draftOpenDays.delete(editing.id);
    editing = null;
    sync.markItemsDirty(store.cur);
    onItemsChanged();
  }
  async function removeItem(id) {
    if (!await ask('حذف هذه المهمة من هذا الأسبوع؟ (بياناته السابقة تبقى محفوظة)', 'حذف المهمة', true)) return;
    // Look it up again: the list may have changed while the question was open.
    const list = editableItems(store, store.cur), at = list.findIndex(x => x.id === id);
    if (at < 0) return;
    list.splice(at, 1);
    sync.markItemsDirty(store.cur);
    onItemsChanged();
  }
  // The bell on a row: turns the reminder on (the time chip appears on the row) or off.
  async function toggleReminder(id) {
    const was = edit.pushUi.itemState(id).on;
    await edit.pushUi.toggleItem(id);
    if (edit.pushUi.itemState(id).on === was) await say('تعذّر ضبط التذكير. تأكد إن المتصفح سامح بالإشعارات للموقع.');
  }

  // ---- the bell popover: shows the reminder time above the bell, editable ----
  let pop = null; // { el, button }
  function shownTime(t) {
    const [h, m] = t.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function closePop() {
    if (!pop) return;
    pop.button.setAttribute('aria-expanded', 'false');
    pop.el.remove();
    pop = null;
  }
  function openPop(button) {
    closePop();
    const row = button.closest('.row'), id = row.dataset.id, rem = edit.pushUi.itemState(id);
    if (!rem.on) return;
    const el = document.createElement('div');
    el.className = 'bell-pop';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `<span>وقت التذكير</span><b dir="ltr">${shownTime(toTime(rem))}</b>`;
    row.appendChild(el);
    const bc = button.offsetLeft + button.offsetWidth / 2;
    el.style.bottom = `${row.clientHeight - button.offsetTop + 6}px`;
    el.style.left = `${Math.max(4, Math.min(bc - el.offsetWidth / 2, row.clientWidth - el.offsetWidth - 4))}px`;
    el.style.setProperty('--ax', `${bc - parseFloat(el.style.left)}px`);
    button.setAttribute('aria-expanded', 'true');
    pop = { el, button };
  }
  function bellTap(button) {
    if (pop && pop.button === button) return closePop();
    closeMenu();
    openPop(button);
  }
  document.addEventListener('click', e => { if (pop && !e.target.closest('.bell-pop, [data-bell]')) closePop(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { const b = pop.button; closePop(); b.focus(); } });

  // ---- the row menu (⋮) ----
  let menu = null; // { el, button }
  function closeMenu() {
    if (!menu) return;
    menu.button.setAttribute('aria-expanded', 'false');
    menu.el.remove();
    menu = null;
  }
  function openMenu(button) {
    const reopen = menu && menu.button === button;
    closeMenu();
    if (reopen) return;
    const row = button.closest('.row'), id = row.dataset.id, on = edit.pushUi.itemState(id).on;
    const el = document.createElement('div');
    el.className = 'row-menu';
    el.setAttribute('role', 'menu');
    el.innerHTML = `<button type="button" role="menuitem" data-m="edit"><i class="ph ph-pencil-simple"></i><span>تعديل</span></button>
      <button type="button" role="menuitem" data-m="remind"><i class="ph ${on ? 'ph-bell-slash' : 'ph-bell'}"></i><span>${on ? 'إلغاء التذكير' : 'تذكير'}</span></button>
      <button type="button" role="menuitem" class="danger" data-m="del"><i class="ph ph-trash"></i><span>حذف</span></button>`;
    row.appendChild(el);
    el.style.top = `${button.offsetTop + button.offsetHeight + 4}px`;
    // Under its button, kept inside the row.
    el.style.left = `${Math.max(0, Math.min(button.offsetLeft, row.clientWidth - el.offsetWidth))}px`;
    button.setAttribute('aria-expanded', 'true');
    menu = { el, button };
    el.querySelector('button').focus();
  }
  document.addEventListener('click', e => { if (menu && !e.target.closest('.row-menu, [data-menu]')) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu) { const b = menu.button; closeMenu(); b.focus(); } });

  bindCard(rowsEl, {
    itemById: id => (draftOf() && draftOf().id === id ? draftOf() : null),
    changed() {
      const draft = draftOf(), card = rowsEl.querySelector('.add-slot .edit-row');
      const input = rowsEl.querySelector('.add-slot input.bad');
      if (input && draft && draft.name.trim()) input.classList.remove('bad');
      if (card && draft) card.style.setProperty('--pc', `var(--p-${periodOf(draft.period)})`);
    },
    rerender: refreshSlot,
    afterBell: refreshSlot,
    openDays: draftOpenDays,
    pushUi: edit.pushUi,
    onAction: action => (action === 'save' ? (editing ? saveEdit() : saveAdd()) : (editing ? cancelEdit() : cancelAdd())),
  });

  function render(animate) {
    const key = store.cur, items = itemsOf(store);
    const view = {
      items,
      week: weekOf(store, key),
      prevWeek: weekOf(store, prevKey(key)),
      todayIdx: todayIndexIn(key),
      elapsed: elapsedDays(key),
    };
    $('#head').innerHTML = headHtml(key, view.todayIdx);
    rowsEl.classList.remove('enter');
    if (adding && adding.week !== key) adding = null;
    if (editing && (editing.week !== key || !items.some(x => x.id === editing.id))) editing = null;
    edit.ensurePush();
    menu = null;
    pop = null;
    // An empty notebook keeps its welcome text, with every period header (and its +) under it.
    rowsEl.innerHTML = (items.length || adding ? '' : EMPTY_HTML) + groupsHtml(items, view);
    if (animate) {
      void rowsEl.offsetWidth; // restart the entrance animation
      rowsEl.classList.add('enter');
    }
  }

  function toggleNotes(toggle) {
    const row = toggle.closest('.row'), open = row.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
    if (open) openNotes.add(row.dataset.id);
    else openNotes.delete(row.dataset.id);
  }

  function cycleCheck(button) {
    const row = button.closest('.row'), id = row.dataset.id, day = +button.dataset.d;
    const item = itemsOf(store).find(x => x.id === id);
    if (!item || !dayOn(item, day)) return;
    const checks = ensureChecks(ensureWeek(store, store.cur), id);
    const before = summary.percent();
    checks[day] = nextCheck(checks[day]);
    sync.markDirty(store.cur, 'checks', id);
    button.className = 'cb s' + checks[day];
    button.setAttribute('aria-label', cellLabel(item, day, checks[day]));
    row.querySelectorAll('.r-count b').forEach(b => { b.textContent = doneIn(item, checks); });
    const after = summary.update();
    // Emptying a cell is silent. The full-moon fanfare replaces the tick, and only fires when the week reaches 100% now.
    if (after.percent === 100 && before < 100 && after.total > 0) {
      sound.play('celebrate');
      confetti();
    } else if (checks[day] === 1) sound.play('check');
    else if (checks[day] === 2) sound.play('missed');
  }

  function editNote(input) {
    const row = input.closest('.row'), id = row.dataset.id;
    ensureWeek(store, store.cur)[input.dataset.f][id] = input.value;
    input.classList.remove('inh');
    row.querySelector('.note-tg span').textContent =
      notesPreview(row.querySelector('[data-f=start]').value, row.querySelector('[data-f=end]').value);
    sync.markDirty(store.cur, input.dataset.f, id);
    summary.update();
  }

  rowsEl.addEventListener('click', e => {
    if (e.target.closest('#emptyAdd')) return startAdd(DEFAULT_PERIOD, 0);
    const add = e.target.closest('[data-add]');
    if (add) return openAdd(add);
    const bellBtn = e.target.closest('[data-bell]');
    if (bellBtn) return bellTap(bellBtn);
    const dots = e.target.closest('[data-menu]');
    if (dots) { closePop(); return openMenu(dots); }
    const choice = e.target.closest('[data-m]');
    if (choice) {
      const id = choice.closest('.row').dataset.id, which = choice.dataset.m;
      closeMenu(); closePop();
      if (which === 'edit') return startEdit(id);
      if (which === 'remind') return toggleReminder(id);
      return removeItem(id);
    }
    const toggle = e.target.closest('.note-tg');
    if (toggle) return toggleNotes(toggle);
    const button = e.target.closest('button.cb');
    if (button) cycleCheck(button);
  });
  // Enter saves the inline card, Escape cancels it.
  rowsEl.addEventListener('keydown', e => {
    if (!(adding || editing) || !e.target.closest('.add-slot')) return;
    if (e.key === 'Enter' && e.target.matches('input[type=text]')) { e.preventDefault(); if (editing) saveEdit(); else saveAdd(); }
    else if (e.key === 'Escape') { e.stopPropagation(); if (editing) cancelEdit(); else cancelAdd(); }
  });
  rowsEl.addEventListener('change', e => {
    const tm = e.target.closest('[data-rrtime]');
    if (tm) edit.pushUi.setItemTime(tm.closest('.row').dataset.id, tm.value);
  });
  rowsEl.addEventListener('input', e => {
    const input = e.target.closest('input[data-f]');
    if (input) editNote(input);
  });

  // ---- drag a row by its handle ----
  // The row follows the finger, a gold line shows where it lands, and the page scrolls when the finger nears an edge.
  // Dropping among another period's rows moves it into that period.
  rowsEl.addEventListener('pointerdown', e => {
    const grip = e.target.closest('[data-grip]');
    if (!grip || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (adding || editing) return; // a card is open: the rows and the list would no longer line up
    closeMenu();
    const row = grip.closest('.row'), id = row.dataset.id;
    const list = editableItems(store, store.cur), from = list.findIndex(x => x.id === id);
    if (from < 0) return;
    const line = document.createElement('div');
    line.className = 'drop-line';
    let y = e.clientY, startY = e.clientY, startScroll = window.scrollY, to = from, forced = null, raf = 0;
    // The grid as it stands on screen, group by group: every period header, the midpoints of its rows, and the end of
    // the group. An empty period has only its header, and that is a target like any other.
    const layout = () => {
      const groups = [], heads = [], rowsOf = [];
      let cur = null;
      for (const el of rowsEl.children) {
        if (el === row || el === line) continue;
        if (el.classList.contains('period')) {
          const b = el.getBoundingClientRect();
          cur = { period: el.dataset.p, top: b.top, rows: [], bottom: b.bottom };
          groups.push(cur); heads.push(el); rowsOf.push([]);
        } else if (el.classList.contains('row') && cur) {
          const b = el.getBoundingClientRect();
          cur.rows.push(b.top + b.height / 2);
          cur.bottom = b.bottom;
          rowsOf[rowsOf.length - 1].push(el);
        }
      }
      return { groups, heads, rowsOf };
    };
    grip.setPointerCapture(e.pointerId);
    row.classList.add('lifted');
    document.body.classList.add('dragging');
    dragging = true;
    // Put the insertion line where the row would land, and light up the header of a group that has no rows of its
    // own: there the header is the target, so it has to say so.
    function mark({ groups, heads, rowsOf }, hit) {
      rowsEl.querySelectorAll('.period.drop-target').forEach(h => h.classList.remove('drop-target'));
      if (hit.row >= 0) return rowsOf[hit.group][hit.row].before(line);
      if (!hit.end) { heads[hit.group].after(line); heads[hit.group].classList.add('drop-target'); return; }
      if (heads[hit.group + 1]) heads[hit.group + 1].before(line); else rowsEl.append(line);
      if (!groups[hit.group].rows.length) heads[hit.group].classList.add('drop-target');
    }
    function place() {
      const view = layout();
      if (!view.groups.length) { line.remove(); return; }
      const hit = dropTarget(view.groups, y);
      to = hit.to;
      forced = hit.period;
      mark(view, hit);
      row.style.transform = `translateY(${y - startY + (window.scrollY - startScroll)}px) scale(1.02)`;
    }
    function tick() {
      const edge = 90, h = window.innerHeight;
      const v = y < edge ? -(edge - y) / 4 : y > h - edge ? (y - (h - edge)) / 4 : 0;
      if (v) { window.scrollBy(0, Math.max(-18, Math.min(18, v))); place(); }
      raf = requestAnimationFrame(tick);
    }
    const move = ev => { y = ev.clientY; place(); };
    const finish = commit => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', cancel);
      document.body.classList.remove('dragging');
      dragging = false;
      line.remove();
      rowsEl.querySelectorAll('.period.drop-target').forEach(h => h.classList.remove('drop-target'));
      row.classList.remove('lifted');
      row.style.transform = '';
      if (!commit || !forced) return;
      // The anchor already names the period: it is the group whose header or row the line is drawn at.
      const item = list[from];
      if (!moveItem(list, from, to) && forced === item.period) return;
      item.period = forced;
      sync.markItemsDirty(store.cur);
      onItemsChanged();
    };
    const up = () => finish(true), cancel = () => finish(false);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
    place();
    tick();
  });

  function clear() {
    $('#head').innerHTML = '';
    rowsEl.innerHTML = '';
    openNotes.clear();
    adding = null;
    editing = null;
    closeMenu();
  }

  // True while a card is open or a row is being dragged: a background refresh must not swap the rows under it.
  const isBusy = () => !!(adding || editing || dragging);

  return { render, clear, isBusy };
}
