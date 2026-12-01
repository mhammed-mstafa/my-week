<script setup>
// The notebook screen: header, moon summary, the habit grid, and the edit dialog.
import { ref } from 'vue';
import DayBook from '@/components/DayBook.vue';
import EditDialog from '@/components/EditDialog.vue';
import ShareDialog from '@/components/ShareDialog.vue';
import SummaryCard from '@/components/SummaryCard.vue';
import WeekGrid from '@/components/WeekGrid.vue';
import WeekHeader from '@/components/WeekHeader.vue';
import { useSession } from '@/stores/session.js';

const session = useSession();
const edit = ref(null);
const share = ref(null);
const openEdit = () => { session.editOpen = true; };
function openAndAdd() {
  openEdit();
  setTimeout(() => edit.value?.addItem(), 0);
}
</script>

<template>
  <div class="wrap">
    <WeekHeader @edit="openEdit" @share="share.openWeek()" />
    <main>
      <SummaryCard />
      <WeekGrid @add-first="openAndAdd"><DayBook @share-day="share.openDay($event)" /></WeekGrid>
    </main>
  </div>
  <EditDialog ref="edit" />
  <ShareDialog ref="share" />
</template>
