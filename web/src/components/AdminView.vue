<script setup>
// The admin dashboard at /v2/admin. The page is only an interface: every route checks the admin role again on the server.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { dismissAsk } from '@/lib/dialogs.js';
import { ago, buildHash, fetchSession, parseHash } from '@/lib/legacy.js';
import AdminAudit from './admin/AdminAudit.vue';
import AdminOverview from './admin/AdminOverview.vue';
import AdminUserSheet from './admin/AdminUserSheet.vue';
import AdminUsers from './admin/AdminUsers.vue';

const TABS = [['overview', 'نظرة عامة'], ['users', 'المستخدمون'], ['audit', 'السجل']];
const UPDATED_TICK_MS = 30000;

const phase = ref('loading'); // loading | gate | ready
const gate = ref({ title: '', msg: '', retry: false });
const me = ref(null);
const current = ref(null);
const updatedAt = ref(null);
const now = ref(Date.now());
const refreshing = ref(false);
const panels = { overview: ref(null), users: ref(null), audit: ref(null) };
const overview = panels.overview, users = panels.users, audit = panels.audit;
const sheet = ref(null);
const tablist = ref(null);

// A change to an account makes the other tabs stale; they reload the next time they are opened.
const stale = new Set();
const loaded = new Set();
let tick;

function showGate(title, msg, retry = false) {
  phase.value = 'gate';
  gate.value = { title, msg, retry };
  sheet.value?.close();
  dismissAsk(false);
}

// Any admin call that fails with 401 / 403 (the session ended, or the role was taken away while the page was
// open) sends the admin to the gate instead of leaving a half-working page. Returns true when it handled the error.
function fail(e) {
  if (e.status === 401) showGate('انتهت الجلسة', 'افتح التطبيق وسجّل الدخول بحساب الأدمن، ثم ارجع إلى هنا.');
  else if (e.status === 403) showGate('غير مصرّح', 'لم تعد تملك صلاحية الأدمن.');
  else return false;
  return true;
}

const updatedText = computed(() => (updatedAt.value ? `آخر تحديث: ${ago(new Date(updatedAt.value).toISOString(), now.value)}` : ''));

async function load(name) {
  refreshing.value = true;
  try {
    await panels[name].value.load();
    updatedAt.value = Date.now();
    now.value = Date.now();
  } finally {
    refreshing.value = false;
  }
}

function go(route) {
  const hash = buildHash(route);
  if (location.hash === hash) return apply(parseHash(hash));
  location.hash = hash; // fires hashchange, which applies it (and makes the back button work)
}

async function apply(route) {
  const name = route.tab;
  const changed = name !== current.value;
  current.value = name;
  if (name === 'users') {
    if (route.filter) users.value.setFilter(route.filter);
    if (route.id) sheet.value.open(route.id); else sheet.value.close();
  } else sheet.value.close();
  if (!loaded.has(name) || stale.has(name) || (name === 'users' && route.filter)) {
    loaded.add(name);
    stale.delete(name);
    await load(name);
  } else if (changed) now.value = Date.now();
}

async function start() {
  phase.value = 'loading';
  try {
    me.value = (await fetchSession([])).user;
  } catch (e) {
    if (e.status === 401) return showGate('سجّل الدخول أولًا', 'افتح التطبيق وسجّل الدخول بحساب الأدمن، ثم ارجع إلى هنا.');
    return showGate('تعذّر الاتصال', e.message, true);
  }
  if (!me.value.isAdmin) return showGate('غير مصرّح', 'هذه الصفحة لمديري التطبيق فقط.');
  phase.value = 'ready';
  await nextTick();
  await apply(parseHash(location.hash));
}

// Arrow keys move between tabs (RTL: the right arrow is "previous").
function onTabKey(e) {
  const step = { ArrowRight: -1, ArrowLeft: 1 }[e.key];
  if (!step) return;
  const names = TABS.map(t => t[0]);
  const next = names[(names.indexOf(current.value) + step + names.length) % names.length];
  go({ tab: next });
  nextTick(() => document.getElementById(`tab-${next}`)?.focus());
  e.preventDefault();
}

const onHash = () => { if (phase.value === 'ready') apply(parseHash(location.hash)); };
const sheetClosed = () => { if (parseHash(location.hash).id) go({ tab: 'users' }); };

onMounted(async () => {
  document.body.classList.remove('booting', 'locked');
  document.body.classList.add('admin');
  await import('@/admin.css'); // only the dashboard loads its styles
  tick = setInterval(() => { now.value = Date.now(); }, UPDATED_TICK_MS);
  addEventListener('hashchange', onHash);
  start();
});
onBeforeUnmount(() => {
  document.body.classList.remove('admin');
  clearInterval(tick);
  removeEventListener('hashchange', onHash);
});
</script>

<template>
  <div>
    <!-- Not an admin / not signed in -->
    <div id="gate" class="gate" :hidden="phase !== 'gate'">
      <div class="auth-card">
        <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
        <h2 id="gateTitle">{{ gate.title }}</h2>
        <p id="gateMsg" class="auth-sub">{{ gate.msg }}</p>
        <a class="btn primary" href="/v2/"><span>العودة إلى أسبوعي</span></a>
        <button id="gateRetry" class="link-btn" type="button" :hidden="!gate.retry" @click="start">إعادة المحاولة</button>
      </div>
    </div>

    <div id="app" class="wrap" :hidden="phase !== 'ready'">
      <header class="top">
        <div class="top-row">
          <div class="brand">
            <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
            <div><h1>لوحة التحكم</h1><small id="who"><span v-if="me" dir="ltr">{{ me.email }}</span></small></div>
          </div>
          <div class="tools">
            <button id="refresh" class="icon-btn" :class="{ spin: refreshing }" type="button" aria-label="تحديث" :disabled="refreshing" @click="load(current)"><i class="ph ph-arrows-clockwise"></i></button>
            <a class="icon-btn" href="/v2/" aria-label="العودة إلى التطبيق"><i class="ph ph-house"></i></a>
          </div>
        </div>
        <p id="updated" class="updated" role="status" aria-live="off">{{ updatedText }}</p>
        <div ref="tablist" class="tabs" role="tablist" aria-label="أقسام اللوحة" @keydown="onTabKey">
          <button v-for="[name, label] in TABS" :id="`tab-${name}`" :key="name" type="button" role="tab" :aria-controls="`panel-${name}`"
            :aria-selected="String(current === name)" :tabindex="current === name ? 0 : -1" @click="go({ tab: name })">{{ label }}</button>
        </div>
      </header>

      <main>
        <AdminOverview v-show="current === 'overview'" ref="overview" :fail="fail" />
        <AdminUsers v-show="current === 'users'" ref="users" :fail="fail" />
        <AdminAudit v-show="current === 'audit'" ref="audit" :fail="fail" />
      </main>
    </div>

    <AdminUserSheet ref="sheet" :me="me" :fail="fail" :reload-list="() => users?.load()"
      @changed="stale.add('overview'); stale.add('audit')" @open-audit="go({ tab: 'audit' })" @closed="sheetClosed" />
  </div>
</template>
