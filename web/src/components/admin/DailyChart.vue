<script setup>
// A bar chart that can be read by touch, mouse or keyboard: the line under it names the selected bar
// (a `title` tooltip never shows on a phone).
import { computed, ref } from 'vue';
import { barHeights, barReadout, indexAt, monthDay, num } from '@/lib/legacy.js';

const props = defineProps({
  id: String, rows: { type: Array, required: true }, field: String, label: String, alt: Boolean,
});
const cols = ref(null);
const at = ref(-1);
const values = computed(() => props.rows.map(r => r[props.field]));
const heights = computed(() => barHeights(values.value));
const summary = computed(() => `${props.label}: المجموع ${num(values.value.reduce((a, b) => a + b, 0))} · الأعلى ${num(Math.max(0, ...values.value))}`);
const readout = computed(() => (at.value < 0 ? summary.value : barReadout(props.rows[at.value].day, values.value[at.value])));

const fromPointer = e => {
  const r = cols.value.getBoundingClientRect();
  at.value = indexAt(e.clientX, r.left, r.width, props.rows.length, getComputedStyle(cols.value).direction === 'rtl');
};
const leave = e => { if (e.pointerType === 'mouse') at.value = -1; };
// Arrows walk the bars in reading order (RTL: right arrow goes back in time).
const onKey = e => {
  const step = { ArrowRight: -1, ArrowLeft: 1, Home: -Infinity, End: Infinity }[e.key];
  if (step === undefined) return;
  const start = at.value < 0 ? (step > 0 ? -1 : 0) : at.value;
  at.value = Math.min(props.rows.length - 1, Math.max(0, Number.isFinite(step) ? start + step : step < 0 ? 0 : props.rows.length - 1));
  e.preventDefault();
};
</script>

<template>
  <div class="chart">
    <div ref="cols" class="cols" :class="{ alt }" tabindex="0" role="group" :aria-label="label" :aria-describedby="`read-${id}`"
      @pointermove="fromPointer" @pointerdown="fromPointer" @pointerleave="leave" @blur="at = -1" @keydown="onKey">
      <i v-for="(r, i) in rows" :key="r.day" :class="{ zero: !values[i], on: i === at }" :style="{ '--h': heights[i].toFixed(3) }"></i>
    </div>
    <div class="axis"><span>{{ monthDay(rows[0].day) }}</span><span>{{ monthDay(rows[rows.length - 1].day) }}</span></div>
    <p :id="`read-${id}`" class="readout" aria-live="polite">{{ readout }}</p>
  </div>
</template>
