<script setup>
// The per-day section under the grid: pick a day, pick what it holds (notes, time log or work sessions).
// The time log is one compact capsule per period with its note as bullets under it; the work sessions carry the
// day's goal bar, because the goal is measured on sessions.
import { computed, nextTick, reactive, ref, watch } from 'vue';
import {
  BOX, BREAK_DEFAULT_MIN, BREAK_STEP_MIN, BULLET, DAYS, DAYS_SHORT, DAY_TYPES, LIMITS, LOG_ERRORS, MESSAGES, SESSION_DEFAULT_MIN,
  SESSION_STEP_MIN, addDays, addToList, checkLogEdit, continueList, dayId, dayNum, dayOf, daySummary, defaultDay, durationWords, ensureDay,
  ensureWeek, fromKey, goalMinutes, groupSessions, isDayType, logGaps, logMinutes, newBreak, newLogRow, newSession, noteLines,
  parseMinutes,
  sessionStats, toMinutes, toggleMark, toggleSession, toggleTick, todayIndexIn, weekOf,
} from '@/lib/legacy.js';
import { sound } from '@/lib/sound.js';
import { useSession } from '@/stores/session.js';

const emit = defineEmits(['share-day']);
const session = useSession();
const nb = session.notebook;
const ERROR_MS = 4000;
const UNDO_MS = 6000;
const NOTE_PREVIEW = 3;
const PRESETS = { s: [15, 25, 45, 60, 90], b: [5, 10, 15, 20] };
const STEP = { s: SESSION_STEP_MIN, b: BREAK_STEP_MIN };

const selected = ref(0);
const pend = reactive({ s: SESSION_DEFAULT_MIN, b: BREAK_DEFAULT_MIN });
const pick = ref(null);
const error = ref('');
const notesEl = ref(null);
const root = ref(null);
const menu = ref(null); // the time row whose ⋮ menu is open
const typing = ref(null); // the note being typed in
const unfolded = reactive(new Set()); // long notes opened with "عرض المزيد"
const undo = ref(null); // { row, at } kept for the undo button until the toast goes away
let errorTimer = 0;
let undoTimer = 0;

// Opening another week starts on today (or its first day); redrawing the same week keeps the chosen day.
watch(() => nb.cur, cur => {
  selected.value = defaultDay(todayIndexIn(cur));
  pick.value = null;
  menu.value = null;
  typing.value = null;
  unfolded.clear();
}, { immediate: true });

const week = computed(() => weekOf(nb, nb.cur));
// dayOf() checks for the key with hasOwnProperty, which Vue can't track: read the slot first so adding it re-renders.
const slot = i => { const w = week.value; return w && w.day && w.day[dayId(i)]; };
const day = computed(() => { slot(selected.value); return dayOf(week.value, selected.value); });
const first = computed(() => fromKey(nb.cur));
const today = computed(() => { session.tick; return todayIndexIn(nb.cur); });
const chips = computed(() => DAYS.map((name, i) => { slot(i); return { i, name, note: daySummary(dayOf(week.value, i)) }; }));
const future = computed(() => selected.value >= session.summaryData.elapsed);
const goal = computed(() => goalMinutes(nb));
const edit = () => ensureDay(ensureWeek(nb, nb.cur), selected.value);
const saved = () => session.sync.markDirty(nb.cur, 'day', dayId(selected.value));

function showError(message) {
  error.value = message;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => { error.value = ''; }, ERROR_MS);
}

function chooseDay(i) {
  selected.value = i;
  pick.value = null;
  menu.value = null;
  typing.value = null;
  unfolded.clear();
}
function pickType(type) {
  if (!isDayType(type) || type === day.value.t) return;
  edit().t = type;
  saved();
  menu.value = null;
  typing.value = null;
}

