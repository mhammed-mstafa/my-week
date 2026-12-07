// One place for the reminder settings, shared by the grid (a bell on each row) and the notifications dialog.
// Every change goes through the same pipeline: turn push on with the first reminder that goes on, turn it off
// when the last one goes off, then save the whole settings object.
import { reactive } from 'vue';
import {
  DEFAULT_PUSH_SETTINGS, currentEndpoint, disablePush, enablePush, fromTime, loadPushSettings, pushPermission, pushSupported,
  savePushSettings, sendTestPush,
} from './push.js';

const clone = () => ({ daily: { ...DEFAULT_PUSH_SETTINGS.daily }, weekly: { ...DEFAULT_PUSH_SETTINGS.weekly }, items: {} });

export const pushState = reactive({
  ready: false,
  supported: true,
  note: 'التذكيرات بتوصل حتى لو الصفحة مقفولة (إشعارات المتصفح).',
  settings: clone(),
  endpoint: '',
  saving: false,
});

let starting = null;

const note = text => { pushState.note = text; };

export const itemState = id => pushState.settings.items[id] || { on: false, hour: 9, minute: 0 };

// One pipeline for every change. Mutates a copy and commits it only after the server took it.
async function persist(mutate) {
  if (pushState.saving) return false;
  pushState.saving = true;
  const next = {
    ...pushState.settings,
    daily: { ...pushState.settings.daily },
    weekly: { ...pushState.settings.weekly },
    items: { ...pushState.settings.items },
  };
  let ok = false;
  try {
    mutate(next);
    const anyOn = next.daily.on || next.weekly.on || Object.values(next.items).some(t => t.on);
    if (anyOn && !pushState.endpoint) {
      pushState.endpoint = await enablePush();
      note('التذكيرات متظبطة على المتصفح ده وبتشتغل حتى لو الصفحة مقفولة.');
    }
    if (!anyOn && pushState.endpoint) {
      await disablePush();
      pushState.endpoint = '';
    }
    await savePushSettings(next);
    pushState.settings = next;
    ok = true;
  } catch (err) {
    note(err && err.message === 'permission-denied' ? 'المتصفح رفض إذن الإشعارات. فعّله من إعدادات المتصفح للموقع.'
      : err && err.message === 'server-not-configured' ? 'الإشعارات مش متظبطة على الخادم بعد.'
      : 'تعذّر ضبط الإشعارات.');
  } finally {
    pushState.saving = false;
  }
  return ok;
}

export function initPush() {
  if (starting) return starting;
  starting = (async () => {
    if (!pushSupported()) {
      pushState.supported = false;
      pushState.ready = true;
      note('المتصفح ده مش بيدعم إشعارات الويب.');
      return;
    }
    if (pushPermission() === 'denied') note('إذن الإشعارات مرفوض من المتصفح. فعّله من إعدادات الموقع وجرب تاني.');
    const [settings, endpoint] = await Promise.all([loadPushSettings(), currentEndpoint()]);
    const base = clone();
    pushState.settings = {
      ...base,
      ...settings,
      daily: { ...base.daily, ...(settings.daily || {}) },
      weekly: { ...base.weekly, ...(settings.weekly || {}) },
      items: { ...(settings.items || {}) },
    };
    pushState.endpoint = endpoint;
    pushState.ready = true;
  })();
  return starting;
}

// The row redraws only after a successful toggle, so a denied permission leaves the bell off.
export const toggleItem = async id => {
  const was = itemState(id).on;
  const done = await persist(next => { const s = itemState(id); next.items[id] = { ...s, on: !s.on }; });
  return done && itemState(id).on !== was;
};
export const setItemTime = (id, value) => persist(next => {
  const s = itemState(id);
  next.items[id] = { ...s, on: true, ...fromTime(value) };
});
export const setDaily = (on, value) => persist(next => { next.daily = { on, ...fromTime(value) }; });
export const setWeekly = (on, value) => persist(next => { next.weekly = { on, ...fromTime(value) }; });

export async function sendTest() {
  const r = await sendTestPush();
  return r.sent ? 'اتبعت الإشعار التجريبي. المفروض يوصل خلال ثواني.' : 'مفيش جهاز مشترك لسه. فعّل تذكير واحد على الأقل الأول.';
}
