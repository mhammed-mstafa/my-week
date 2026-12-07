import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App.vue';
import { todayKey } from '@/lib/legacy.js';
import { pushState } from '@/lib/pushUi.js';

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const items = [{ id: 'a', name: 'رياضة', period: 'sobh', track: false, days: 127 }];
const freshSession = () => {
  const copy = JSON.parse(JSON.stringify(items));
  return { user: { name: 'Mo', email: 'm@x.io' }, items: copy, weeks: { [todayKey()]: { items: copy, own: true, checks: {}, start: {}, end: {}, day: {} } } };
};

async function ready() {
  const SESSION = freshSession();
  globalThis.fetch = vi.fn(url => (String(url).includes('/session') ? json(200, SESSION) : json(200, {})));
  const pinia = createPinia();
  setActivePinia(pinia);
  const w = mount(App, { global: { plugins: [pinia] }, attachTo: document.body });
  await vi.waitFor(() => expect(w.find('.row').exists()).toBe(true));
  return w;
}
const opened = () => document.querySelector('#pushDlg')?.open === true;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  pushState.supported = true;
  pushState.settings = { daily: { on: false, hour: 21, minute: 0 }, weekly: { on: false, hour: 20, minute: 0 }, items: {} };
  pushState.endpoint = '';
  pushState.note = 'التذكيرات بتوصل حتى لو الصفحة مقفولة (إشعارات المتصفح).';
});

describe('notifications', () => {
  it('opens from the notebook settings and lists the daily and weekly reminders', async () => {
    const w = await ready();
    await w.find('#editBtn').trigger('click');
    expect(w.find('#pushManage').exists()).toBe(true);
    await w.find('#pushManage').trigger('click');
    await flushPromises();
    expect(opened()).toBe(true);
    expect(w.find('#pushDailyOn').exists()).toBe(true);
    expect(w.find('#pushDailyTime').attributes('value')).toBe('21:00');
    expect(w.find('#pushWeeklyTime').attributes('value')).toBe('20:00');
  });

  it('turning the daily reminder on asks the server for the push key first', async () => {
    const w = await ready();
    await w.find('#editBtn').trigger('click');
    await w.find('#pushManage').trigger('click');
    await flushPromises();
    pushState.supported = true;
    await flushPromises();
    await w.find('#pushDailyOn').setValue(true);
    await flushPromises();
    const urls = globalThis.fetch.mock.calls.map(c => String(c[0]));
    expect(urls.some(u => u.includes('/push/vapid-key'))).toBe(true);
  });

  it('the test button asks the server to send one and reports the answer', async () => {
    const w = await ready();
    await w.find('#editBtn').trigger('click');
    await w.find('#pushManage').trigger('click');
    await flushPromises();
    pushState.supported = true;
    await flushPromises();
    await w.find('#pushTest').trigger('click');
    await flushPromises();
    const urls = globalThis.fetch.mock.calls.map(c => String(c[0]));
    expect(urls.some(u => u.includes('/push/test'))).toBe(true);
    expect(w.find('#askMsg').text()).toContain('مفيش جهاز مشترك');
  });
});
