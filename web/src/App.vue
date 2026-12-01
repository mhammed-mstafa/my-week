<script setup>
import { onMounted, watchEffect } from 'vue';
import AuthForm from '@/components/AuthForm.vue';
import BootView from '@/components/BootView.vue';
import ConnectionPill from '@/components/ConnectionPill.vue';
import AdminView from '@/components/AdminView.vue';
import AskDialog from '@/components/AskDialog.vue';
import SignFooter from '@/components/SignFooter.vue';
import ShellView from '@/components/ShellView.vue';
import { useSession } from '@/stores/session.js';

const session = useSession();
// /v2/admin is the dashboard (its own sign-in check); everything else is the notebook.
const isAdmin = location.pathname.replace(/\/+$/, '') === '/v2/admin';
onMounted(() => { if (!isAdmin) { session.init(); session.boot(); } });
// style.css drives the screens from these body classes, so v2 reuses it unchanged.
watchEffect(() => {
  if (isAdmin) return;
  document.body.classList.toggle('booting', session.phase === 'booting' || session.phase === 'failed');
  document.body.classList.toggle('locked', session.phase === 'locked');
});
</script>

<template>
  <AdminView v-if="isAdmin" />
  <template v-else>
  <ConnectionPill />
  <BootView v-if="session.phase === 'booting' || session.phase === 'failed'" />
  <ShellView v-if="session.phase === 'ready'" />
  <AuthForm v-if="session.phase === 'locked'" />
  <SignFooter />
  <AskDialog />
  </template>
</template>
