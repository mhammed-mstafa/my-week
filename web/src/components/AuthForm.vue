<script setup>
import { onMounted, ref } from 'vue';
import { LIMITS } from '@/lib/legacy.js';
import { useSession } from '@/stores/session.js';

const session = useSession();
const registering = ref(false);
const name = ref('');
const email = ref('');
const password = ref('');
const busy = ref(false);
const emailEl = ref(null);
onMounted(() => emailEl.value?.focus());

function toggle() {
  registering.value = !registering.value;
  session.authError = '';
}

async function onSubmit() {
  busy.value = true;
  await session.submit({ registering: registering.value, name: name.value.trim(), email: email.value.trim(), password: password.value });
  busy.value = false;
  if (session.phase === 'ready') name.value = email.value = password.value = '';
}
</script>

<template>
  <div class="auth" role="dialog" aria-labelledby="authTitle">
    <form class="auth-card" novalidate @submit.prevent="onSubmit">
      <svg class="logo" aria-hidden="true"><use href="#logo" /></svg>
      <h2 id="authTitle">{{ registering ? 'إنشاء حساب' : 'تسجيل الدخول' }}</h2>
      <p class="auth-sub">أسبوعي — دفتر العادات والبدايات</p>
      <label v-show="registering" class="af"><span>الاسم</span><input v-model="name" type="text" autocomplete="name" maxlength="60" :required="registering"></label>
      <label class="af"><span>الإيميل</span><input ref="emailEl" v-model="email" type="email" dir="ltr" autocomplete="email" inputmode="email" required></label>
      <label class="af"><span>كلمة المرور</span><input v-model="password" type="password" dir="ltr" :autocomplete="registering ? 'new-password' : 'current-password'" :minlength="registering ? LIMITS.PASSWORD_MIN : 0" required></label>
      <p v-show="registering" class="auth-help">٨ أحرف على الأقل.</p>
      <p v-show="session.authError" class="auth-err" role="alert">{{ session.authError }}</p>
      <button class="btn primary" type="submit" :disabled="busy"><span>{{ registering ? 'إنشاء الحساب' : 'تسجيل الدخول' }}</span></button>
      <button class="link-btn" type="button" @click="toggle">{{ registering ? 'لدي حساب بالفعل' : 'إنشاء حساب جديد' }}</button>
    </form>
  </div>
</template>
