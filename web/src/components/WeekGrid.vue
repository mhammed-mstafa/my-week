<script setup>
// The habits x days grid. Rows sit under one header per period, each header carrying its own "+" that opens the
// inline item card; the row's ⋮ menu edits, reminds or deletes, and the grip drags the row to another place.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, toRaw } from 'vue';
import {
  CHECK_LABELS, DAYS, DAYS_SHORT, DEFAULT_PERIOD, LIMITS, MOON_RADIUS, PERIODS, activeDays, activeOnDay, addDays, checkState, checksOf,
  confetti, dayOn, doneByDay, doneIn, dropTarget, editableItems, ensureChecks, ensureWeek, fromKey, itemsOf, moonPath, moveItem, newItem,
  nextCheck, periodOf, placeInPeriod, prevKey, startValue, todayIndexIn, weekOf,
} from '@/lib/legacy.js';
import { ask, say } from '@/lib/dialogs.js';
import { initPush, itemState, setItemTime, toggleItem } from '@/lib/pushUi.js';
import { toTime } from '@/lib/push.js';
import { sound } from '@/lib/sound.js';
import ItemCard from '@/components/ItemCard.vue';
import { useSession } from '@/stores/session.js';

const emit = defineEmits(['add-first']);
const session = useSession();
const nb = session.notebook;
const rowsEl = ref(null);
const openNotes = reactive(new Set()); // rows whose start/end fields are unfolded on small screens
const openDays = reactive(new Set()); // item cards whose day chips are unfolded
const adding = ref(null); // { period, at, item } - the open inline add card
const editing = ref(null); // { id, item } - an existing row opened as a card; edits live on a copy
const menu = ref(null); // { id, style }
const pop = ref(null); // { id, style }
const drag = ref(null); // { id, y, startY, startScroll }
const drop = ref(null); // { period, at } - where the insertion line is drawn
const dropHead = ref(null); // period whose header lights up as the target (a group with no rows)

const LIMIT_MSG = 'وصلت للحد الأقصى للمهام. احذف مهمة لإضافة غيرها.';
const s = computed(() => session.summaryData);
const todayIdx = computed(() => { session.tick; return todayIndexIn(nb.cur); });
const prevWeek = computed(() => weekOf(nb, prevKey(nb.cur)));
const firstDay = computed(() => fromKey(nb.cur));
const items = computed(() => itemsOf(nb));

const cellLabel = (item, day, value) => `${item.name} — ${DAYS[day]}: ${CHECK_LABELS[value]}`;
const notesPreview = (start, end) => {
  if (!start && !end) return 'أين بدأت؟ أين وصلت؟';
  return [start && `بدأت: ${start}`, end && `وصلت: ${end}`].filter(Boolean).join(' · ');
};
const rem = id => itemState(id);

const rowView = (item, index) => {
  const list = s.value.items, week = s.value.week;
  const period = periodOf(item.period);
  return {
    item, period,
    colour: `--pc:var(--p-${period});--i:${index}`,
    checks: checksOf(week, item.id),
    start: item.track ? startValue(week, prevWeek.value, item.id) : null,
    end: (week && week.end[item.id]) || '',
  };
};
const rows = computed(() => s.value.items.map(rowView));

// Rows grouped under a header per run of one period; a period with no rows still gets its header (and "+")
// at its place in the usual order, so an item can be added to any period.
const groups = computed(() => {
  const list = rows.value, order = Object.keys(PERIODS);
  const present = new Set(list.map(r => r.period));
  const shown = new Set(), out = [];
  const emptiesBefore = (period, at, i) => {
    const limit = period ? order.indexOf(period) : order.length;
    order.forEach((p, k) => {
      if (k < limit && !present.has(p) && !shown.has(p)) { shown.add(p); out.push({ period: p, at, i, rows: [] }); }
    });
  };
  list.forEach((r, i) => {
    if (!i || list[i - 1].period !== r.period) {
      emptiesBefore(r.period, i, i);
      let end = i;
      while (end + 1 < list.length && list[end + 1].period === r.period) end++;
      out.push({ period: r.period, at: end + 1, i, rows: [] });
    }
    out[out.length - 1].rows.push(r);
  });
  emptiesBefore(null, list.length, list.length);
  return out;
});

