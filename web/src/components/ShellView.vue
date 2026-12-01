<script setup>
// Phase 1 placeholder: proves sign-in, session load and sign-out work. The week screen arrives in phase 2.
import { useSession } from '@/stores/session.js';
const session = useSession();
</script>

<template>
  <div class="wrap">
    <header class="top">
      <div class="top-row">
        <div class="brand">
          <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
          <div><h1>أسبوعي</h1><small>دفتر العادات والبدايات</small></div>
        </div>
      </div>
    </header>
    <main>
      <div class="acct">
        <div><strong>{{ session.notebook.user?.name }}</strong><small dir="ltr">{{ session.notebook.user?.email }}</small></div>
        <button class="btn sign-out" @click="session.signOut">خروج <i class="ph ph-sign-out"></i></button>
      </div>
      <p class="hint">النسخة الجديدة (v2) قيد البناء: المرحلة ١.</p>
    </main>
  </div>
</template>
