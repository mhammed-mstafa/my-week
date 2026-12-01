<script setup>
import { useSession } from '@/stores/session.js';
const session = useSession();
</script>

<template>
  <div class="boot" id="boot" role="status" aria-live="polite">
    <div v-if="session.phase === 'booting'" class="boot-skel" aria-hidden="true">
      <div class="brand">
        <svg class="logo"><use href="#logo" /></svg>
        <div><h1>أسبوعي</h1><small>دفتر العادات والبدايات</small></div>
      </div>
      <div class="sk sk-sum"><span class="sk-moon"></span><span class="sk-lines"><i></i><i></i></span></div>
      <div class="sk sk-row"></div>
      <div class="sk sk-row"></div>
      <div class="sk sk-row"></div>
    </div>
    <span class="sr-only">{{ session.phase === 'failed' ? '' : 'جارٍ التحميل…' }}</span>
    <div v-if="session.phase === 'failed'" class="auth-card boot-fail">
      <div class="mark"><i class="ph-bold ph-wifi-slash"></i></div>
      <h2>تعذّر الاتصال</h2>
      <p class="auth-sub">{{ session.failMessage }}</p>
      <button class="btn primary" type="button" @click="session.boot"><span>إعادة المحاولة</span></button>
    </div>
  </div>
</template>
