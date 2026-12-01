<script setup>
import { ref, watch } from 'vue';
import { askState, dismissAsk, useSwipeClose } from '@/lib/dialogs.js';

const dlg = ref(null);
const ok = ref(null);
const no = ref(null);
useSwipeClose(dlg);

watch(() => askState.open, open => {
  const el = dlg.value;
  if (!el) return;
  if (open) {
    if (!el.open) el.showModal();
    (askState.noHidden ? ok : no).value.focus();
  } else if (el.open) el.close();
}, { flush: 'post' });

const onClick = e => { if (e.target === e.currentTarget) dismissAsk(false); };
</script>

<template>
  <dialog id="ask" ref="dlg" class="ask" aria-labelledby="askMsg" @close="dismissAsk(false)" @click="onClick">
    <p id="askMsg">{{ askState.message }}</p>
    <div class="ask-acts">
      <button id="askOk" ref="ok" class="btn primary" :class="{ danger: askState.danger }" type="button" @click="dismissAsk(true)">{{ askState.okLabel }}</button>
      <button id="askNo" ref="no" class="btn" type="button" :hidden="askState.noHidden" @click="dismissAsk(false)">رجوع</button>
    </div>
  </dialog>
</template>
