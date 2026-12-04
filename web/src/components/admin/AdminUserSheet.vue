<script setup>
// One account in a bottom sheet: facts, security actions, usage, edit form, history and the danger zone.
import { nextTick, reactive, ref } from 'vue';
import { ask } from '@/lib/dialogs.js';
import { useSwipeClose } from '@/lib/dialogs.js';
import {
  LIMITS, adminAudit, adminDeleteUser, adminResetPassword, adminRevokeSessions, adminUpdateUser, adminUser,
  ago, dateText, dateTimeText, num,
} from '@/lib/legacy.js';
import AuditEntry from './AuditEntry.vue';
import UserBadges from './UserBadges.vue';
import WeekBars from './WeekBars.vue';

const props = defineProps({
  me: Object,
  fail: { type: Function, required: true },
  reloadList: { type: Function, required: true },
});
const emit = defineEmits(['changed', 'openAudit', 'closed']);
const HISTORY_SIZE = 10;

const dlg = ref(null);
useSwipeClose(dlg);
const phase = ref('idle'); // idle | loading | error | ready
const errText = ref('');
const data = ref(null); // { user, usage }
const renderKey = ref(0); // a new key rebuilds the body, as the sheet did after every action
const busy = ref(false);
const secret = ref(null);
const secretBox = ref(null);
const passBox = ref(null);
const status = reactive({ a: { msg: '', bad: false }, b: { msg: '', bad: false } });
const hist = reactive({ state: 'loading', entries: [], total: 0, error: '' });
// Which sections the admin has open, kept across the re-renders that follow every action.
const openSections = reactive(new Set(['usage']));
let openId = null;
let statusAt = 'a';

const setStatus = (msg, bad = false) => { status[statusAt].msg = msg; status[statusAt].bad = bad; };
const clearStatus = () => { status.a.msg = status.b.msg = ''; status.a.bad = status.b.bad = false; };

async function open(id) {
  if (openId === id && dlg.value.open) return;
  openId = id;
  phase.value = 'loading';
  if (!dlg.value.open) dlg.value.showModal();
  await render(id);
}

async function render(id) {
  let r;
  try {
    r = await adminUser(id);
  } catch (e) {
    if (id !== openId || props.fail(e)) return;
    errText.value = e.status === 404 ? 'هذا الحساب غير موجود، ربما حُذف.' : e.message;
    phase.value = 'error';
    return;
  }
  if (id !== openId) return;
  data.value = r;
  clearStatus();
  secret.value = null;
  busy.value = false;
  hist.state = 'loading';
  renderKey.value++;
  phase.value = 'ready';
  if (openSections.has('history')) loadHistory(id);
}

async function loadHistory(id) {
  try {
    const r = await adminAudit({ user: id, size: HISTORY_SIZE });
    if (id !== openId) return;
    Object.assign(hist, { state: 'ok', entries: r.entries, total: r.total });
  } catch (e) {
    if (props.fail(e) || id !== openId) return;
    Object.assign(hist, { state: 'error', error: e.message });
  }
}

function onToggle(key, e) {
  const d = e.target;
  if (d.open) openSections.add(key); else openSections.delete(key);
  if (d.open && key === 'history' && openId) loadHistory(openId);
}

// Runs one admin call, shows its outcome next to the buttons, and refreshes both the sheet and the list.
async function run(job, success) {
  busy.value = true;
  setStatus('');
  try {
    const out = await job();
    emit('changed');
    await Promise.all([props.reloadList(), render(openId)]);
    setStatus(success);
    return out;
  } catch (e) {
    if (props.fail(e)) return null;
    await render(openId); // puts the buttons back as the sheet had them
    setStatus(e.message, true);
    return null;
  }
}

