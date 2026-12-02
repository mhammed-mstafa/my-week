// Notifications: a bell on each item row sets that item's own reminder; the general dialog
// (daily reminder, Friday summary, test) opens from "إدارة الإشعارات" in the edit dialog.
// Server-side Web Push (public/js/push.js) so they arrive with the page closed.
import { $ } from '../dom.js';
import { say } from './dialogs.js';
import { pushSupported, pushPermission, enablePush, disablePush, currentEndpoint, loadPushSettings, savePushSettings, sendTestPush, DEFAULT_PUSH_SETTINGS } from '../push.js';

export const toTime = t => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
const fromTime = v => { const [h, m] = String(v || '21:00').split(':').map(Number); return { hour: h || 0, minute: m || 0 }; };

export function createPushSettings({ items, onItemsChanged = () => {} }) {
  let settings = { ...DEFAULT_PUSH_SETTINGS };
  let endpoint = '';
  let saving = false;

  const box = () => $('#pushBox');
  const note = t => { $('#pushNote').textContent = t; };

  function fill() {
    $('#pushDailyOn').checked = !!settings.daily.on;
    $('#pushDailyTime').value = toTime(settings.daily);
    $('#pushWeeklyOn').checked = !!settings.weekly.on;
    $('#pushWeeklyTime').value = toTime(settings.weekly);
  }

  // One pipeline for every change: enable push on the first reminder that turns on,
  // disable it when the last one goes off, then save. Mutates a copy; commits on success.
  async function persist(mutate) {
    if (saving) return false;
    saving = true;
    const next = { ...settings, daily: { ...settings.daily }, weekly: { ...settings.weekly }, items: { ...settings.items } };
    let ok = false;
    try {
      mutate(next);
      const anyOn = next.daily.on || next.weekly.on || Object.values(next.items).some(t => t.on);
      if (anyOn && !endpoint) {
        endpoint = await enablePush();
        note('التذكيرات متظبطة على المتصفح ده وبتشتغل حتى لو الصفحة مقفولة.');
      }
      if (!anyOn && endpoint) { await disablePush(); endpoint = ''; }
      await savePushSettings(next);
      settings = next;
      ok = true;
    } catch (err) {
      note(err && err.message === 'permission-denied' ? 'المتصفح رفض إذن الإشعارات. فعّله من إعدادات المتصفح للموقع.'
        : err && err.message === 'server-not-configured' ? 'الإشعارات مش متظبطة على الخادم بعد.'
        : 'تعذّر ضبط الإشعارات.');
    } finally {
      saving = false;
      fill();
    }
    return ok;
  }

  const itemState = id => settings.items[id] || { on: false, hour: 9, minute: 0 };
  const toggleItem = id => persist(next => { const s = itemState(id); next.items[id] = { ...s, on: !s.on }; });
  const setItemTime = (id, value) => persist(next => { const s = itemState(id); next.items[id] = { ...s, on: true, ...fromTime(value) }; });

  async function init() {
    if (!pushSupported()) { box().querySelectorAll('input,button').forEach(el => { el.disabled = true; }); note('المتصفح ده مش بيدعم إشعارات الويب.'); return; }
    if (pushPermission() === 'denied') note('إذن الإشعارات مرفوض من المتصفح. فعّله من إعدادات الموقع وجرب تاني.');
    [settings, endpoint] = await Promise.all([loadPushSettings(), currentEndpoint()]);
    fill();
    onItemsChanged();
  }

  box().addEventListener('change', e => {
    if (e.target.matches('#pushDailyOn, #pushDailyTime')) persist(next => { next.daily = { on: $('#pushDailyOn').checked, ...fromTime($('#pushDailyTime').value) }; });
    if (e.target.matches('#pushWeeklyOn, #pushWeeklyTime')) persist(next => { next.weekly = { on: $('#pushWeeklyOn').checked, ...fromTime($('#pushWeeklyTime').value) }; });
  });
  $('#pushTest').addEventListener('click', async () => {
    try {
      const r = await sendTestPush();
      await say(r.sent ? 'اتبعت الإشعار التجريبي. المفروض يوصل خلال ثواني.' : 'مفيش جهاز مشترك لسه. فعّل تذكير واحد على الأقل الأول.');
    } catch (err) { await say(err.message); }
  });
  $('#pushClose').addEventListener('click', () => $('#pushDlg').close());
  $('#pushDlg').addEventListener('click', e => { if (e.target === $('#pushDlg')) $('#pushDlg').close(); });

  return {
    init,
    render: fill,
    itemState,
    // The row re-renders only after a successful toggle, so a denied permission leaves the bell off.
    toggleItem: id => toggleItem(id).then(done => { if (done) onItemsChanged(); }),
    setItemTime,
    openManage() { $('#pushDlg').showModal(); },
  };
}
