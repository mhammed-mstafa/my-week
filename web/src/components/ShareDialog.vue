<script setup>
// "Share the week, or one day, as a picture": preview sheet, size and section switches, share / save / copy.
import { computed, reactive, ref, watch } from 'vue';
import {
  DEFAULT_SECTIONS, MESSAGES, SHARE, TIMING, buildDayModel, buildShareModel, chooseDaySize, chooseSize, dayMeasure, dayShareAlt,
  dayShareFileName, drawShare, drawShareDay, itemsOf, loadShareFonts, prevKey, shareAlt, shareFileName, weekOf,
} from '@/lib/legacy.js';
import { say, useSwipeClose } from '@/lib/dialogs.js';
import { useSession } from '@/stores/session.js';

const session = useSession();
const nb = session.notebook;
const dlg = ref(null);
const canvas = ref(null);
useSwipeClose(dlg);

const sizeOk = value => value === 'auto' || value in SHARE.SIZES;
function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHARE.PREFS_KEY));
    return { size: saved && sizeOk(saved.size) ? saved.size : 'auto', notes: saved && typeof saved.notes === 'boolean' ? saved.notes : true };
  } catch (_) { return { size: 'auto', notes: true }; }
}
function loadDayPrefs() {
  const prefs = { size: 'auto', sections: { ...DEFAULT_SECTIONS } };
  try {
    const saved = JSON.parse(localStorage.getItem(SHARE.DAY.PREFS_KEY));
    if (saved && sizeOk(saved.size)) prefs.size = saved.size;
    if (saved && saved.sections) for (const k of Object.keys(prefs.sections)) if (typeof saved.sections[k] === 'boolean') prefs.sections[k] = saved.sections[k];
  } catch (_) { /* private mode: defaults */ }
  return prefs;
}
const savePrefs = (key, prefs) => { try { localStorage.setItem(key, JSON.stringify(prefs)); } catch (_) { /* not remembered */ } };

const canShareFiles = (() => {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch (_) { return false; }
})();
const canCopyImage = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);

const prefs = reactive(loadPrefs());
const dayPrefs = reactive(loadDayPrefs());
const mode = ref('week');
const dayIndex = ref(0);
const status = ref('');
const ready = ref(false);
const autoSize = ref('');
const alt = ref('معاينة صورة الأسبوع');
let token = 0, current = null, copiedTimer = 0;

const isDay = computed(() => mode.value === 'day');
const size = computed(() => (isDay.value ? dayPrefs.size : prefs.size));
const sizeLabel = key => (key === 'auto' && size.value === 'auto' && autoSize.value
  ? `${SHARE.SIZE_LABELS.auto} (${SHARE.SIZE_LABELS[autoSize.value]})` : SHARE.SIZE_LABELS[key]);

async function render() {
  const mine = ++token;
  current = null;
  ready.value = false;
  status.value = '';
  autoSize.value = '';
  try {
    await loadShareFonts();
    if (mine !== token) return;
    const c = canvas.value;
    let name;
    if (isDay.value) {
      const model = buildDayModel({ items: itemsOf(nb), week: weekOf(nb, nb.cur), weekKey: nb.cur, index: dayIndex.value, userName: nb.user && nb.user.name });
      const key = dayPrefs.size === 'auto' ? chooseDaySize(model, dayPrefs.sections, dayMeasure(c)) : dayPrefs.size;
      drawShareDay(c, model, key, dayPrefs.sections);
      alt.value = dayShareAlt(model);
      autoSize.value = key;
      name = dayShareFileName(nb.cur, dayIndex.value);
    } else {
      const model = buildShareModel({ items: itemsOf(nb), week: weekOf(nb, nb.cur), prevWeek: weekOf(nb, prevKey(nb.cur)), weekKey: nb.cur, userName: nb.user && nb.user.name });
      const key = prefs.size === 'auto' ? chooseSize(model, prefs.notes) : prefs.size;
      drawShare(c, model, key, prefs.notes);
      alt.value = shareAlt(model);
      autoSize.value = key;
      name = shareFileName(nb.cur);
    }
    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
    if (mine !== token) return;
    if (!blob) throw new Error(MESSAGES.SHARE_FAILED);
    current = { blob, name };
    ready.value = true;
  } catch (err) {
    if (mine !== token) return;
    status.value = err.message || MESSAGES.SHARE_FAILED;
  }
}

