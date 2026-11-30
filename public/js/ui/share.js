// "Share the week, or one day, as a picture": the buttons, the preview sheet, and share / save / copy.
import { MESSAGES, SHARE, TIMING } from '../config.js';
import { prevKey } from '../dates.js';
import { $ } from '../dom.js';
import { buildShareModel, chooseSize, shareAlt, shareFileName } from '../share.js';
import { DEFAULT_SECTIONS, buildDayModel, chooseDaySize, dayShareAlt, dayShareFileName } from '../shareDay.js';
import { itemsOf, weekOf } from '../store.js';
import { elapsedDays } from '../week.js';
import { say } from './dialogs.js';
import { loadShareFonts } from './shareDraw.js';
import { drawShare } from './shareCanvas.js';
import { dayMeasure, drawShareDay } from './shareDayCanvas.js';

const DEFAULT_PREFS = { size: 'auto', notes: true };
const DEFAULT_DAY_PREFS = { size: 'auto', sections: { ...DEFAULT_SECTIONS } };

const sizeOk = value => value === 'auto' || value in SHARE.SIZES;

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHARE.PREFS_KEY));
    return {
      size: saved && sizeOk(saved.size) ? saved.size : DEFAULT_PREFS.size,
      notes: saved && typeof saved.notes === 'boolean' ? saved.notes : DEFAULT_PREFS.notes,
    };
  } catch (_) {
    return { ...DEFAULT_PREFS };
  }
}

// The day picture remembers its own size and which sections are on, separately from the week picture.
function loadDayPrefs() {
  const prefs = { size: DEFAULT_DAY_PREFS.size, sections: { ...DEFAULT_SECTIONS } };
  try {
    const saved = JSON.parse(localStorage.getItem(SHARE.DAY.PREFS_KEY));
    if (saved && sizeOk(saved.size)) prefs.size = saved.size;
    if (saved && saved.sections) {
      for (const key of Object.keys(prefs.sections)) {
        if (typeof saved.sections[key] === 'boolean') prefs.sections[key] = saved.sections[key];
      }
    }
  } catch (_) { /* private mode: the defaults are used */ }
  return prefs;
}

function savePrefs(key, prefs) {
  try { localStorage.setItem(key, JSON.stringify(prefs)); } catch (_) { /* private mode: just not remembered */ }
}

// Some browsers (desktop mostly) can't hand files to the system share sheet; the button is left out there.
const canShareFiles = (() => {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }); }
  catch (_) { return false; }
})();
const canCopyImage = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);

function saveBlob(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), TIMING.DOWNLOAD_REVOKE_MS);
}

