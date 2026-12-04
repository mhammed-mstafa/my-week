// The habits x days grid. render() rebuilds the structure (week change / items edit);
// clicks and typing patch the row in place, so nothing flashes and text boxes keep their focus.
import { CHECK_LABELS, DAYS, DAYS_SHORT, DEFAULT_PERIOD, LIMITS, PERIODS } from '../config.js';
import { addDays, fromKey, prevKey } from '../dates.js';
import { $, cls, esc } from '../dom.js';
import { confetti } from './confetti.js';
import { say } from './dialogs.js';
import { editableItems, ensureWeek, itemsOf, weekOf } from '../store.js';
import { bindCard, cardHtml } from './itemCard.js';
import {
  activeDays, checkState, newItem, checksOf, dayOn, doneIn, elapsedDays, ensureChecks, nextCheck, periodOf, startValue, todayIndexIn,
} from '../week.js';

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

export function createGrid({ store, sync, summary, sound, edit, onAddFirst, onItemsChanged }) {
  const rowsEl = $('#rows');
  const openNotes = new Set(); // rows whose start/end fields are unfolded on small screens

  function rowHtml(item, index, view) {
    const { week, prevWeek, todayIdx, elapsed, items } = view;
    const checks = checksOf(week, item.id);
    const period = periodOf(item.period);
    const colour = `--pc:var(--p-${period});--i:${index}`;
    const open = openNotes.has(item.id);
    const notes = item.track
      ? notesHtml(startValue(week, prevWeek, item.id), (week && week.end[item.id]) || '', open)
      : '';
    return `<article class="${cls('row', !item.track && 'notrack', open && 'open')}" data-id="${esc(item.id)}" style="${colour}">
        <div class="r-name"><h4>${esc(item.name)}</h4></div>
        <div class="r-days">${checks.map((v, day) => cellHtml(item, day, v, todayIdx, elapsed)).join('')}</div>
        ${notes}
        <div class="r-count"><b>${doneIn(item, checks)}</b> / ${activeDays(item)}</div>
      </article>`;
  }

  // The open inline add card: { week, period, at, item }. It lives under one period header until saved or cancelled.
  let adding = null;
  const draftOpenDays = new Set();
  const slotHtml = () => `<div class="add-slot">${cardHtml(adding.item, edit.pushUi.itemState(adding.item.id), draftOpenDays.has(adding.item.id), { add: true, locked: true })}</div>`;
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
      html += rowHtml(item, i, view);
    });
    emptiesBefore(null, items.length, items.length);
    return html;
  }

  function openAdd(button) {
    const list = itemsOf(store);
    if (list.length >= LIMITS.MAX_ITEMS) return;
    const at = +button.dataset.add, period = button.closest('.period').dataset.p;
    const same = adding && adding.at === at && adding.period === period;
    if (adding) cancelAdd(false);
    if (same) return render(false);
    startAdd(period, at);
  }
  function startAdd(period, at) {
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
    if (list.length >= LIMITS.MAX_ITEMS) return say('وصلت للحد الأقصى للمهام. احذف مهمة لإضافة غيرها.');
    item.name = name;
    list.splice(Math.min(adding.at, list.length), 0, item);
    draftOpenDays.delete(item.id);
    adding = null;
    sync.markItemsDirty(store.cur);
    onItemsChanged();
  }
  const refreshSlot = () => { const slot = rowsEl.querySelector('.add-slot'); if (slot && adding) slot.outerHTML = slotHtml(); };
  bindCard(rowsEl, {
    itemById: id => (adding && adding.item.id === id ? adding.item : null),
    changed() { const input = rowsEl.querySelector('.add-slot input.bad'); if (input && adding.item.name.trim()) input.classList.remove('bad'); },
    rerender: refreshSlot,
    afterBell: refreshSlot,
    openDays: draftOpenDays,
    pushUi: edit.pushUi,
    onAction: action => (action === 'save' ? saveAdd() : cancelAdd()),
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
    row.querySelector('.r-count b').textContent = doneIn(item, checks);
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
    const toggle = e.target.closest('.note-tg');
    if (toggle) return toggleNotes(toggle);
    const button = e.target.closest('button.cb');
    if (button) cycleCheck(button);
  });
  // Enter saves the inline card, Escape cancels it.
  rowsEl.addEventListener('keydown', e => {
    if (!adding || !e.target.closest('.add-slot')) return;
    if (e.key === 'Enter' && e.target.matches('input[type=text]')) { e.preventDefault(); saveAdd(); }
    else if (e.key === 'Escape') { e.stopPropagation(); cancelAdd(); }
  });
  rowsEl.addEventListener('input', e => {
    const input = e.target.closest('input[data-f]');
    if (input) editNote(input);
  });

  function clear() {
    $('#head').innerHTML = '';
    rowsEl.innerHTML = '';
    openNotes.clear();
    adding = null;
  }

  return { render, clear };
}
