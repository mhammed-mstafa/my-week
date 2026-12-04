<script setup>
import { computed, reactive } from 'vue';
import {
  CHECK_LABELS, DAYS, DAYS_SHORT, LIMITS, MOON_RADIUS, PERIODS, activeDays, activeOnDay, addDays, checkState, checksOf, confetti, dayOn,
  doneByDay, doneIn, ensureChecks, ensureWeek, fromKey, moonPath, nextCheck, periodOf, prevKey, startValue, todayIndexIn, weekOf,
} from '@/lib/legacy.js';
import { sound } from '@/lib/sound.js';
import { useSession } from '@/stores/session.js';

const emit = defineEmits(['add-first']);
const session = useSession();
const nb = session.notebook;
const openNotes = reactive(new Set());

const s = computed(() => session.summaryData);
const todayIdx = computed(() => { session.tick; return todayIndexIn(nb.cur); });
const prevWeek = computed(() => weekOf(nb, prevKey(nb.cur)));
const firstDay = computed(() => fromKey(nb.cur));

const cellLabel = (item, day, value) => `${item.name} — ${DAYS[day]}: ${CHECK_LABELS[value]}`;
const notesPreview = (start, end) => {
  if (!start && !end) return 'أين بدأت؟ أين وصلت؟';
  return [start && `بدأت: ${start}`, end && `وصلت: ${end}`].filter(Boolean).join(' · ');
};
const rowView = (item, index) => {
  const items = s.value.items, week = s.value.week;
  const period = periodOf(item.period);
  return {
    item, period,
    colour: `--pc:var(--p-${period});--i:${index}`,
    startsPeriod: !index || periodOf(items[index - 1].period) !== period,
    checks: checksOf(week, item.id),
    start: item.track ? startValue(week, prevWeek.value, item.id) : null,
    end: (week && week.end[item.id]) || '',
  };
};
const rows = computed(() => s.value.items.map(rowView));

function cycle(item, day) {
  if (!dayOn(item, day)) return;
  const checks = ensureChecks(ensureWeek(nb, nb.cur), item.id);
  const before = s.value.percent;
  checks[day] = nextCheck(checks[day]);
  sync().markDirty(nb.cur, 'checks', item.id);
  const after = session.summaryData;
  if (after.percent === 100 && before < 100 && after.total > 0) {
    sound.play('celebrate');
    confetti();
  } else if (checks[day] === 1) sound.play('check');
  else if (checks[day] === 2) sound.play('missed');
}
const sync = () => session.sync;

function editNote(item, field, value, el) {
  ensureWeek(nb, nb.cur)[field][item.id] = value;
  el.classList.remove('inh');
  sync().markDirty(nb.cur, field, item.id);
}
function toggleNotes(id) {
  if (openNotes.has(id)) openNotes.delete(id);
  else openNotes.add(id);
}

const counts = computed(() => doneByDay(s.value.items, s.value.week));
const bars = computed(() => DAYS.map((day, i) => {
  const count = counts.value[i];
  const tracked = activeOnDay(s.value.items, i);
  return { day, count, today: i === todayIdx.value, d: moonPath(tracked ? count / tracked : 0), label: i >= s.value.elapsed && !count ? '' : count };
}));
const stats = computed(() => s.value);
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
    <div id="rows" :key="session.rowsKey" :class="{ enter: session.animateRows }">
      <div v-if="!rows.length" class="empty">
        <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
        <p>دفترك فارغ. أضف أول مهمة، وليكن شيئًا صغيرًا تفعله كل يوم.</p>
        <button id="emptyAdd" class="btn primary" type="button" @click="emit('add-first')"><i class="ph-bold ph-plus" /> أضف أول مهمة</button>
      </div>
      <template v-for="(r, index) in rows" :key="r.item.id">
        <h3 v-if="r.startsPeriod" class="period" :style="r.colour">{{ PERIODS[r.period] }}</h3>
        <article class="row" :class="{ notrack: !r.item.track, open: openNotes.has(r.item.id) }" :data-id="r.item.id" :style="r.colour">
          <div class="r-name"><h4>{{ r.item.name }}</h4></div>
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
              <input type="text" data-f="start" :maxlength="LIMITS.MAX_TEXT" :class="{ inh: r.start.inherited }" :value="r.start.value" placeholder="أين بدأت؟" :title="r.start.inherited ? 'مأخوذة من نهاية الأسبوع الماضي' : null" @input="editNote(r.item, 'start', $event.target.value, $event.target)">
            </label>
            <label class="fld en"><span>نهاية الأسبوع</span>
              <input type="text" data-f="end" :maxlength="LIMITS.MAX_TEXT" :value="r.end" placeholder="أين وصلت؟" @input="editNote(r.item, 'end', $event.target.value, $event.target)">
            </label>
          </template>
          <div class="r-count"><b>{{ doneIn(r.item, r.checks) }}</b> / {{ activeDays(r.item) }}</div>
        </article>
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