export function createShare({ store }) {
  const dlg = $('#shareDlg'), canvas = $('#shareCanvas'), status = $('#shareStatus');
  const sendBtn = $('#shareSend'), saveBtn = $('#shareSave'), copyBtn = $('#shareCopy');
  const title = $('#shareTitle'), sizes = $('#shareSizes'), sections = $('#shareSections');
  const notesRow = $('#shareNotes').closest('label');
  const prefs = loadPrefs(), dayPrefs = loadDayPrefs();
  let token = 0; // a slower, older render must not overwrite a newer one
  let current = null; // { blob, name } of the picture on show
  let mode = 'week'; // 'week' or 'day'
  let dayIndex = 0;

  sendBtn.hidden = !canShareFiles;
  copyBtn.hidden = !canCopyImage;

  function setStatus(message) { status.textContent = message || ''; }
  function setReady(ready) {
    for (const b of [sendBtn, saveBtn, copyBtn]) b.disabled = !ready;
    $('#shareWait').hidden = ready;
  }

  function syncControls(sizeKey) {
    const day = mode === 'day', size = day ? dayPrefs.size : prefs.size;
    title.textContent = day ? 'مشاركة اليوم' : 'مشاركة الأسبوع';
    sections.hidden = !day;
    notesRow.hidden = day;
    $('#shareNotes').checked = prefs.notes;
    sizes.querySelectorAll('[data-size]').forEach(b => {
      const on = b.dataset.size === size;
      b.setAttribute('aria-pressed', on);
      b.textContent = b.dataset.size === 'auto' && on && sizeKey
        ? `${SHARE.SIZE_LABELS.auto} (${SHARE.SIZE_LABELS[sizeKey]})` : SHARE.SIZE_LABELS[b.dataset.size];
    });
    if (day) {
      sections.querySelectorAll('[data-sec]').forEach(b => b.setAttribute('aria-pressed', dayPrefs.sections[b.dataset.sec] !== false));
    }
  }

  const weekModel = () => buildShareModel({
    items: itemsOf(store),
    week: weekOf(store, store.cur),
    prevWeek: weekOf(store, prevKey(store.cur)),
    weekKey: store.cur,
    userName: store.user && store.user.name,
  });

  const dayModel = () => buildDayModel({
    items: itemsOf(store),
    week: weekOf(store, store.cur),
    weekKey: store.cur,
    index: dayIndex,
    userName: store.user && store.user.name,
  });

  async function render() {
    const mine = ++token;
    current = null;
    setReady(false);
    setStatus('');
    syncControls();
    try {
      await loadShareFonts();
      if (mine !== token) return;
      let name = '';
      if (mode === 'day') {
        const model = dayModel();
        const sizeKey = dayPrefs.size === 'auto' ? chooseDaySize(model, dayPrefs.sections, dayMeasure(canvas)) : dayPrefs.size;
        drawShareDay(canvas, model, sizeKey, dayPrefs.sections);
        canvas.setAttribute('aria-label', dayShareAlt(model));
        syncControls(sizeKey);
        name = dayShareFileName(store.cur, dayIndex);
      } else {
        const model = weekModel();
        const sizeKey = prefs.size === 'auto' ? chooseSize(model, prefs.notes) : prefs.size;
        drawShare(canvas, model, sizeKey, prefs.notes);
        canvas.setAttribute('aria-label', shareAlt(model));
        syncControls(sizeKey);
        name = shareFileName(store.cur);
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (mine !== token) return;
      if (!blob) throw new Error(MESSAGES.SHARE_FAILED);
      current = { blob, name };
      setReady(true);
    } catch (err) {
      if (mine !== token) return;
      setStatus(err.message || MESSAGES.SHARE_FAILED);
    }
  }

  async function send() {
    if (!current) return;
    const file = new File([current.blob], current.name, { type: 'image/png' });
    try {
      await navigator.share({ files: [file], title: 'أسبوعي' });
    } catch (err) {
      if (err && err.name === 'AbortError') return; // the person closed the share sheet
      say(MESSAGES.SHARE_FAILED);
    }
  }

  let copiedTimer = 0;
  async function copy() {
    if (!current) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': current.blob })]);
      setStatus('تم نسخ الصورة');
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => setStatus(''), 2500);
    } catch (_) {
      setStatus('تعذّر النسخ، استخدم «حفظ الصورة».');
    }
  }

  function refresh() {
    const btn = $('#shareBtn');
    const has = !!store.user && itemsOf(store).length > 0;
    btn.hidden = !has;
    const future = has && elapsedDays(store.cur) === 0;
    btn.disabled = future;
    btn.title = future ? MESSAGES.SHARE_FUTURE : '';
  }

  // One day of the week on screen. A day that has not started yet has nothing to share.
  function openDay(index) {
    if (!store.user || index >= elapsedDays(store.cur)) return;
    mode = 'day';
    dayIndex = index;
    dlg.showModal();
    render();
  }

  function close() {
    token++;
    if (dlg.open) dlg.close();
  }

  $('#shareBtn').onclick = () => {
    mode = 'week';
    dlg.showModal();
    render();
  };
  $('#shareClose').onclick = close;
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => { token++; });
  sizes.addEventListener('click', e => {
    const b = e.target.closest('[data-size]');
    const chosen = mode === 'day' ? dayPrefs : prefs;
    if (!b || b.dataset.size === chosen.size) return;
    chosen.size = b.dataset.size;
    savePrefs(mode === 'day' ? SHARE.DAY.PREFS_KEY : SHARE.PREFS_KEY, chosen);
    render();
  });
  sections.addEventListener('click', e => {
    const b = e.target.closest('[data-sec]');
    if (!b) return;
    const key = b.dataset.sec;
    const next = { ...dayPrefs.sections, [key]: !dayPrefs.sections[key] };
    // The picture is the day: at least one section has to stay on.
    if (!Object.values(next).some(Boolean)) return;
    dayPrefs.sections = next;
    savePrefs(SHARE.DAY.PREFS_KEY, dayPrefs);
    render();
  });
  $('#shareNotes').onchange = e => {
    prefs.notes = e.target.checked;
    savePrefs(SHARE.PREFS_KEY, prefs);
    render();
  };
  sendBtn.onclick = send;
  saveBtn.onclick = () => current && saveBlob(current.blob, current.name);
  copyBtn.onclick = copy;

  return { refresh, close, openDay };
}