const ACTIONS = {
  enable: id => run(() => adminUpdateUser(id, { disabled: false }), 'تمت إعادة التفعيل. على المستخدم تسجيل الدخول من جديد.'),
  promote: id => run(() => adminUpdateUser(id, { role: 'admin' }), 'أصبح أدمن.'),
  demote: id => run(() => adminUpdateUser(id, { role: 'user' }), 'أصبح مستخدمًا عاديًا.'),
  async disable(id) {
    if (!await ask('سيُنهى دخول هذا المستخدم فورًا على كل أجهزته ولن يستطيع الدخول حتى تعيد تفعيله. بياناته تبقى كما هي.', 'إيقاف الحساب', true)) return;
    run(() => adminUpdateUser(id, { disabled: true }), 'تم إيقاف الحساب.');
  },
  async revoke(id) {
    if (!await ask('سيُسجَّل خروج هذا المستخدم من كل أجهزته، ويدخل من جديد بكلمة مروره.', 'إنهاء الجلسات', true)) return;
    run(() => adminRevokeSessions(id), 'تم إنهاء كل الجلسات.');
  },
  async reset(id) {
    if (!await ask('ستُنشأ كلمة مرور جديدة وتظهر لك مرة واحدة، وتنتهي كل جلسات المستخدم. كلمته القديمة لن تعمل.', 'إنشاء كلمة مرور', true)) return;
    const r = await run(() => adminResetPassword(id), 'تم تغيير كلمة المرور. انسخها الآن.');
    if (!r) return;
    secret.value = r.password;
    await nextTick();
    secretBox.value?.scrollIntoView({ block: 'center' });
  },
  async copy() {
    try {
      await navigator.clipboard.writeText(passBox.value.textContent);
      setStatus('تم النسخ.');
    } catch (_) {
      const sel = getSelection(), range = document.createRange();
      range.selectNodeContents(passBox.value);
      sel.removeAllRanges();
      sel.addRange(range);
      setStatus('حدّد النص وانسخه يدويًا.', true);
    }
  },
  async delete(id) {
    const name = data.value.user.name;
    if (!await ask(`سيُحذف حساب «${name}» وكل بياناته نهائيًا ولا يمكن التراجع. هل أنت متأكد؟`, 'حذف نهائي', true)) return;
    try {
      await adminDeleteUser(id);
    } catch (e) {
      if (props.fail(e)) return;
      return setStatus(e.message, true);
    }
    emit('changed');
    close();
    props.reloadList();
  },
  allAudit() {
    close();
    emit('openAudit');
  },
};

function act(name) {
  if (!openId) return;
  statusAt = 'a';
  ACTIONS[name](openId);
}

async function save(e) {
  statusAt = 'b';
  const f = e.target, u = data.value.user;
  const name = f.name.value.trim(), email = f.email.value.trim().toLowerCase();
  if (!name) return setStatus('اكتب الاسم', true);
  if (!f.email.checkValidity() || !email) return setStatus('اكتب إيميلًا صحيحًا', true);
  const patch = {};
  if (name !== u.name) patch.name = name;
  if (email !== u.email.toLowerCase()) patch.email = email;
  if (!Object.keys(patch).length) return setStatus('لا يوجد تغيير.');
  await run(() => adminUpdateUser(openId, patch), 'تم الحفظ.');
}

function close() {
  if (dlg.value?.open) dlg.value.close();
  openId = null;
}
function onClosed() {
  openId = null;
  phase.value = 'idle';
  data.value = null;
  emit('closed');
}

defineExpose({ open, close });
</script>

