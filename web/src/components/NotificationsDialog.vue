<script setup>
// Notifications management: the two general reminders (daily, Friday summary) and a test push.
// Each task's own reminder is the bell on its row in the grid.
import { computed, nextTick, ref } from 'vue';
import { say, useSwipeClose } from '@/lib/dialogs.js';
import { toTime } from '@/lib/push.js';
import { initPush, pushState, sendTest, setDaily, setWeekly } from '@/lib/pushUi.js';

const dlg = ref(null);
useSwipeClose(dlg);
const daily = computed(() => pushState.settings.daily);
const weekly = computed(() => pushState.settings.weekly);
const off = computed(() => !pushState.supported);

async function open() {
  await initPush();
  await nextTick();
  if (!dlg.value.open) dlg.value.showModal();
}
const close = () => dlg.value?.close();
const onBackdrop = e => { if (e.target === dlg.value) close(); };
const onDaily = e => setDaily(e.target.checked, daily.value ? toTime(daily.value) : '21:00');
const onDailyTime = e => setDaily(daily.value.on, e.target.value);
const onWeekly = e => setWeekly(e.target.checked, weekly.value ? toTime(weekly.value) : '20:00');
const onWeeklyTime = e => setWeekly(weekly.value.on, e.target.value);
async function test() {
  try {
    await say(await sendTest());
  } catch (err) {
    await say(err.message);
  }
}
defineExpose({ open, close });
</script>

<template>
  <dialog id="pushDlg" ref="dlg" aria-labelledby="pushTitle" @click="onBackdrop">
    <div class="dlg-head">
      <h2 id="pushTitle">إدارة الإشعارات</h2>
      <button id="pushClose" class="icon-btn" aria-label="إغلاق" @click="close"><i class="ph-bold ph-x" /></button>
    </div>
    <div class="dlg-body">
      <div id="pushBox">
        <p id="pushNote" class="hint">{{ pushState.note }}</p>
        <div class="push-row">
          <label class="share-opt"><input id="pushDailyOn" type="checkbox" :checked="daily.on" :disabled="off" @change="onDaily"> تذكير يومي</label>
          <input
            id="pushDailyTime" type="time" step="900" :value="daily ? toTime(daily) : '21:00'" :disabled="off"
            aria-label="وقت التذكير اليومي" @change="onDailyTime"
          >
        </div>
        <div class="push-row">
          <label class="share-opt"><input id="pushWeeklyOn" type="checkbox" :checked="weekly.on" :disabled="off" @change="onWeekly"> ملخص الأسبوع (كل جمعة)</label>
          <input
            id="pushWeeklyTime" type="time" step="900" :value="weekly ? toTime(weekly) : '20:00'" :disabled="off"
            aria-label="وقت ملخص الأسبوع" @change="onWeeklyTime"
          >
        </div>
        <p class="hint">تذكير كل مهمة لوحدها بتظبطه من قائمة ⋮ على المهمة نفسها في الشبكة.</p>
        <div class="btn-row"><button id="pushTest" class="btn" :disabled="off" @click="test"><i class="ph ph-bell-ringing" /> إشعار تجريبي</button></div>
      </div>
    </div>
  </dialog>
</template>
