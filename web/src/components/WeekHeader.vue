<script setup>
import { computed } from 'vue';
import { itemsOf as legacyItems, MESSAGES, todayKey, weekHijriText, weekRangeText } from '@/lib/legacy.js';
import { useSession } from '@/stores/session.js';

const emit = defineEmits(['edit', 'share']);
const session = useSession();
const hasItems = computed(() => !!session.notebook.user && legacyItems(session.notebook).length > 0);
const futureWeek = computed(() => hasItems.value && session.summaryData.elapsed === 0);
const cur = computed(() => session.notebook.cur);
const isToday = computed(() => { session.tick; return cur.value === todayKey(); });
</script>

<template>
  <header class="top">
    <div class="top-row">
      <div class="brand">
        <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
        <div><h1>أسبوعي</h1><small>دفتر العادات والبدايات</small></div>
      </div>
      <div class="tools">
        <span id="saved" class="saved" :class="{ on: session.savedOn }" aria-hidden="true"><i class="dot"></i> <span>تم الحفظ</span></span>
        <span id="savedNote" class="sr-only" role="status">{{ session.savedNote }}</span>
        <button v-show="hasItems" id="shareBtn" class="icon-btn" aria-label="مشاركة الأسبوع كصورة" :disabled="futureWeek" :title="futureWeek ? MESSAGES.SHARE_FUTURE : null" @click="emit('share')"><i class="ph ph-share-network" /></button>
        <button id="editBtn" class="icon-btn" aria-label="تعديل البنود والبيانات" @click="emit('edit')"><i class="ph ph-gear-six" /></button>
      </div>
    </div>
    <div class="weekbar">
      <div class="week-title"><div id="range" class="range">{{ weekRangeText(cur) }}</div><div id="hijri" class="hijri">{{ weekHijriText(cur) }}</div></div>
      <div class="nav">
        <button v-show="!isToday" id="todayBtn" class="today-btn" @click="session.goTo(todayKey())">هذا الأسبوع</button>
        <button id="prevBtn" class="icon-btn" aria-label="الأسبوع السابق" @click="session.step(-1)"><i class="ph-bold ph-caret-right" /></button>
        <button id="nextBtn" class="icon-btn" aria-label="الأسبوع التالي" @click="session.step(1)"><i class="ph-bold ph-caret-left" /></button>
      </div>
    </div>
    <div id="banner" aria-live="polite">
      <div v-if="session.bannerText" class="banner"><i class="ph-bold ph-warning" /> {{ session.bannerText }}</div>
    </div>
  </header>
</template>
