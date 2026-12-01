<script setup>
// "نظرة عامة": the headline numbers, daily activity and the platform-wide completion rate.
import { ref } from 'vue';
import { adminStats, buildHash, num } from '@/lib/legacy.js';
import DailyChart from './DailyChart.vue';
import WeekBars from './WeekBars.vue';

const props = defineProps({ fail: { type: Function, required: true } });
const data = ref(null);
const err = ref('');
const loading = ref(false);

async function load() {
  err.value = '';
  loading.value = true;
  try {
    data.value = await adminStats();
  } catch (e) {
    if (!props.fail(e)) {
      data.value = null;
      err.value = e.message;
    }
  } finally {
    loading.value = false;
  }
}
defineExpose({ load });
</script>

<template>
  <section id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
    <p id="overviewErr" class="a-error" role="alert" :hidden="!err">{{ err }}</p>
    <div id="overviewBody" :class="{ loading: loading && data }">
      <template v-if="loading && !data">
        <div class="skel" aria-hidden="true"><i class="skel-hero"></i><i></i><i></i><i class="skel-chart"></i></div>
        <span class="sr-only" role="status">جارٍ التحميل…</span>
      </template>
      <template v-if="data">
        <div class="a-section">
          <div class="hero">
            <a class="hero-link" :href="buildHash({ tab: 'users' })"><b>{{ num(data.overview.total) }}</b><span>إجمالي المستخدمين</span></a>
            <div><b>{{ num(data.overview.active7) }}</b><span>نشطون هذا الأسبوع</span></div>
            <div><b>{{ num(data.overview.new7) }}</b><span>جدد هذا الأسبوع</span></div>
          </div>
          <div class="kv">
            <div><span>الجدد خلال ٣٠ يومًا</span><strong>{{ num(data.overview.new30) }}</strong></div>
            <div><span>نشطون خلال ٣٠ يومًا</span><strong>{{ num(data.overview.active30) }}</strong></div>
            <div><span>دخلوا خلال ٧ أيام</span><strong>{{ num(data.overview.login7) }}</strong></div>
            <a class="kv-link" :href="buildHash({ tab: 'users', filter: 'disabled' })"><span>موقوفون</span><strong>{{ num(data.overview.disabled) }}</strong><i class="ph ph-caret-left" aria-hidden="true"></i></a>
            <a class="kv-link" :href="buildHash({ tab: 'users', filter: 'admin' })"><span>أدمن</span><strong>{{ num(data.overview.admins) }}</strong><i class="ph ph-caret-left" aria-hidden="true"></i></a>
          </div>
        </div>
        <div class="overview-grid">
          <div class="a-section">
            <h3>النشاط اليومي</h3>
            <p>مستخدمون عدّلوا دفترهم في اليوم. المس عمودًا لتعرف قيمته. الأيام القديمة قد تُظهر أقل من الحقيقة لأن كل أسبوع يحفظ آخر تعديل فقط.</p>
            <DailyChart id="active" :rows="data.activity" field="active" label="مستخدمون نشطون" />
          </div>
          <div class="a-section">
            <h3>التسجيلات الجديدة</h3>
            <p>عدد الحسابات المنشأة في كل يوم من آخر ٣٠ يومًا.</p>
            <DailyChart id="signups" :rows="data.activity" field="signups" label="تسجيلات جديدة" alt />
          </div>
        </div>
        <div class="a-section">
          <h3>نسبة الإنجاز في آخر ٦ أسابيع</h3>
          <p>من الخانات التي عُلِّمت (أنجزت أو فاتت) عند كل المستخدمين. الخانات الفارغة لا تُحسب.</p>
          <WeekBars :rows="data.completion" notebooks />
        </div>
      </template>
    </div>
  </section>
</template>