<template>
  <dialog id="userDlg" ref="dlg" aria-labelledby="userDlgTitle" @close="onClosed" @click="e => e.target === dlg && close()">
    <div class="dlg-head">
      <h2 id="userDlgTitle"><template v-if="phase === 'ready'"><span>{{ data.user.name }}</span> <UserBadges :user="data.user" /></template><template v-else-if="phase === 'error'">تعذّر فتح الحساب</template><template v-else-if="phase === 'loading'">…</template></h2>
      <button id="userDlgClose" class="icon-btn" type="button" aria-label="إغلاق" @click="close"><i class="ph-bold ph-x"></i></button>
    </div>
    <div id="userDlgBody" class="dlg-body">
      <template v-if="phase === 'loading'">
        <div class="skel" aria-hidden="true"><i></i><i></i><i class="skel-chart"></i></div>
        <span class="sr-only" role="status">جارٍ التحميل…</span>
      </template>
      <p v-else-if="phase === 'error'" class="a-error" role="alert">{{ errText }}</p>
      <div v-else-if="phase === 'ready'" :key="renderKey" class="sheet-body">
        <div class="d-info">
          <div><span>الإيميل</span><strong dir="ltr">{{ data.user.email }}</strong></div>
          <div><span>تاريخ التسجيل</span><strong>{{ dateText(data.user.createdAt) }}</strong></div>
          <div><span>آخر دخول</span><strong :title="data.user.lastLoginAt ? dateTimeText(data.user.lastLoginAt) : ''">{{ ago(data.user.lastLoginAt) }}</strong></div>
        </div>
        <h4>الحالة والأمان</h4>
        <p v-if="data.user.id === me?.id" class="d-note">هذا حسابك: لا يمكنك إيقافه أو خفض صلاحياتك أو حذفه من هنا.</p>
        <p v-else-if="data.user.role === 'admin'" class="d-note">هذا الحساب أدمن: اخفض صلاحياته أولًا لتتمكن من إيقافه أو حذفه أو تغيير كلمة مروره.</p>
        <div class="btn-row">
          <button v-if="data.user.disabled" class="btn primary" type="button" :disabled="busy" @click="act('enable')"><i class="ph-bold ph-play"></i> إعادة تفعيل الحساب</button>
          <button v-else class="btn" type="button" :disabled="busy || data.user.id === me?.id || data.user.role === 'admin'" @click="act('disable')"><i class="ph ph-pause"></i> إيقاف الحساب</button>
          <button v-if="data.user.role === 'admin'" class="btn" type="button" :disabled="busy || data.user.id === me?.id" @click="act('demote')"><i class="ph ph-shield-slash"></i> خفض إلى مستخدم</button>
          <button v-else class="btn" type="button" :disabled="busy" @click="act('promote')"><i class="ph ph-shield-check"></i> ترقية إلى أدمن</button>
          <button class="btn" type="button" :disabled="busy || data.user.role === 'admin'" @click="act('reset')"><i class="ph ph-key"></i> إعادة تعيين كلمة المرور</button>
          <button class="btn" type="button" :disabled="busy" @click="act('revoke')"><i class="ph ph-sign-out"></i> إنهاء كل الجلسات</button>
        </div>
        <div id="dSecret" ref="secretBox" :class="{ secret }" :hidden="!secret">
          <template v-if="secret">
            <p>كلمة المرور المؤقتة (لن تظهر مرة أخرى):</p><code id="dPass" ref="passBox">{{ secret }}</code>
            <button class="btn" type="button" @click="act('copy')"><i class="ph ph-copy"></i> نسخ</button>
            <p>سلّمها للمستخدم بطريقة آمنة. التطبيق لا يتيح للمستخدم تغيير كلمة مروره بنفسه بعد، فتبقى هذه كلمته حتى تعيد تعيينها.</p>
          </template>
        </div>
        <p id="dStatus" class="d-status" :class="{ bad: status.a.bad }" role="status">{{ status.a.msg }}</p>

        <details class="d-sec" :open="openSections.has('usage')" @toggle="onToggle('usage', $event)"><summary>الاستخدام</summary><div class="d-sec-body">
          <div class="d-info">
            <div><span>المهام</span><strong>{{ num(data.usage.habits) }}</strong></div>
            <div><span>أسابيع مكتوبة</span><strong>{{ num(data.usage.weeks) }}</strong></div>
            <div><span>آخر نشاط</span><strong>{{ ago(data.usage.lastActive) }}</strong></div>
          </div>
          <h4>نسبة الإنجاز في آخر ٦ أسابيع</h4>
          <WeekBars :rows="data.usage.recent" />
          <p class="d-note">أرقام فقط: لا يرى الأدمن أسماء المهام ولا ما كتبه المستخدم.</p>
        </div></details>

        <details class="d-sec" :open="openSections.has('edit')" @toggle="onToggle('edit', $event)"><summary>تعديل الاسم والإيميل</summary><div class="d-sec-body">
          <form id="dEdit" class="d-form" novalidate @submit.prevent="save">
            <label class="af"><span>الاسم</span><input name="name" type="text" autocomplete="off" :maxlength="LIMITS.MAX_USER_NAME" :value="data.user.name" required></label>
            <label class="af"><span>الإيميل</span><input name="email" type="email" dir="ltr" autocomplete="off" :maxlength="LIMITS.MAX_EMAIL" :value="data.user.email" required></label>
            <button class="btn" type="submit" :disabled="busy"><i class="ph ph-floppy-disk"></i> حفظ</button>
            <p id="dEditStatus" class="d-status" :class="{ bad: status.b.bad }" role="status">{{ status.b.msg }}</p>
          </form>
        </div></details>

        <details class="d-sec" :open="openSections.has('history')" @toggle="onToggle('history', $event)"><summary>سجل هذا الحساب</summary><div class="d-sec-body">
          <p v-if="hist.state === 'loading'" class="d-note">جارٍ التحميل…</p>
          <p v-else-if="hist.state === 'error'" class="d-status bad">{{ hist.error }}</p>
          <p v-else-if="!hist.entries.length" class="d-note">لا توجد إجراءات على هذا الحساب بعد.</p>
          <template v-else>
            <div class="log"><AuditEntry v-for="(e, i) in hist.entries" :key="i" :entry="e" :show-target="false" /></div>
            <button v-if="hist.total > hist.entries.length" class="link-btn" type="button" @click="act('allAudit')">عرض كل السجل ({{ num(hist.total) }})</button>
          </template>
        </div></details>

        <details class="d-sec" :open="openSections.has('danger')" @toggle="onToggle('danger', $event)"><summary>منطقة الخطر</summary><div class="d-sec-body">
          <p class="d-note">يُحذف الحساب وكل أسابيعه ومهامه نهائيًا ولا يمكن التراجع.</p>
          <button class="btn danger" type="button" :disabled="busy || data.user.id === me?.id || data.user.role === 'admin'" @click="act('delete')"><i class="ph ph-trash"></i> حذف الحساب وبياناته</button>
        </div></details>
      </div>
    </div>
  </dialog>
</template>
