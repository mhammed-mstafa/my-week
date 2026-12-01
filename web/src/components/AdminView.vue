<script setup>
// The admin dashboard at /v2/admin. The dashboard modules (overview, users, audit) are the production ones, run
// unchanged against this markup, so the admin screens behave exactly as before while the rest of the app is Vue.
import { onBeforeUnmount, onMounted } from 'vue';

let link;
onMounted(async () => {
  document.body.classList.remove('booting', 'locked');
  document.body.classList.add('admin');
  link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/admin.css';
  document.head.append(link);
  await import('@legacy/admin/main.js');
});
onBeforeUnmount(() => { document.body.classList.remove('admin'); link?.remove(); });
</script>

<template>
  <div>
<!-- Not an admin / not signed in -->
<div class="gate" id="gate" hidden>
  <div class="auth-card">
    <svg class="logo" aria-hidden="true"><use href="#logo"/></svg>
    <h2 id="gateTitle"></h2>
    <p class="auth-sub" id="gateMsg"></p>
    <a class="btn primary" href="/v2/"><span>العودة إلى أسبوعي</span></a>
    <button class="link-btn" id="gateRetry" type="button" hidden>إعادة المحاولة</button>
  </div>
</div>

<div class="wrap" id="app" hidden>
  <header class="top">
    <div class="top-row">
      <div class="brand">
        <svg class="logo" aria-hidden="true"><use href="#logo"/></svg>
        <div><h1>لوحة التحكم</h1><small id="who"></small></div>
      </div>
      <div class="tools">
        <button class="icon-btn" id="refresh" type="button" aria-label="تحديث"><i class="ph ph-arrows-clockwise"></i></button>
        <a class="icon-btn" href="/v2/" aria-label="العودة إلى التطبيق"><i class="ph ph-house"></i></a>
      </div>
    </div>
    <p class="updated" id="updated" role="status" aria-live="off"></p>
    <div class="tabs" role="tablist" aria-label="أقسام اللوحة">
      <button type="button" role="tab" id="tab-overview" aria-controls="panel-overview" aria-selected="true" data-tab="overview">نظرة عامة</button>
      <button type="button" role="tab" id="tab-users" aria-controls="panel-users" aria-selected="false" tabindex="-1" data-tab="users">المستخدمون</button>
      <button type="button" role="tab" id="tab-audit" aria-controls="panel-audit" aria-selected="false" tabindex="-1" data-tab="audit">السجل</button>
    </div>
  </header>

  <main>
    <section id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
      <p class="a-error" id="overviewErr" role="alert" hidden></p>
      <div id="overviewBody"></div>
    </section>

    <section id="panel-users" role="tabpanel" aria-labelledby="tab-users" hidden>
      <div class="u-tools">
        <label class="af u-search"><span class="sr-only">بحث</span><input id="userSearch" type="search" placeholder="ابحث بالاسم أو الإيميل" maxlength="100" autocomplete="off"></label>
        <div class="u-filters" id="userFilters" role="group" aria-label="تصفية">
          <button type="button" class="day-chip" data-filter="all" aria-pressed="true">الكل</button>
          <button type="button" class="day-chip" data-filter="active" aria-pressed="false">نشط</button>
          <button type="button" class="day-chip" data-filter="disabled" aria-pressed="false">موقوف</button>
          <button type="button" class="day-chip" data-filter="admin" aria-pressed="false">أدمن</button>
        </div>
        <label class="af u-sort"><span>الترتيب</span>
          <select id="userSort">
            <option value="newest">الأحدث تسجيلًا</option>
            <option value="oldest">الأقدم تسجيلًا</option>
            <option value="login">آخر دخول</option>
            <option value="name">الاسم</option>
          </select>
        </label>
      </div>
      <p class="a-error" id="usersErr" role="alert" hidden></p>
      <p class="hint" id="usersCount" role="status"></p>
      <div id="userList"></div>
      <div class="pager" id="userPager" hidden>
        <button class="btn" id="userPrev" type="button"><i class="ph-bold ph-caret-right"></i> السابق</button>
        <span id="userPage"></span>
        <button class="btn" id="userNext" type="button">التالي <i class="ph-bold ph-caret-left"></i></button>
      </div>
    </section>

    <section id="panel-audit" role="tabpanel" aria-labelledby="tab-audit" hidden>
      <p class="hint">كل ما فعله الأدمن في الحسابات، الأحدث أولًا. لا يحتوي كلمات مرور ولا محتوى الدفاتر.</p>
      <label class="af u-sort"><span>نوع الإجراء</span><select id="auditAction"></select></label>
      <p class="a-error" id="auditErr" role="alert" hidden></p>
      <div id="auditList"></div>
      <button class="btn" id="auditMore" type="button" hidden>عرض المزيد</button>
    </section>
  </main>
</div>

<!-- One account -->
<dialog id="userDlg" aria-labelledby="userDlgTitle">
  <div class="dlg-head">
    <h2 id="userDlgTitle"></h2>
    <button class="icon-btn" id="userDlgClose" type="button" aria-label="إغلاق"><i class="ph-bold ph-x"></i></button>
  </div>
  <div class="dlg-body" id="userDlgBody"></div>
</dialog>


<dialog id="ask" class="ask" aria-labelledby="askMsg">
  <p id="askMsg"></p>
  <div class="ask-acts">
    <button class="btn primary" id="askOk" type="button"></button>
    <button class="btn" id="askNo" type="button">رجوع</button>
  </div>
</dialog>
  </div>
</template>
