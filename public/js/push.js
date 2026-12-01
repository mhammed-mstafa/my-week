// Web Push for the site: the browser subscribes through its own push service (no Firebase),
// the server stores it and the cron dispatch sends the reminders, so they arrive with the page closed.
import { pushVapidKey, pushSubscribe, pushUnsubscribe, pushGetSettings, pushPutSettings, pushTest } from './api.js';

export const DEFAULT_PUSH_SETTINGS = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function pushPermission() {
  return pushSupported() ? Notification.permission : 'unsupported';
}

const b64ToUint8 = b64 => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) throw new Error('no-sw');
  return reg;
}

// Turns pushes on for this browser and returns the subscription endpoint, or throws.
export async function enablePush() {
  const { key } = await pushVapidKey();
  if (!key) throw new Error('server-not-configured');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('permission-denied');
  const reg = await registration();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) });
  const json = sub.toJSON();
  await pushSubscribe({ endpoint: sub.endpoint, keys: json.keys, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '' });
  return sub.endpoint;
}

export async function disablePush() {
  const reg = await registration().catch(() => null);
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub) { await pushUnsubscribe({ endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
}

export async function currentEndpoint() {
  const reg = await registration().catch(() => null);
  const sub = reg && await reg.pushManager.getSubscription();
  return sub ? sub.endpoint : '';
}

export async function loadPushSettings() {
  try { return await pushGetSettings(); } catch (_) { return DEFAULT_PUSH_SETTINGS; }
}

export async function savePushSettings(settings) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  await pushPutSettings({ ...settings, tz });
}

export const sendTestPush = () => pushTest();