// ---- notes ----
function formatNotes(area, change) {
  if (!change) return;
  area.value = change.text;
  area.setSelectionRange(change.caret, change.caret);
  edit().n = area.value;
  saved();
}
function notesAction(act) {
  const area = notesEl.value;
  if (!area) return;
  area.focus();
  const { value, selectionStart: at } = area;
  if (act === 'bullet') formatNotes(area, toggleMark(value, at, BULLET));
  else if (act === 'box') formatNotes(area, toggleMark(value, at, BOX));
  else formatNotes(area, toggleTick(value, at));
}
function onNotes(e) { edit().n = e.target.value; saved(); }
function onNotesKey(e) {
  const area = e.target;
  if (e.key !== 'Enter' || e.isComposing || area.selectionStart !== area.selectionEnd) return;
  const change = continueList(area.value, area.selectionStart);
  if (!change) return;
  e.preventDefault();
  formatNotes(area, change);
}

// ---- the time log: one capsule per period, its note as bullets underneath ----
const gaps = computed(() => (day.value.t === 'log' ? logGaps(day.value.l) : []));
const gapOf = i => gaps.value[i - 1] || 0;
const rowMinutes = r => {
  const s = toMinutes(r.s), e = toMinutes(r.e);
  return s !== null && e !== null && e > s ? e - s : 0;
};
// Each number stays glued to its word, so a narrow row can only break between "3 ساعات" and "و46 دقيقة".
const durParts = mins => {
  if (!mins) return { head: '', tail: '' };
  const words = durationWords(mins).split(' ');
  const i = words.findIndex(w => /^و\d/.test(w));
  return i > 0 ? { head: words.slice(0, i).join(' '), tail: words.slice(i).join(' ') } : { head: '', tail: words.join(' ') };
};
const linesOf = text => noteLines(text);
const shownLines = i => (unfolded.has(i) ? linesOf(day.value.l[i]?.x) : linesOf(day.value.l[i]?.x).slice(0, NOTE_PREVIEW));
const hasMore = i => linesOf(day.value.l[i]?.x).length > NOTE_PREVIEW;
const toggleMore = i => (unfolded.has(i) ? unfolded.delete(i) : unfolded.add(i));

async function addLog() {
  const d = edit();
  if (d.l.length >= LIMITS.MAX_LOG_ROWS) return;
  d.l.push(newLogRow(d.l));
  saved();
  menu.value = null;
  typing.value = null;
  await nextTick();
  const rows = root.value.querySelectorAll('.db-entry'), last = rows[rows.length - 1];
  if (last) last.querySelector(last.querySelector('[data-f=s]').value ? '[data-f=e]' : '[data-f=s]').focus();
}
function deleteLog(i) {
  const d = edit(), removed = d.l[i];
  if (!removed) return;
  d.l.splice(i, 1);
  saved();
  menu.value = null;
  unfolded.delete(i);
  showUndo(removed, i);
}
function showUndo(row, at) {
  undo.value = { row, at };
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undo.value = null; }, UNDO_MS);
}
function doUndo() {
  const kept = undo.value;
  if (!kept) return;
  const d = edit();
  d.l.splice(Math.min(kept.at, d.l.length), 0, kept.row);
  saved();
  undo.value = null;
  clearTimeout(undoTimer);
}
function editLog(e, i, field, box) {
  const input = e.target, d = edit(), row = d.l[i];
  if (!row) return;
  if (field !== 'x') {
    const problem = checkLogEdit(d.l, i, field, input.value);
    if (problem) {
      input.value = row[field] || ''; // refused: keep what was there
      showError(LOG_ERRORS[problem]);
      return;
    }
  }
  row[field] = input.value;
  saved();
  if (box) {
    box.style.height = 'auto';
    box.style.height = box.scrollHeight + 'px';
  }
}
function startTyping(i) { typing.value = i; menu.value = null; }
function stopTyping() { typing.value = null; }
const noteBox = async i => { typing.value = i; await nextTick(); const el = root.value.querySelector(`.db-note-box[data-i="${i}"]`); el?.focus(); };

// ---- work sessions ----
function addSession(kind) {
  const minutes = parseMinutes(pend[kind]);
  if (minutes === null) return showError(`اكتب عدد دقائق من 1 إلى ${LIMITS.MAX_SESSION_MIN}`);
  const d = edit();
  if (kind === 'b' && !d.w.length) return; // a break needs something before it
  if (!addToList(d.w, kind === 'b' ? newBreak(minutes) : newSession(minutes))) return;
  pick.value = null;
  saved();
}
function step(kind, delta) { pend[kind] = Math.min(LIMITS.MAX_SESSION_MIN, Math.max(1, pend[kind] + delta * STEP[kind])); }
function tickSession(i) {
  const d = edit();
  if (toggleSession(d.w, i)) {
    saved();
    if (d.w[i].d === 1) sound.play('check');
  }
}
function delSession(i) { edit().w.splice(i, 1); saved(); }

