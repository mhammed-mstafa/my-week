<script setup>
// One audit entry. `showTarget` is off inside an account's own history (the account is already on screen).
// The target links to that account, except after it was deleted.
import { computed } from 'vue';
import { actionLabel, ago, buildHash, dateTimeText } from '@/lib/legacy.js';

const props = defineProps({ entry: { type: Object, required: true }, showTarget: { type: Boolean, default: true } });
const detail = computed(() => {
  const m = props.entry.meta;
  if (!m) return '';
  if (m.from !== undefined && m.to !== undefined) return ` — من «${m.from}» إلى «${m.to}»`;
  if (typeof m.weeks === 'number') return ` — وحذف ${m.weeks} أسبوعًا من بياناته`;
  return '';
});
const target = computed(() => (props.showTarget ? props.entry.target : null));
</script>

<template>
  <div><b>{{ actionLabel(entry.action) }}</b>{{ detail }}<template v-if="target"> · <template v-if="entry.action === 'user.delete'"><span class="em">{{ target.email || '—' }}</span><template v-if="target.name"> ({{ target.name }})</template></template><a v-else class="inline-link" :href="buildHash({ tab: 'users', id: target.id })"><span class="em">{{ target.email || '—' }}</span><template v-if="target.name"> ({{ target.name }})</template></a></template>
    <small>بواسطة <span class="em">{{ entry.actor.email || '—' }}</span> · <span :title="dateTimeText(entry.at)">{{ ago(entry.at) }}</span></small></div>
</template>