function open(m, index = 0) {
  mode.value = m;
  dayIndex.value = index;
  dlg.value.showModal();
  render();
}
function close() { token++; if (dlg.value.open) dlg.value.close(); }
defineExpose({
  openWeek: () => open('week'),
  openDay(index) {
    if (!nb.user || index >= session.summaryData.elapsed) return;
    open('day', index);
  },
  close,
});

// Signing out or expiry closes the sheet.
watch(() => nb.user, user => { if (!user) close(); });

function pickSize(key) {
  const chosen = isDay.value ? dayPrefs : prefs;
  if (key === chosen.size) return;
  chosen.size = key;
  savePrefs(isDay.value ? SHARE.DAY.PREFS_KEY : SHARE.PREFS_KEY, chosen);
  render();
}
function toggleSection(key) {
  const next = { ...dayPrefs.sections, [key]: !dayPrefs.sections[key] };
  if (!Object.values(next).some(Boolean)) return; // at least one section stays on
  dayPrefs.sections = next;
  savePrefs(SHARE.DAY.PREFS_KEY, dayPrefs);
  render();
}
function setNotes(e) {
  prefs.notes = e.target.checked;
  savePrefs(SHARE.PREFS_KEY, prefs);
  render();
}

function saveBlob(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), TIMING.DOWNLOAD_REVOKE_MS);
}
const save = () => current && saveBlob(current.blob, current.name);
async function send() {
  if (!current) return;
  const file = new File([current.blob], current.name, { type: 'image/png' });
  try {
    await navigator.share({ files: [file], title: 'أسبوعي' });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    say(MESSAGES.SHARE_FAILED);
  }
}
async function copy() {
  if (!current) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': current.blob })]);
    status.value = 'تم نسخ الصورة';
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => { status.value = ''; }, 2500);
  } catch (_) {
    status.value = 'تعذّر النسخ، استخدم «حفظ الصورة».';
  }
}
const SECTIONS = [['items', 'البنود'], ['sessions', 'الجلسات'], ['log', 'سجل الوقت'], ['notes', 'الملاحظات']];
const SIZES = ['auto', 'portrait', 'story'];
</script>

<template>
  <dialog id="shareDlg" ref="dlg" aria-labelledby="shareTitle" @close="token++" @click="$event.target === dlg && close()">
    <div class="dlg-head">
      <h2 id="shareTitle">{{ isDay ? 'مشاركة اليوم' : 'مشاركة الأسبوع' }}</h2>
      <button id="shareClose" class="icon-btn" aria-label="إغلاق" @click="close"><i class="ph-bold ph-x" /></button>
    </div>
    <div class="dlg-body">
      <div class="share-stage">
        <canvas id="shareCanvas" ref="canvas" role="img" :aria-label="alt" />
        <div id="shareWait" class="share-wait" :hidden="ready">جارٍ تجهيز الصورة…</div>
      </div>
      <div id="shareSizes" class="seg" role="group" aria-label="مقاس الصورة">
        <button v-for="k in SIZES" :key="k" type="button" class="day-chip" :data-size="k" :aria-pressed="k === size" @click="pickSize(k)">{{ sizeLabel(k) }}</button>
      </div>
      <div v-show="isDay" id="shareSections" class="seg sections" role="group" aria-label="أقسام الصورة">
        <button v-for="[k, label] in SECTIONS" :key="k" type="button" class="day-chip" :data-sec="k" :aria-pressed="dayPrefs.sections[k] !== false" @click="toggleSection(k)">{{ label }}</button>
      </div>
      <label v-show="!isDay" class="share-opt"><input id="shareNotes" type="checkbox" :checked="prefs.notes" @change="setNotes"> تضمين البدايات والنهايات المكتوبة</label>
      <p id="shareStatus" class="hint" role="status">{{ status }}</p>
      <div class="btn-row share-acts">
        <button v-if="canShareFiles" id="shareSend" class="btn primary" type="button" :disabled="!ready" @click="send"><i class="ph-bold ph-share-network" /> مشاركة</button>
        <button id="shareSave" class="btn" type="button" :disabled="!ready" @click="save"><i class="ph ph-download-simple" /> حفظ الصورة</button>
        <button v-if="canCopyImage" id="shareCopy" class="btn" type="button" :disabled="!ready" @click="copy"><i class="ph ph-copy" /> نسخ</button>
      </div>
    </div>
  </dialog>
</template>
