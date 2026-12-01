<script setup>
// Completion rate per week. The overview also shows how many notebooks each bar covers; one account's sheet does not.
import { computed } from 'vue';
import { barHeights, monthDay, num, percent } from '@/lib/legacy.js';

const props = defineProps({ rows: { type: Array, required: true }, notebooks: Boolean });
const heights = computed(() => barHeights(props.rows.map(r => r.rate ?? 0)));
</script>

<template>
  <div class="weekcols">
    <div v-for="(r, i) in rows" :key="r.week">
      <em>{{ percent(r.rate) }}</em>
      <div class="track" role="img" :aria-label="`${notebooks ? 'أسبوع ' : ''}${monthDay(r.week)}: ${percent(r.rate)}`"><i :class="{ zero: !r.rate }" :style="{ '--h': heights[i].toFixed(3) }"></i></div>
      <span>{{ monthDay(r.week) }}</span><span v-if="notebooks">{{ num(r.notebooks) }} دفتر</span>
    </div>
  </div>
</template>
