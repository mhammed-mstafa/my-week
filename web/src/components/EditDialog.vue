<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import {
  DAYS, DAYS_SHORT, LIMITS, PERIODS, allDaysOn, dayOn, editableItems, goalMinutes, newItem, periodOf, toggleAllDays, toggleDay, weekRangeText,
} from '@/lib/legacy.js';
import { ask, say, useSwipeClose } from '@/lib/dialogs.js';
import { createBackup } from '@/lib/backup.js';
import { sound } from '@/lib/sound.js';
import { THEME_CHOICES as themeChoices } from '@legacy/ui/theme.js';
import { initPush } from '@/lib/pushUi.js';
import NotificationsDialog from '@/components/NotificationsDialog.vue';
import { useSession } from '@/stores/session.js';

const session = useSession();
const nb = session.notebook;
const dlg = ref(null);
const push = ref(null);
// The day's goal: hours in the dialog, minutes on the server.
const goalHours = computed(() => Math.round(goalMinutes(nb) / 60));
function saveGoal(e) {
  const input = e.target;
  const hours = Math.round(Number(input.value));
  if (!Number.isFinite(hours) || hours < 1) { input.value = String(goalHours.value); return; }
  const minutes = Math.min(LIMITS.MAX_DAY_GOAL, hours * 60);
  input.value = String(Math.round(minutes / 60));
  if (minutes === goalMinutes(nb)) return;
  nb.goal = minutes;
  session.sync.markGoalDirty();
}
const listEl = ref(null);
const importBtn = ref(null);
const resetBtn = ref(null);
const importFile = ref(null);
const busy = ref(false);
const soundOn = ref(sound.isEnabled());
const themePref = ref(window.mwTheme ? window.mwTheme.get() : 'system');
function pickTheme(key) {
  if (window.mwTheme) window.mwTheme.set(key);
  themePref.value = key;
}
const weekKey = ref(nb.cur); // fixed while the dialog is open: a background refresh must not move it
const applying = ref(false);
useSwipeClose(dlg);

watch(() => session.editOpen, open => {
  const el = dlg.value;
  if (open && !el.open) {
    weekKey.value = nb.cur;
    initPush();
    el.showModal();
  } else if (!open && el.open) el.close();
}, { flush: 'post' });

function onClose() {
  if (session.editOpen) session.editOpen = false;
  if (nb.user) session.showWeek(false);
}
const onBackdrop = e => { if (e.target === dlg.value && !busy.value) dlg.value.close(); };
const onCancel = e => { if (busy.value) e.preventDefault(); };

async function applyForward() {
  if (!await ask('ستصبح مهام هذا الأسبوع وأيام تتبّعها هي مهام كل الأسابيع القادمة. بياناتها لا تُمسح. متابعة؟', 'تطبيق')) return;
  applying.value = true;
  try {
    await session.sync.applyForward();
    await say('تم تطبيق مهام هذا الأسبوع على الأسابيع القادمة.');
  } catch (err) {
    await say(err.message);
  } finally {
    applying.value = false;
  }
}
function setSound() {
  sound.setEnabled(soundOn.value);
  if (soundOn.value) sound.play('check');
}

const backup = createBackup(session, { setBusy: v => { busy.value = v; } });
function onFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) backup.importFile(file, importBtn.value);
}
</script>

<template>
  <dialog id="dlg" ref="dlg" aria-labelledby="dlgTitle" :inert="busy" @close="onClose" @click="onBackdrop" @cancel="onCancel">
    <div class="dlg-head">
      <h2 id="dlgTitle">إعدادات الدفتر</h2>
      <button id="dlgClose" class="icon-btn" aria-label="إغلاق" @click="dlg.close()"><i class="ph-bold ph-x" /></button>
    </div>
    <div class="dlg-body">
      <h4>الحساب</h4>
      <div class="acct">
        <div><strong id="acctName">{{ nb.user ? nb.user.name : '' }}</strong><small id="acctMail" dir="ltr">{{ nb.user ? nb.user.email : '' }}</small></div>
        <button id="logoutBtn" class="btn sign-out" @click="session.signOut">خروج <i class="ph ph-sign-out" /></button>
      </div>
      <a v-show="nb.user && nb.user.isAdmin" id="adminLink" class="btn" href="/v2/admin"><i class="ph ph-shield-check" /> لوحة تحكم الأدمن</a>
      <h4>قسم اليوم</h4>
      <label class="goal-row"><span>هدف اليوم (ساعات)</span><input id="goalHours" type="number" min="1" :max="Math.round(LIMITS.MAX_DAY_GOAL / 60)" step="1" inputmode="numeric" :value="goalHours" @change="saveGoal"></label>
      <h4>المظهر</h4>
      <div id="themeSwitch" class="mode-seg" role="radiogroup" aria-label="المظهر">
        <button v-for="[key, label, icon] in themeChoices" :key="key" type="button" role="radio" :data-theme-pref="key" :aria-checked="themePref === key" @click="pickTheme(key)"><i :class="'ph ph-' + icon" /> {{ label }}</button>
      </div>
      <h4>الصوت</h4>
      <label class="share-opt"><input id="soundToggle" v-model="soundOn" type="checkbox" @change="setSound"> المؤثرات الصوتية</label>
      <div class="act-group">
        <div class="act-label">الإدارة</div>
        <div class="act-card">
          <button id="pushManage" class="btn" @click="push.open()"><span class="act-ic"><i class="ph ph-bell" /></span><span class="act-t"><b>إدارة الإشعارات</b><small>تذكير يومي وملخص الأسبوع</small></span></button>
          <button id="applyForward" class="btn" :disabled="applying" @click="applyForward"><span class="act-ic"><i class="ph ph-copy" /></span><span class="act-t"><b>طبّق على الأسابيع القادمة</b><small>مهام هذا الأسبوع تبقى للي بعده</small></span></button>
        </div>
      </div>
      <div class="act-group">
        <div class="act-label">نسختك</div>
        <div class="act-card pair">
          <button id="exportBtn" class="btn" @click="backup.exportFile"><span class="act-ic"><i class="ph ph-download-simple" /></span><span class="act-t"><b>تصدير نسخة</b><small>ملف احتياطي</small></span></button>
          <button id="importBtn" ref="importBtn" class="btn" @click="importFile.click()"><span class="act-ic"><i class="ph ph-upload-simple" /></span><span class="act-t"><b>استيراد نسخة</b><small>من ملف</small></span></button>
        </div>
      </div>
      <div class="act-group">
        <div class="act-label danger">منطقة الخطر</div>
        <div class="act-danger">
          <p>يمسح كل الأسابيع والمهام ويرجّع الدفتر فاضي. مش بيترجع.</p>
          <button id="resetBtn" ref="resetBtn" class="btn danger" @click="backup.erase(resetBtn)"><i class="ph ph-trash" /> مسح كل البيانات</button>
        </div>
      </div>
      <input id="importFile" ref="importFile" type="file" accept="application/json,.json" hidden @change="onFile">
    </div>
  </dialog>
  <NotificationsDialog ref="push" />
</template>
