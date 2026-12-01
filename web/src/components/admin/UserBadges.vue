<script setup>
defineProps({ user: { type: Object, required: true } });
</script>

<template>
  <span v-if="user.role === 'admin'" class="badge admin">أدمن</span><span v-if="user.disabled" class="badge off">موقوف</span>
</template>
