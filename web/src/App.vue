<script setup>
import { onMounted, watchEffect } from 'vue';
import AuthForm from '@/components/AuthForm.vue';
import BootView from '@/components/BootView.vue';
import ConnectionPill from '@/components/ConnectionPill.vue';
import AskDialog from '@/components/AskDialog.vue';
import SignFooter from '@/components/SignFooter.vue';
import ShellView from '@/components/ShellView.vue';
import { useSession } from '@/stores/session.js';

const session = useSession();
onMounted(() => { session.init(); session.boot(); });
// style.css drives the screens from these body classes, so v2 reuses it unchanged.
watchEffect(() => {
  document.body.classList.toggle('booting', session.phase === 'booting' || session.phase === 'failed');
  document.body.classList.toggle('locked', session.phase === 'locked');
});
</script>

<template>
  <ConnectionPill />
  <BootView v-if="session.phase === 'booting' || session.phase === 'failed'" />
  <ShellView v-if="session.phase === 'ready'" />
  <AuthForm v-if="session.phase === 'locked'" />
  <SignFooter />
  <AskDialog />
</template>
