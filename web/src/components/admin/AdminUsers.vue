<script setup>
// "المستخدمون": search / filter / page through accounts. One account opens in AdminUserSheet.
import { onBeforeUnmount, reactive, ref } from 'vue';
import { adminUsers, ago, buildHash, num } from '@/lib/legacy.js';
import UserBadges from './UserBadges.vue';

const props = defineProps({ fail: { type: Function, required: true } });
const SEARCH_DEBOUNCE_MS = 300;
const FILTERS = [['all', 'الكل'], ['active', 'نشط'], ['disabled', 'موقوف'], ['admin', 'أدمن']];

const query = reactive({ q: '', page: 1, filter: 'all', sort: 'newest' });
const users = ref(null);
const total = ref(null);
const pages = ref(1);
const page = ref(1);
const err = ref('');
const busy = ref(false);
let seq = 0;
let timer;

const emptyText = () => {
  if (query.q) return `لا يوجد مستخدم يطابق «${query.q}».`;
  return { disabled: 'لا يوجد حسابات موقوفة.', admin: 'لا يوجد أدمن.', active: 'لا يوجد حسابات نشطة.' }[query.filter] || 'لا يوجد مستخدمون بعد.';
};

async function load() {
  const mine = ++seq;
  err.value = '';
  busy.value = true;
  try {
    const r = await adminUsers({ ...query });
    if (mine !== seq) return; // a newer search is already on its way
    users.value = r.users;
    total.value = r.total;
    pages.value = Math.max(1, Math.ceil(r.total / r.size));
    page.value = r.page;
  } catch (e) {
    if (mine !== seq || props.fail(e)) return;
    err.value = e.message;
  } finally {
    if (mine === seq) busy.value = false;
  }
}

function setFilter(filter) {
  query.filter = filter;
  query.page = 1;
}
function pick(filter) {
  setFilter(filter);
  // Keep the address in step with what is on screen, without adding a history entry per chip.
  history.replaceState(null, '', buildHash({ tab: 'users', filter }));
  load();
}
function onSearch(e) {
  clearTimeout(timer);
  timer = setTimeout(() => { query.q = e.target.value.trim(); query.page = 1; load(); }, SEARCH_DEBOUNCE_MS);
}
const onSort = () => { query.page = 1; load(); };
const step = d => { query.page += d; load(); };
const openUser = id => { location.hash = buildHash({ tab: 'users', id }); };

onBeforeUnmount(() => clearTimeout(timer));
defineExpose({ load, setFilter });
</script>

<template>
  <section id="panel-users" role="tabpanel" aria-labelledby="tab-users">
    <div class="u-tools">
      <label class="af u-search"><span class="sr-only">بحث</span><input id="userSearch" type="search" placeholder="ابحث بالاسم أو الإيميل" maxlength="100" autocomplete="off" @input="onSearch"></label>
      <div id="userFilters" class="u-filters" role="group" aria-label="تصفية">
        <button v-for="[key, label] in FILTERS" :key="key" type="button" class="day-chip" :aria-pressed="String(query.filter === key)" @click="pick(key)">{{ label }}</button>
      </div>
      <label class="af u-sort"><span>الترتيب</span>
        <select id="userSort" v-model="query.sort" @change="onSort">
          <option value="newest">الأحدث تسجيلًا</option>
          <option value="oldest">الأقدم تسجيلًا</option>
          <option value="login">آخر دخول</option>
          <option value="name">الاسم</option>
        </select>
      </label>
    </div>
    <p id="usersErr" class="a-error" role="alert" :hidden="!err">{{ err }}</p>
    <p id="usersCount" class="hint" role="status">{{ total === null ? '' : `${num(total)} مستخدم` }}</p>
    <div id="userList" :class="{ loading: busy }" :aria-busy="busy ? 'true' : null">
      <template v-if="users">
        <button v-for="u in users" :key="u.id" type="button" class="u-row" @click="openUser(u.id)">
          <span class="u-av" aria-hidden="true">{{ u.name.trim().charAt(0) }}</span>
          <span class="u-name"><span>{{ u.name }}</span><UserBadges :user="u" /></span>
          <i class="ph ph-caret-left" aria-hidden="true"></i>
          <span class="u-mail" dir="ltr">{{ u.email }}</span>
          <span class="u-meta">سجّل {{ ago(u.createdAt) }} · آخر نشاط: {{ ago(u.lastActive) }} · {{ num(u.weeks) }} أسبوع · {{ num(u.habits) }} {{ u.habits === 1 ? 'مهمة' : u.habits === 2 ? 'مهمتان' : u.habits <= 10 ? 'مهام' : 'مهمة' }}</span>
        </button>
        <p v-if="!users.length" class="empty-note">{{ emptyText() }}</p>
      </template>
    </div>
    <div id="userPager" class="pager" :hidden="pages <= 1">
      <button id="userPrev" class="btn" type="button" :disabled="page <= 1" @click="step(-1)"><i class="ph-bold ph-caret-right"></i> السابق</button>
      <span id="userPage">صفحة {{ num(page) }} من {{ num(pages) }}</span>
      <button id="userNext" class="btn" type="button" :disabled="page >= pages" @click="step(1)">التالي <i class="ph-bold ph-caret-left"></i></button>
    </div>
  </section>
</template>
