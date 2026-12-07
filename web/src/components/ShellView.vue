<script setup>
// The notebook screen: header, moon summary, the habit grid, and the edit dialog.
import { ref } from 'vue';
import { useSwipe } from '@/lib/gestures.js';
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
const grid = ref(null);
// Swipe to change week on touch screens. RTL: the next week lies to the left, so dragging the page to the
// right (finger moves right) brings it in, and dragging left goes back, like turning pages of an Arabic book.
const area = ref(null);
useSwipe(area, {
  onSwipe: dir => session.step(dir === 'right' ? 1 : -1),
  enabled: () => session.phase === 'ready' && !session.editOpen && !document.querySelector('dialog[open]'),
});
const openEdit = () => { session.editOpen = true; };
// The empty notebook's "add first task" opens the inline card of the first period, like the header's "+".
const openAndAdd = () => grid.value?.startAdd();
</script>

<template>
  <div class="wrap">
    <WeekHeader @edit="openEdit" @share="share.openWeek()" />
    <main ref="area" class="swipe-area">
      <SummaryCard />
      <WeekGrid ref="grid" @add-first="openAndAdd"><DayBook @share-day="share.openDay($event)" /></WeekGrid>
    </main>
  </div>
  <EditDialog ref="edit" />
  <ShareDialog ref="share" />
</template>
