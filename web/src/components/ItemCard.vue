<script setup>
// The item card, shared by the inline card on the grid (add and edit) and nothing else, so the two never drift:
// name, period, days behind a caret, then icon controls (bell + time chip, task tracking, delete).
import { computed, ref } from 'vue';
import { DAYS, DAYS_SHORT, LIMITS, PERIODS, allDaysOn, dayOn, daysSummary, periodOf, toggleAllDays, toggleDay } from '@/lib/legacy.js';
import { toTime } from '@/lib/push.js';

const props = defineProps({
  item: { type: Object, required: true },
  rem: { type: Object, default: () => ({ on: false, hour: 9, minute: 0 }) },
  daysOpen: { type: Boolean, default: false },
  add: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  saveLabel: { type: String, default: 'إضافة المهمة' },
});
const emit = defineEmits(['changed', 'days', 'bell', 'time', 'remove', 'save', 'cancel']);

const periods = Object.entries(PERIODS);
const nameEl = ref(null);
const period = computed(() => periodOf(props.item.period));
// Every day reads "كل ٧ أيام" (not "كل يوم ٧ أيام"); the other cases keep text + count.
const sum = computed(() => (allDaysOn(props.item) ? { text: 'كل', count: daysSummary(props.item).count } : daysSummary(props.item)));

function onName(e) {
  props.item.name = e.target.value;
  e.target.classList.remove('bad');
  emit('changed');
}
function pickPeriod(key) {
  props.item.period = key;
  emit('changed');
}
function pickDay(day) {
  props.item.days = toggleDay(props.item, day);
  emit('changed');
}
function toggleAll() {
  props.item.days = toggleAllDays(props.item);
  emit('changed');
}
function toggleTrack() {
  props.item.track = !props.item.track;
  emit('changed');
}
defineExpose({
  focusName() { nameEl.value?.focus(); nameEl.value?.select(); },
  markBad() { nameEl.value?.classList.add('bad'); nameEl.value?.focus(); },
  nameValue: () => nameEl.value?.value || '',
});
</script>

<template>
  <div class="edit-row" :class="{ 'add-card': add }" :data-id="item.id" :style="add ? `--pc:var(--p-${period})` : null">
    <div class="l1">
      <button v-if="!add" type="button" class="grip" aria-label="اسحب لتغيير الترتيب"><i class="ph-bold ph-dots-six-vertical" /></button>
      <input
        ref="nameEl" type="text" data-k="name" :maxlength="LIMITS.MAX_NAME" :value="item.name" placeholder="اسم المهمة"
        aria-label="اسم المهمة" @input="onName"
      >
    </div>
    <div v-if="!locked" class="period-pick" role="group" aria-label="الفترة">
      <button
        v-for="[key, name] in periods" :key="key" type="button" class="pchip" :data-period="key"
        :style="`--pc:var(--p-${key})`" :aria-pressed="key === period" @click="pickPeriod(key)"
      >{{ name }}</button>
    </div>
    <div class="days-bar">
      <span>أيام المتابعة</span>
      <button v-if="daysOpen" type="button" class="all-days" data-all @click="toggleAll">
        <template v-if="allDaysOn(item)"><i class="ph-bold ph-x" /> إلغاء الكل</template>
        <template v-else><i class="ph-bold ph-checks" /> تحديد الكل</template>
      </button>
    </div>
    <button type="button" class="days-sum" data-daysum :aria-expanded="daysOpen" @click="emit('days')">
      <span class="ds-l"><span class="ds-t">{{ sum.text }}</span><b>{{ sum.count }}</b></span><i class="ph-bold ph-caret-down" />
    </button>
    <div class="days-pick" role="group" aria-label="أيام المتابعة" :hidden="!daysOpen">
      <button
        v-for="(d, i) in DAYS_SHORT" :key="i" type="button" class="day-chip" :data-day="i"
        :aria-pressed="dayOn(item, i)" :aria-label="DAYS[i]" @click="pickDay(i)"
      >{{ d }}</button>
    </div>
    <div class="tools">
      <button
        type="button" class="sm-btn bell" :class="{ on: rem.on }" data-a="bell" :aria-pressed="rem.on"
        :aria-label="`تذكير ${item.name}`" @click="emit('bell')"
      ><i class="ph-bold" :class="rem.on ? 'ph-bell-ringing' : 'ph-bell'" /></button>
      <label v-if="rem.on" class="rem-chip">
        <input
          type="time" class="rem-time" data-rtime step="900" :value="toTime(rem)" :aria-label="`وقت تذكير ${item.name}`"
          @change="emit('time', $event.target.value)"
        >
      </label>
      <button type="button" class="sm-btn track" :class="{ on: item.track }" data-a="track" :aria-pressed="!!item.track" @click="toggleTrack">
        <i class="ph ph-timer" /><span>تتبع المهمة</span>
      </button>
      <button v-if="!add" type="button" class="sm-btn danger" data-a="del" aria-label="حذف" @click="emit('remove')">
        <i class="ph-bold ph-trash" />
      </button>
    </div>
    <div v-if="add" class="acts">
      <button type="button" class="btn primary" data-a="save" @click="emit('save')"><i class="ph-bold ph-check" /> {{ saveLabel }}</button>
      <button type="button" class="btn ghost" data-a="cancel" @click="emit('cancel')">إلغاء</button>
    </div>
  </div>
</template>
