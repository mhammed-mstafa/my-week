// The notebook as a whole: export to a file, import from one, erase. Same rules as production's ui/backup.js.
import {
  MESSAGES, TIMING, defaultItems, deleteNotebook, exportNotebook, importNotebook, isNotebook, keyOf, prevKey, startNotebook,
} from '@/lib/legacy.js';
import { ask, say } from '@/lib/dialogs.js';

function download(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `my-week-${keyOf(new Date())}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), TIMING.DOWNLOAD_REVOKE_MS);
}

async function readNotebookFile(file) {
  try {
    const parsed = JSON.parse(await file.text());
    return isNotebook(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

// `session` is the Pinia session store; `ui.setBusy(bool)` freezes the dialog while a request replaces the notebook.
export function createBackup(session, ui) {
  const nb = session.notebook, sync = session.sync;

  async function replacing(button, work) {
    ui.setBusy(true);
    try {
      await sync.whilePaused(work);
    } finally {
      ui.setBusy(false);
      button?.focus();
    }
  }

  async function exportFile() {
    try {
      await sync.flush();
      if (sync.hasDirty()) throw new Error('تعذّر حفظ آخر تعديلاتك قبل التصدير، حاول مرة أخرى.');
      download(await exportNotebook());
    } catch (err) {
      say(err.message);
    }
  }

  async function importFile(file, button) {
    const notebook = await readNotebookFile(file);
    if (!notebook) return say(MESSAGES.BAD_FILE);
    if (!await ask('سيُستبدل دفترك الحالي بالنسخة المستوردة. متابعة؟', 'استبدال الدفتر', true)) return;
    let reloaded = true;
    try {
      await replacing(button, async () => {
        await importNotebook(notebook);
        sync.discardPending();
        await session.load(nb.cur).catch(() => { reloaded = false; });
      });
    } catch (err) {
      return say(err.status === 400 ? MESSAGES.BAD_FILE : err.message);
    }
    if (!reloaded) return say('تم الاستيراد لكن تعذّر تحديث الشاشة. أعد تحميل الصفحة.');
    session.showWeek(false);
  }

  async function erase(button) {
    if (!await ask('سيتم مسح كل البيانات نهائيًا. هل أنت متأكد؟', 'مسح نهائيًا', true)) return;
    try {
      await replacing(button, async () => {
        await deleteNotebook();
        sync.discardPending();
      });
    } catch (err) {
      return say(err.message);
    }
    const items = defaultItems(), keys = [nb.cur, prevKey(nb.cur)];
    startNotebook(nb, keys, items);
    sync.setLoaded(keys);
    sync.markBaseDirty(items);
    session.showWeek(false);
  }

  return { exportFile, importFile, erase };
}