// Groups of sessions are panels; a break is a line below its group; the "+" ring is always inside the last group.
const sessionView = computed(() => {
  const d = day.value;
  if (d.t !== 'sessions') return null;
  const segs = groupSessions(d.w);
  const endsWithSet = segs.length > 0 && segs[segs.length - 1].type === 'set';
  if (!endsWithSet) segs.push({ type: 'set', items: [] });
  return { stats: sessionStats(d.w), segs, lastSet: segs.length - 1, full: d.w.length >= LIMITS.MAX_SESSIONS, any: d.w.length > 0 };
});
const goalPct = computed(() => (goal.value ? Math.min(100, Math.round((sessionView.value.stats.minutes / goal.value) * 100)) : 0));
const logMins = computed(() => (day.value.t === 'log' ? logMinutes(day.value.l) : 0));
const shareTitle = computed(() => (future.value ? MESSAGES.DAY_SHARE_FUTURE : ''));
const arrowLabels = k => (STEP[k] === 1 ? ['زيادة دقيقة', 'إنقاص دقيقة'] : [`زيادة ${STEP[k]} دقائق`, `إنقاص ${STEP[k]} دقائق`]);
</script>

<template>
  <section id="daybook" ref="root" class="daybook" aria-label="قسم اليوم">
    <div class="db-bar">
      <h3>قسم اليوم</h3>
      <button type="button" class="btn compact db-share" :disabled="future" :title="shareTitle" @click="emit('share-day', selected)"><i class="ph ph-share-network" /> مشاركة اليوم</button>
    </div>
    <div class="db-days" role="group" aria-label="اليوم">
      <button v-for="c in chips" :key="c.i" type="button" class="db-day" :class="{ today: c.i === today, has: c.note }" :data-day="c.i"
        :aria-pressed="c.i === selected" :aria-label="c.name + (c.note ? ': ' + c.note : '')" @click="chooseDay(c.i)">
        <b class="f">{{ c.name }}</b><b class="s">{{ DAYS_SHORT[c.i] }}</b><small>{{ addDays(first, c.i).getDate() }}</small><i aria-hidden="true" />
      </button>
    </div>
    <div class="seg" role="group" aria-label="نوع قسم اليوم">
      <button v-for="(label, key) in DAY_TYPES" :key="key" type="button" class="day-chip" :data-type="key" :aria-pressed="key === day.t" @click="pickType(key)">{{ label }}</button>
    </div>
    <div class="db-body">
      <template v-if="day.t === 'notes'">
        <div class="db-tools" role="toolbar" aria-label="تنسيق الملاحظات" @pointerdown.prevent>
          <button type="button" class="sm-btn" aria-label="نقطة" @click="notesAction('bullet')"><i class="ph-bold ph-list-bullets" /></button>
          <button type="button" class="sm-btn" aria-label="خانة اختيار" @click="notesAction('box')"><i class="ph-bold ph-check-square" /></button>
          <button type="button" class="sm-btn" aria-label="تحديد الخانة أو إلغاؤها" @click="notesAction('tick')"><i class="ph-bold ph-checks" /></button>
        </div>
        <textarea ref="notesEl" class="db-notes" data-n rows="9" :maxlength="LIMITS.MAX_DAY_NOTES" placeholder="اكتب ملاحظات يومك هنا…" aria-label="ملاحظات اليوم" :value="day.n" @input="onNotes" @keydown="onNotesKey" />
      </template>

      <template v-else-if="day.t === 'log'">
        <div class="db-rows">
          <template v-for="(r, i) in day.l" :key="i">
            <div v-if="gapOf(i)" class="db-gap" :aria-label="`فترة فاضية ${durationWords(gapOf(i))}`"><span>{{ durationWords(gapOf(i)) }} فاضية</span></div>
            <div class="db-entry" :data-i="i">
              <div class="db-line">
                <span class="db-capsule" dir="ltr">
                  <input type="time" class="db-time" data-f="s" :value="r.s || ''" aria-label="وقت البداية" @change="editLog($event, i, 's')">
                  <span class="db-dash" aria-hidden="true">–</span>
                  <input type="time" class="db-time" data-f="e" :value="r.e || ''" aria-label="وقت النهاية" @change="editLog($event, i, 'e')">
                  <i class="ph ph-clock db-clock" aria-hidden="true" />
                </span>
                <span class="db-dur">
                  <template v-if="rowMinutes(r)"><span v-if="durParts(rowMinutes(r)).head" class="db-dur-h">{{ durParts(rowMinutes(r)).head }}</span> <span class="db-dur-m">{{ durParts(rowMinutes(r)).tail }}</span></template>
                </span>
                <button type="button" class="db-more" :aria-haspopup="'menu'" :aria-expanded="menu === i" aria-label="خيارات الفترة" @click="menu = menu === i ? null : i">
                  <i class="ph-bold ph-dots-three-vertical" />
                </button>
              </div>
              <div v-if="menu === i" class="db-menu" role="menu">
                <button type="button" class="db-menu-item danger" role="menuitem" @click="deleteLog(i)"><i class="ph ph-trash" /> حذف الفترة</button>
              </div>
              <div class="db-note" :class="{ typing: typing === i }" :data-i="i">
                <div v-show="typing !== i" class="db-note-view" role="button" tabindex="0" @click="noteBox(i)" @keydown.enter.prevent="noteBox(i)" @keydown.space.prevent="noteBox(i)">
                  <ul v-if="linesOf(r.x).length" class="db-note-list"><li v-for="(line, li) in shownLines(i)" :key="li">{{ line }}</li></ul>
                  <span v-else class="db-note-empty">أضف ملاحظة…</span>
                  <button v-if="hasMore(i)" type="button" class="db-note-more" :aria-expanded="unfolded.has(i)" @click.stop="toggleMore(i)">
                    {{ unfolded.has(i) ? 'عرض أقل' : 'عرض المزيد' }}<i class="ph-bold" :class="unfolded.has(i) ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true" />
                  </button>
                </div>
                <textarea
                  v-show="typing === i" class="db-note-box" data-f="x" :data-i="i" rows="1" placeholder="أضف ملاحظة…"
                  aria-label="ماذا فعلت" :value="r.x || ''" @input="editLog($event, i, 'x', $event.target)" @blur="stopTyping"
                />
              </div>
            </div>
          </template>
        </div>
        <p class="db-err" role="alert" :hidden="!error">{{ error }}</p>
        <div class="db-foot">
          <button type="button" class="btn compact" :disabled="day.l.length >= LIMITS.MAX_LOG_ROWS" @click="addLog"><i class="ph-bold ph-plus" /> إضافة فترة</button>
          <p class="db-sum"><span>المجموع:</span> <b>{{ durationWords(logMins) }}</b></p>
        </div>
      </template>

      <template v-else-if="sessionView">
        <p class="db-err" role="alert" :hidden="!error">{{ error }}</p>
        <div class="db-list">
          <template v-for="(g, n) in sessionView.segs" :key="n">
            <div v-if="g.type === 'break'" class="db-brk"><span class="db-brk-t" role="group" :aria-label="`استراحة ${g.item.m} دقيقة`"><i class="ph-bold ph-coffee" aria-hidden="true" /><b>{{ g.item.m }}</b><small>د</small><button type="button" class="db-x" aria-label="حذف الاستراحة" @click="delSession(g.item.index)"><i class="ph-bold ph-x" /></button></span></div>
            <template v-else>
              <div class="db-set">
                <span v-for="r in g.items" :key="r.index" class="db-sess"><button type="button" class="db-s" data-act="tick-s" :data-i="r.index" :class="{ done: r.d === 1 }" :aria-pressed="r.d === 1" :aria-label="`جلسة ${r.m} دقيقة`" @click="tickSession(r.index)"><b>{{ r.m }}</b><small>دقيقة</small></button><button type="button" class="db-x" aria-label="حذف الجلسة" @click="delSession(r.index)"><i class="ph-bold ph-x" /></button></span>
                <span v-if="n === sessionView.lastSet" class="db-ghost-wrap"><span class="db-ghost" :class="{ on: pick === 's' }">
                  <button type="button" class="db-g-add" data-act="add-s" :disabled="sessionView.full" :aria-label="`أضف جلسة ${pend.s} دقيقة`" @click="addSession('s')"><i class="ph-bold ph-plus" /></button>
                  <button type="button" class="db-g-dur" data-act="pick" data-k="s" :aria-expanded="pick === 's'" :aria-label="`مدة الجلسة ${pend.s} دقيقة`" @click="pick = pick === 's' ? null : 's'">{{ pend.s }} د <i class="ph-bold ph-caret-down" /></button></span><span class="db-arrows"><button type="button" class="db-arrow" :aria-label="arrowLabels('s')[0]" @click="step('s', 1)"><i class="ph-bold ph-caret-up" /></button><button type="button" class="db-arrow" :aria-label="arrowLabels('s')[1]" @click="step('s', -1)"><i class="ph-bold ph-caret-down" /></button></span></span>
              </div>
              <div v-if="n === sessionView.lastSet && pick === 's'" class="db-pick" role="group" aria-label="مدد الجلسة"><button v-for="m in PRESETS.s" :key="m" type="button" class="db-preset" data-act="preset" data-k="s" :data-m="m" :class="{ sel: m === pend.s }" :aria-pressed="m === pend.s" @click="pend.s = m; pick = null">{{ m }}</button></div>
              <template v-if="n === sessionView.lastSet && sessionView.any">
                <div class="db-brk db-brk-ghost"><span class="db-brk-t ghost" :class="{ on: pick === 'b' }">
                  <button type="button" class="db-g-add" data-act="add-b" :disabled="sessionView.full" :aria-label="`أضف استراحة ${pend.b} دقيقة`" @click="addSession('b')"><i class="ph-bold ph-coffee" /><i class="ph-bold ph-plus" /></button>
                  <button type="button" class="db-g-dur" data-act="pick" data-k="b" :aria-expanded="pick === 'b'" :aria-label="`مدة الاستراحة ${pend.b} دقيقة`" @click="pick = pick === 'b' ? null : 'b'">{{ pend.b }} د <i class="ph-bold ph-caret-down" /></button></span><span class="db-arrows"><button type="button" class="db-arrow" :aria-label="arrowLabels('b')[0]" @click="step('b', 1)"><i class="ph-bold ph-caret-up" /></button><button type="button" class="db-arrow" :aria-label="arrowLabels('b')[1]" @click="step('b', -1)"><i class="ph-bold ph-caret-down" /></button></span></div>
                <div v-if="pick === 'b'" class="db-pick brk" role="group" aria-label="مدد الاستراحة"><button v-for="m in PRESETS.b" :key="m" type="button" class="db-preset" data-act="preset" data-k="b" :data-m="m" :class="{ sel: m === pend.b }" :aria-pressed="m === pend.b" @click="pend.b = m; pick = null">{{ m }}</button></div>
              </template>
            </template>
          </template>
        </div>
        <p class="db-total">{{ sessionView.stats.total ? `أنجزت ${sessionView.stats.done} من ${sessionView.stats.total} جلسات` : '' }}</p>
        <div class="db-foot">
          <p class="db-sum"><span>المجموع:</span> <b>{{ durationWords(sessionView.stats.minutes) }}</b></p>
        </div>
        <div class="db-goal" role="progressbar" aria-label="هدف اليوم" aria-valuemin="0" :aria-valuemax="goal" :aria-valuenow="Math.min(sessionView.stats.minutes, goal)"><i :style="{ width: goalPct + '%' }" /></div>
        <p class="db-goal-note">{{ dayNum(goalPct) }}٪ من هدف {{ durationWords(goal) }}</p>
      </template>

      <p v-else class="db-hint">اختر ما تريد تسجيله في هذا اليوم.</p>
    </div>
    <div v-if="undo" class="db-toast" role="status">
      <span>{{ MESSAGES.LOG_DELETED }}</span><button type="button" class="db-undo" @click="doUndo">{{ MESSAGES.UNDO }}</button>
    </div>
  </section>
</template>
