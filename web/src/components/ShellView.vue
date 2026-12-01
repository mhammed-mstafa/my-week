<script setup>
// The notebook screen: header, moon summary, the habit grid, and the edit dialog.
import { ref } from 'vue';
import EditDialog from '@/components/EditDialog.vue';
import SummaryCard from '@/components/SummaryCard.vue';
import WeekGrid from '@/components/WeekGrid.vue';
import WeekHeader from '@/components/WeekHeader.vue';
import { useSession } from '@/stores/session.js';

const session = useSession();
const edit = ref(null);
const openEdit = () => { session.editOpen = true; };
function openAndAdd() {
  openEdit();
  setTimeout(() => edit.value?.addItem(), 0);
}
</script>

<template>
  <div class="wrap">
    <WeekHeader @edit="openEdit" />
    <main>
      <SummaryCard />
      <WeekGrid @add-first="openAndAdd" />
    </main>
  </div>
  <EditDialog ref="edit" />
</template>