const isAdding = g => !!adding.value && adding.value.period === g.period && adding.value.at === g.at;
const isLine = (g, at) => !!drop.value && drop.value.period === g.period && drop.value.at === at;
const dragStyle = r => (drag.value && drag.value.id === r.item.id
  ? { transform: `translateY(${drag.value.y - drag.value.startY + (window.scrollY - drag.value.startScroll)}px) scale(1.02)` }
  : null);
const shownTime = t => {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

function cycle(item, day) {
  if (!dayOn(item, day)) return;
  const checks = ensureChecks(ensureWeek(nb, nb.cur), item.id);
  const before = s.value.percent;
  checks[day] = nextCheck(checks[day]);
  session.sync.markDirty(nb.cur, 'checks', item.id);
  const after = session.summaryData;
  if (after.percent === 100 && before < 100 && after.total > 0) {
    sound.play('celebrate');
    confetti();
  } else if (checks[day] === 1) sound.play('check');
  else if (checks[day] === 2) sound.play('missed');
}
function editNote(item, field, value, el) {
  ensureWeek(nb, nb.cur)[field][item.id] = value;
  el.classList.remove('inh');
  session.sync.markDirty(nb.cur, field, item.id);
}
function toggleNotes(id) {
  if (openNotes.has(id)) openNotes.delete(id);
  else openNotes.add(id);
}
function toggleDraftDays(id) {
  if (openDays.has(id)) openDays.delete(id);
  else openDays.add(id);
}

// ---- the inline add card ----
async function focusCard() {
  await nextTick();
  const input = rowsEl.value?.querySelector('.add-slot input[type=text]');
  input?.focus();
  input?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}
function startAdd(period = DEFAULT_PERIOD, at = 0) {
  if (itemsOf(nb).length >= LIMITS.MAX_ITEMS) return say(LIMIT_MSG);
  if (editing.value) cancelEdit(false);
  initPush();
  adding.value = { period, at, item: newItem('', period) };
  return focusCard();
}
function cancelAdd(redraw = true) {
  const draft = adding.value;
  if (!draft) return;
  // A reminder set on the draft is saved by item id: switch it off again so nothing is left behind.
  if (itemState(draft.item.id).on) toggleItem(draft.item.id);
  openDays.delete(draft.item.id);
  if (redraw) adding.value = null;
}
function saveAdd() {
  const draft = adding.value;
  if (!draft) return; // a second tap on a card that was already saved
  const item = draft.item, name = item.name.trim();
  if (!name) { const input = rowsEl.value?.querySelector('.add-slot input[type=text]'); input?.classList.add('bad'); input?.focus(); return; }
  const list = editableItems(nb, nb.cur);
  if (list.length >= LIMITS.MAX_ITEMS) return say(LIMIT_MSG);
  item.name = name;
  list.splice(Math.min(draft.at, list.length), 0, item);
  openDays.delete(item.id);
  adding.value = null;
  session.sync.markItemsDirty(nb.cur);
}
const toggleAdd = g => (isAdding(g) ? cancelAdd() : startAdd(g.period, g.at));
// Enter saves the open card, Escape cancels it (and keeps the key from reaching anything behind the grid).
function onRowsKey(e) {
  if (!(adding.value || editing.value) || !e.target.closest('.add-slot')) return;
  if (e.key === 'Enter' && e.target.matches('input[type=text]')) {
    e.preventDefault();
    if (editing.value) saveEdit(); else saveAdd();
  } else if (e.key === 'Escape') {
    e.stopPropagation();
    if (editing.value) cancelEdit(); else cancelAdd();
  }
}

// ---- editing a row in place ----
function startEdit(id) {
  const item = itemsOf(nb).find(x => x.id === id);
  if (!item) return;
  if (adding.value) cancelAdd(false);
  if (editing.value) cancelEdit(false);
  initPush();
  closeMenu();
  closePop();
  editing.value = { id, item: structuredClone(toRaw(item)) };
  return focusCard();
}
function cancelEdit(redraw = true) {
  const draft = editing.value;
  if (!draft) return;
  openDays.delete(draft.id);
  if (redraw) editing.value = null;
}
function saveEdit() {
  const draft = editing.value;
  if (!draft) return;
  const name = draft.item.name.trim();
  if (!name) { const input = rowsEl.value?.querySelector('.add-slot input[type=text]'); input?.classList.add('bad'); input?.focus(); return; }
  const list = editableItems(nb, nb.cur), item = list.find(x => x.id === draft.id);
  if (!item) return cancelEdit();
  const moved = periodOf(item.period) !== periodOf(draft.item.period);
  Object.assign(item, { name, period: draft.item.period, days: draft.item.days, track: draft.item.track });
  if (moved) placeInPeriod(list, item); // the row joins the end of its new period
  openDays.delete(draft.id);
  editing.value = null;
  session.sync.markItemsDirty(nb.cur);
}
async function removeItem(id) {
  closeMenu();
  closePop();
  if (!await ask('حذف هذه المهمة من هذا الأسبوع؟ (بياناته السابقة تبقى محفوظة)', 'حذف المهمة', true)) return;
  // Look it up again: the list may have changed while the question was open.
  const list = editableItems(nb, nb.cur), at = list.findIndex(x => x.id === id);
  if (at < 0) return;
  list.splice(at, 1);
  session.sync.markItemsDirty(nb.cur);
}

// ---- reminders ----
async function bellOf(id) {
  const was = itemState(id).on;
  const changed = await toggleItem(id);
  if (!changed && itemState(id).on === was) await say('تعذّر ضبط التذكير. تأكد إن المتصفح سامح بالإشعارات للموقع.');
  if (adding.value || editing.value) await nextTick();
}
async function toggleReminder(id) {
  closeMenu();
  await bellOf(id);
}

// ---- the bell popover: shows the reminder time above the bell ----
function closePop() { pop.value = null; }
async function openPop(id, event) {
  if (!itemState(id).on) return;
  closeMenu();
  const row = event.currentTarget.closest('.row'), button = event.currentTarget;
  pop.value = { id, style: {} };
  await nextTick();
  const el = rowsEl.value?.querySelector('.bell-pop');
  if (!el) return;
  const bc = button.offsetLeft + button.offsetWidth / 2;
  el.style.bottom = `${row.clientHeight - button.offsetTop + 6}px`;
  el.style.left = `${Math.max(4, Math.min(bc - el.offsetWidth / 2, row.clientWidth - el.offsetWidth - 4))}px`;
  el.style.setProperty('--ax', `${bc - parseFloat(el.style.left)}px`);
}
function bellTap(id, event) {
  if (pop.value && pop.value.id === id) return closePop();
  return openPop(id, event);
}

// ---- the row menu (⋮) ----
function closeMenu() { menu.value = null; }
async function openMenu(id, event) {
  const reopen = !!menu.value && menu.value.id === id;
  closeMenu();
  closePop();
  if (reopen) return;
  const row = event.currentTarget.closest('.row'), button = event.currentTarget;
  menu.value = { id, style: {} };
  await nextTick();
  const el = rowsEl.value?.querySelector('.row-menu');
  if (!el) return;
  el.style.top = `${button.offsetTop + button.offsetHeight + 4}px`;
  // Under its button, kept inside the row.
  el.style.left = `${Math.max(0, Math.min(button.offsetLeft, row.clientWidth - el.offsetWidth))}px`;
  el.querySelector('button')?.focus();
}
function onDocClick(e) {
  if (menu.value && !e.target.closest('.row-menu, [data-menu]')) closeMenu();
  if (pop.value && !e.target.closest('.bell-pop, [data-bell]')) closePop();
}
function onDocKey(e) { if (e.key === 'Escape') { closeMenu(); closePop(); } }

// ---- drag a row by its handle ----
// The row follows the finger, a gold line shows where it lands, and the page scrolls when the finger nears an edge.
// Dropping among another period's rows moves it into that period.
const HEADER_CLASS = 'period';
let dragEnd = null;
function layoutNow() {
  const groupsNow = [];
  let cur = null;
  for (const el of rowsEl.value.children) {
    if (el.classList.contains('drop-line')) continue;
    if (el === dragEnd?.rowEl) continue;
    if (el.classList.contains(HEADER_CLASS)) {
      const b = el.getBoundingClientRect();
      cur = { period: el.dataset.p, top: b.top, rows: [], bottom: b.bottom };
      groupsNow.push(cur);
    } else if (el.classList.contains('row') && cur) {
      const b = el.getBoundingClientRect();
      cur.rows.push(b.top + b.height / 2);
      cur.bottom = b.bottom;
    }
  }
  return groupsNow;
}
function onGripDown(e, item) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  if (adding.value || editing.value) return; // a card is open: the rows and the list would no longer line up
  closeMenu();
  closePop();
  const grip = e.currentTarget, rowEl = grip.closest('.row');
  const list = editableItems(nb, nb.cur), from = list.findIndex(x => x.id === item.id);
  if (from < 0) return;
  let y = e.clientY, raf = 0, to = from, forced = null;
  dragEnd = { rowEl, item };
  grip.setPointerCapture(e.pointerId);
  drag.value = { id: item.id, y, startY: e.clientY, startScroll: window.scrollY };
  document.body.classList.add('dragging');
  // Put the insertion line where the row would land, and light up the header of a group that has no rows of its
  // own: there the header is the target, so it has to say so.
  function place() {
    const groupsNow = layoutNow();
    if (!groupsNow.length) { drop.value = null; return; }
    const hit = dropTarget(groupsNow, y);
    to = hit.to;
    forced = hit.period;
    drop.value = { period: hit.period, at: hit.row >= 0 ? hit.row : hit.end ? 'end' : 'head' };
    dropHead.value = !hit.end && hit.row < 0 ? hit.period : (hit.end && !groupsNow[hit.group].rows.length ? hit.period : null);
    if (drag.value) drag.value.y = y;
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
    drag.value = null;
    drop.value = null;
    dropHead.value = null;
    const done = dragEnd;
    dragEnd = null;
    if (!commit || !forced || !done) return;
    // The anchor already names the period: it is the group whose header or row the line is drawn at.
    const it = list[from];
    if (!moveItem(list, from, to) && forced === it.period) return;
    it.period = forced;
    session.sync.markItemsDirty(nb.cur);
  };
  const up = () => finish(true), cancel = () => finish(false);
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', up);
  grip.addEventListener('pointercancel', cancel);
  place();
  tick();
}

