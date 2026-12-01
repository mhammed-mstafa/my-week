// The notifications section inside the edit dialog: daily reminder, Friday summary, per-item reminders.
// Server-side Web Push (public/js/push.js) so they arrive with the page closed.
import { $ } from '../dom.js';
import { say } from './dialogs.js';
import { pushSupported, pushPermission, enablePush, disablePush, currentEndpoint, loadPushSettings, savePushSettings, sendTestPush, DEFAULT_PUSH_SETTINGS } from '../push.js';

const toTime = t => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
const fromTime = v => { const [h, m] = String(v || '21:00').split(':').map(Number); return { hour: h || 0, minute: m || 0 }; };

export function createPushSettings({ items }) {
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
    $('#pushItems').innerHTML = items().map(it => {
      const s = settings.items[it.id] || { on: false, hour: 9, minute: 0 };
      return `<div class="push-row"><label class="share-opt"><input type="checkbox" data-pitem="${it.id}"> ${it.name}</label>` +
        `<input type="time" step="900" data-ptime="${it.id}" value="${toTime(s)}" aria-label="وقت تذكير ${it.name}"></div>`;
    }).join('');
    for (const it of items()) {
      const s = settings.items[it.id];
      const cb = document.querySelector(`[data-pitem="${it.id}"]`);
      if (cb) cb.checked = !!(s && s.on);
    }
  }

  function read() {
    const next = {
      daily: { on: $('#pushDailyOn').checked, ...fromTime($('#pushDailyTime').value) },
      weekly: { on: $('#pushWeeklyOn').checked, ...fromTime($('#pushWeeklyTime').value) },
      items: {},
    };
    for (const it of items()) {
      const cb = document.querySelector(`[data-pitem="${it.id}"]`);
      const tm = document.querySelector(`[data-ptime="${it.id}"]`);
      if (cb && tm) next.items[it.id] = { on: cb.checked, ...fromTime(tm.value) };
    }
    return next;
  }

  async function persist() {
    if (saving) return;
    saving = true;
    try {
      settings = read();
      const anyOn = settings.daily.on || settings.weekly.on || Object.values(settings.items).some(t => t.on);
      if (anyOn && !endpoint) {
        endpoint = await enablePush();
        note('التذكيرات متظبطة على المتصفح ده وبتشتغل حتى لو الصفحة مقفولة.');
      }
      if (!anyOn && endpoint) { await disablePush(); endpoint = ''; }
      await savePushSettings(settings);
    } catch (err) {
      note(err && err.message === 'permission-denied' ? 'المتصفح رفض إذن الإشعارات. فعّله من إعدادات المتصفح للموقع.'
        : err && err.message === 'server-not-configured' ? 'الإشعارات مش متظبطة على الخادم بعد.'
        : 'تعذّر ضبط الإشعارات.');
    } finally {
      saving = false;
      fill();
    }
  }

  async function init() {
    if (!pushSupported()) { box().querySelectorAll('input,button').forEach(el => { el.disabled = true; }); note('المتصفح ده مش بيدعم إشعارات الويب.'); return; }
    if (pushPermission() === 'denied') note('إذن الإشعارات مرفوض من المتصفح. فعّله من إعدادات الموقع وجرب تاني.');
    [settings, endpoint] = await Promise.all([loadPushSettings(), currentEndpoint()]);
    fill();
  }

  box().addEventListener('change', e => {
    if (e.target.matches('#pushDailyOn, #pushWeeklyOn, #pushDailyTime, #pushWeeklyTime, [data-pitem], [data-ptime]')) persist();
  });
  $('#pushTest').addEventListener('click', async () => {
    try {
      const r = await sendTestPush();
      await say(r.sent ? 'اتبعت الإشعار التجريبي. المفروض يوصل خلال ثواني.' : 'مفيش جهاز مشترك لسه. فعّل تذكير واحد على الأقل الأول.');
    } catch (err) { await say(err.message); }
  });

  return { init, render: fill };
}
