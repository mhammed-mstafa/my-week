<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { TIMING, moonPath, summarySubtitle, summaryTitle } from '@/lib/legacy.js';
import { useSession } from '@/stores/session.js';

const session = useSession();
const s = computed(() => session.summaryData);
const title = computed(() => summaryTitle(s.value.percent, s.value.elapsed));
const sub = computed(() => summarySubtitle(s.value, s.value.items.length, s.value.elapsed));

// The lit part of the moon grows to the new fraction (instantly for people who asked for less motion).
const easeOutQuart = t => 1 - (1 - t) ** 4;
let fraction = 0, frame = 0;
const lit = ref(moonPath(0));
function setMoon(target) {
  cancelAnimationFrame(frame);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    fraction = target;
    lit.value = moonPath(target);
    return;
  }
  const from = fraction, startedAt = performance.now();
  const step = now => {
    const t = Math.min(1, (now - startedAt) / TIMING.MOON_ANIMATION_MS);
    fraction = from + (target - from) * easeOutQuart(t);
    lit.value = moonPath(fraction);
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}
watch(() => s.value.ratio, setMoon, { immediate: true });
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <section class="summary" aria-label="ملخص الأسبوع">
    <svg class="moon" viewBox="0 0 100 100" aria-hidden="true">
      <defs><clipPath id="moonClip"><path id="moonLit" :d="lit" /></clipPath></defs>
      <circle class="moon-dark" cx="50" cy="50" r="42" />
      <g clip-path="url(#moonClip)">
        <circle class="moon-lit" cx="50" cy="50" r="42" />
        <circle class="moon-mare" cx="38" cy="34" r="11" /><circle class="moon-mare" cx="62" cy="48" r="7" /><circle class="moon-mare" cx="44" cy="68" r="9" /><circle class="moon-mare" cx="72" cy="28" r="4" />
      </g>
    </svg>
    <div class="sum-body"><h2 id="sumTitle">{{ title }}</h2><p><b id="pct">{{ s.percent }}%</b> · <span id="sumSub">{{ sub }}</span></p></div>
  </section>
</template>
