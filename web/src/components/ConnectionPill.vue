<script setup>
import { computed } from 'vue';
import { CONNECTION, connection } from '@/lib/offline.js';

const VIEWS = {
  [CONNECTION.OFFLINE]: { icon: 'ph-wifi-slash', text: 'غير متصل بالإنترنت' },
  [CONNECTION.RECONNECTED]: { icon: 'ph-wifi-high', text: 'تم الاتصال' },
};
const view = computed(() => VIEWS[connection.state]);
</script>

<template>
  <div id="connection" class="conn" role="status" aria-live="polite" :hidden="!view" :data-state="view ? connection.state : ''">
    <template v-if="view"><i class="ph-bold" :class="view.icon" aria-hidden="true" /><span>{{ view.text }}</span></template>
  </div>
</template>