onMounted(() => {
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick);
  document.removeEventListener('keydown', onDocKey);
});

const counts = computed(() => doneByDay(s.value.items, s.value.week));
const bars = computed(() => DAYS.map((day, i) => {
  const count = counts.value[i];
  const tracked = activeOnDay(s.value.items, i);
  return { day, count, today: i === todayIdx.value, d: moonPath(tracked ? count / tracked : 0), label: i >= s.value.elapsed && !count ? '' : count };
}));
const stats = computed(() => s.value);
defineExpose({ startAdd });
</script>

<template>
  <section class="board" aria-label="شبكة الأسبوع">
    <p class="legend">
      <span>اضغط الدائرة:</span>
      <span class="lg"><i class="lg-dot s1" />أنجزت</span> ←
      <span class="lg"><i class="lg-dot s2" />فاتني</span> ←
      <span class="lg"><i class="lg-dot s0" />فارغة</span>
    </p>
    <div id="head" class="days-head">
      <div class="h-name">المهمة</div>
      <div class="dh">
        <span v-for="(day, i) in DAYS" :key="i" :class="{ today: i === todayIdx }">
          <b class="f">{{ day }}</b><b class="s">{{ DAYS_SHORT[i] }}</b><small>{{ addDays(firstDay, i).getDate() }}</small>
        </span>
      </div>
      <div class="h-start">بداية الأسبوع</div><div class="h-end">نهاية الأسبوع</div><div class="h-cnt">العدد</div>
    </div>
    <div id="rows" ref="rowsEl" :key="session.rowsKey" :class="{ enter: session.animateRows }" @keydown="onRowsKey">
      <div v-if="!rows.length && !adding" class="empty">
        <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
        <p>دفترك فارغ. أضف أول مهمة، وليكن شيئًا صغيرًا تفعله كل يوم.</p>
        <button id="emptyAdd" class="btn primary" type="button" @click="startAdd(DEFAULT_PERIOD, 0)">
          <i class="ph-bold ph-plus" /> أضف أول مهمة
        </button>
      </div>
      <template v-for="g in groups" :key="g.period">
        <h3
          class="period" :class="{ quiet: !g.rows.length && !isAdding(g), 'drop-target': dropHead === g.period }"
          :style="`--pc:var(--p-${g.period});--i:${g.i}`" :data-p="g.period"
        >
          {{ PERIODS[g.period] }}
          <button
            type="button" class="p-add" :class="{ on: isAdding(g) }" :data-add="g.at" :aria-expanded="isAdding(g)"
            :aria-label="isAdding(g) ? 'إلغاء الإضافة' : `أضف مهمة في ${PERIODS[g.period]}`" @click="toggleAdd(g)"
          ><i class="ph-bold" :class="isAdding(g) ? 'ph-x' : 'ph-plus'" /></button>
        </h3>
        <div v-if="isAdding(g)" class="add-slot">
          <ItemCard
            :item="adding.item" :rem="rem(adding.item.id)" :days-open="openDays.has(adding.item.id)" add locked
            @changed="() => {}" @days="toggleDraftDays(adding.item.id)" @bell="bellOf(adding.item.id)"
            @time="v => setItemTime(adding.item.id, v)" @save="saveAdd" @cancel="cancelAdd()"
          />
        </div>
        <template v-for="(r, ri) in g.rows" :key="r.item.id">
          <div v-if="isLine(g, ri)" class="drop-line" />
          <div v-if="editing && editing.id === r.item.id" class="add-slot" :style="`--pc:var(--p-${periodOf(editing.item.period)})`">
            <ItemCard
              :item="editing.item" :rem="rem(editing.id)" :days-open="openDays.has(editing.id)" add save-label="حفظ"
              @changed="() => {}" @days="toggleDraftDays(editing.id)" @bell="bellOf(editing.id)"
              @time="v => setItemTime(editing.id, v)" @save="saveEdit" @cancel="cancelEdit()"
            />
          </div>
          <article
            v-else class="row" :class="{ notrack: !r.item.track, open: openNotes.has(r.item.id), lifted: drag && drag.id === r.item.id }"
            :data-id="r.item.id" :style="[r.colour, dragStyle(r)]"
          >
            <div class="r-name">
              <button type="button" class="grip" aria-label="اسحب لتغيير الترتيب" @pointerdown="onGripDown($event, r.item)">
                <i class="ph-bold ph-dots-six-vertical" />
              </button>
              <h4>{{ r.item.name }}</h4>
              <button
                v-if="rem(r.item.id).on" type="button" class="r-bell on" data-bell aria-haspopup="dialog"
                :aria-expanded="pop && pop.id === r.item.id" :aria-label="`تذكير ${r.item.name}`"
                @click="bellTap(r.item.id, $event)"
              ><i class="ph-bold ph-bell-ringing" /></button>
              <button
                type="button" class="r-menu" data-menu aria-haspopup="menu" :aria-expanded="menu && menu.id === r.item.id"
                :aria-label="`خيارات ${r.item.name}`" @click="openMenu(r.item.id, $event)"
              ><i class="ph-bold ph-dots-three-vertical" /></button>
              <div class="r-count m"><b>{{ doneIn(r.item, r.checks) }}</b> / {{ activeDays(r.item) }}</div>
            </div>
            <div class="r-days">
              <template v-for="(v, day) in r.checks" :key="day">
                <div v-if="!dayOn(r.item, day)" class="dc off" :class="{ today: day === todayIdx }"><span class="cb s0" aria-hidden="true" /></div>
                <div v-else class="dc" :class="{ today: day === todayIdx, future: day >= s.elapsed }">
                  <button class="cb" :class="'s' + checkState(v)" :data-d="day" :aria-label="cellLabel(r.item, day, checkState(v))" @click="cycle(r.item, day)">
                    <i class="ph-bold ph-check ck" /><i class="ph-bold ph-minus x" />
                  </button>
                </div>
              </template>
            </div>
            <template v-if="r.item.track">
              <button class="note-tg" type="button" :aria-expanded="openNotes.has(r.item.id)" @click="toggleNotes(r.item.id)">
                <i class="ph ph-pencil-simple-line" /><span>{{ notesPreview(r.start.value, r.end) }}</span><i class="ph-bold ph-caret-down" />
              </button>
              <label class="fld st"><span>بداية الأسبوع</span>
                <input
                  type="text" data-f="start" :maxlength="LIMITS.MAX_TEXT" :class="{ inh: r.start.inherited }" :value="r.start.value"
                  placeholder="أين بدأت؟" :title="r.start.inherited ? 'مأخوذة من نهاية الأسبوع الماضي' : null"
                  @input="editNote(r.item, 'start', $event.target.value, $event.target)"
                >
              </label>
              <label class="fld en"><span>نهاية الأسبوع</span>
                <input
                  type="text" data-f="end" :maxlength="LIMITS.MAX_TEXT" :value="r.end" placeholder="أين وصلت؟"
                  @input="editNote(r.item, 'end', $event.target.value, $event.target)"
                >
              </label>
            </template>
            <div class="r-count"><b>{{ doneIn(r.item, r.checks) }}</b> / {{ activeDays(r.item) }}</div>
            <div v-if="pop && pop.id === r.item.id" class="bell-pop" role="dialog" :style="pop.style">
              <span>وقت التذكير</span><b dir="ltr">{{ shownTime(toTime(rem(r.item.id))) }}</b>
            </div>
            <div v-if="menu && menu.id === r.item.id" class="row-menu" role="menu" :style="menu.style">
              <button type="button" role="menuitem" data-m="edit" @click="startEdit(r.item.id)">
                <i class="ph ph-pencil-simple" /><span>تعديل</span>
              </button>
              <button type="button" role="menuitem" data-m="remind" @click="toggleReminder(r.item.id)">
                <i class="ph" :class="rem(r.item.id).on ? 'ph-bell-slash' : 'ph-bell'" />
                <span>{{ rem(r.item.id).on ? 'إلغاء التذكير' : 'تذكير' }}</span>
              </button>
              <button type="button" role="menuitem" class="danger" data-m="del" @click="removeItem(r.item.id)">
                <i class="ph ph-trash" /><span>حذف</span>
              </button>
            </div>
          </article>
        </template>
        <div v-if="isLine(g, 'end')" class="drop-line" />
      </template>
    </div>
    <slot />
    <div class="rhythm">
      <h3>إيقاع الأسبوع</h3>
      <div id="bars" class="bars">
        <div v-for="(b, i) in bars" :key="i" class="bar" :class="{ today: b.today, empty: b.count === 0 }"><em>{{ b.label }}</em>
          <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="moon-dark" cx="50" cy="50" :r="MOON_RADIUS" /><path class="moon-lit" :d="b.d" /></svg>
          <span>{{ b.day }}</span></div>
      </div>
      <div id="stats" class="stats">
        <div v-if="stats.best" class="stat good"><span>الأقوى</span><strong>{{ stats.best.name }}</strong></div>
        <div v-if="stats.worst" class="stat"><span>يحتاج عناية</span><strong>{{ stats.worst.name }}</strong></div>
        <div v-if="stats.trackedCount" class="stat"><span>نهايات مكتوبة</span><strong>{{ stats.endsWritten }} من {{ stats.trackedCount }}</strong></div>
      </div>
    </div>
  </section>
</template>
