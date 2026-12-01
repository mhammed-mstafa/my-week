<script setup>
// "السجل": what admins did, newest first.
import { ref } from 'vue';
import { ACTION_LABELS, adminAudit } from '@/lib/legacy.js';
import AuditEntry from './AuditEntry.vue';

const props = defineProps({ fail: { type: Function, required: true } });
const entries = ref(null);
const action = ref('');
const err = ref('');
const busy = ref(false);
const moreHidden = ref(true);
const moreDisabled = ref(false);
let page = 1;

async function fetchPage(reset) {
  err.value = '';
  if (reset) page = 1;
  busy.value = true;
  try {
    const r = await adminAudit({ page, action: action.value });
    entries.value = reset ? r.entries : [...(entries.value || []), ...r.entries];
    moreHidden.value = page * r.size >= r.total;
    page++;
  } catch (e) {
    if (!props.fail(e)) err.value = e.message;
  } finally {
    busy.value = false;
  }
}
async function more() {
  moreDisabled.value = true;
  await fetchPage(false);
  moreDisabled.value = false;
}
defineExpose({ load: () => fetchPage(true) });
</script>

<template>
  <section id="panel-audit" role="tabpanel" aria-labelledby="tab-audit">
    <p class="hint">كل ما فعله الأدمن في الحسابات، الأحدث أولًا. لا يحتوي كلمات مرور ولا محتوى الدفاتر.</p>
    <label class="af u-sort"><span>نوع الإجراء</span>
      <select id="auditAction" v-model="action" @change="fetchPage(true)">
        <option value="">كل الإجراءات</option>
        <option v-for="(label, key) in ACTION_LABELS" :key="key" :value="key">{{ label }}</option>
      </select>
    </label>
    <p id="auditErr" class="a-error" role="alert" :hidden="!err">{{ err }}</p>
    <div id="auditList" :aria-busy="busy ? 'true' : null">
      <template v-if="entries">
        <div v-if="entries.length" class="log"><AuditEntry v-for="(e, i) in entries" :key="i" :entry="e" /></div>
        <p v-else class="empty-note">{{ action ? 'لا توجد إجراءات من هذا النوع.' : 'لا توجد إجراءات بعد.' }}</p>
      </template>
    </div>
    <button id="auditMore" class="btn" type="button" :hidden="moreHidden" :disabled="moreDisabled" @click="more">عرض المزيد</button>
  </section>
</template>
