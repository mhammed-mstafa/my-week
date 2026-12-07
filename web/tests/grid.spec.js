import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App.vue';
import { todayKey } from '@/lib/legacy.js';
import { pushState } from '@/lib/pushUi.js';

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const items = [
  { id: 'a', name: 'رياضة', period: 'sobh', track: false, days: 127 },
  { id: 'b', name: 'قراءة', period: 'maghrib', track: false, days: 127 },
];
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
const names = w => w.findAll('.row h4').map(h => h.text());
const header = (w, period) => w.find(`h3.period[data-p="${period}"]`);

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  pushState.settings.items = {};
  pushState.ready = false;
});

describe('grid: add a task inline', () => {
  it('every period header carries its own +, and a period with no rows keeps a quiet header', async () => {
    const w = await ready();
    expect(w.findAll('h3.period')).toHaveLength(5);
    expect(header(w, 'dhuhr').classes()).toContain('quiet');
    expect(header(w, 'sobh').classes()).not.toContain('quiet');
    expect(header(w, 'dhuhr').find('button.p-add').exists()).toBe(true);
  });

  it('the + opens the card under its header and saving puts the task at the end of that period', async () => {
    const w = await ready();
    await header(w, 'maghrib').find('button.p-add').trigger('click');
    expect(w.find('.add-slot .edit-row').exists()).toBe(true);
    await w.find('.add-slot input[type=text]').setValue('مشي');
    await w.find('.add-slot [data-a="save"]').trigger('click');
    await flushPromises();
    expect(names(w)).toEqual(['رياضة', 'قراءة', 'مشي']);
    expect(w.find('.add-slot').exists()).toBe(false);
  });

  it('the card keeps the day chips behind the summary and reads "كل" when every day is on', async () => {
    const w = await ready();
    await header(w, 'asr').find('button.p-add').trigger('click');
    expect(w.find('.add-slot .ds-t').text()).toBe('كل');
    expect(w.find('.add-slot .days-pick').attributes('hidden')).toBeDefined();
    await w.find('.add-slot .days-sum').trigger('click');
    expect(w.find('.add-slot .days-pick').attributes('hidden')).toBeUndefined();
    await w.find('.add-slot .day-chip[data-day="3"]').trigger('click');
    expect(w.find('.add-slot .ds-t').text()).not.toBe('كل');
  });

  it('Enter saves the card and Escape cancels it', async () => {
    const w = await ready();
    await header(w, 'isha').find('button.p-add').trigger('click');
    const input = w.find('.add-slot input[type=text]');
    await input.setValue('نوم بدري');
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(names(w)).toContain('نوم بدري');
    await header(w, 'isha').find('button.p-add').trigger('click');
    await w.find('.add-slot input[type=text]').trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(w.find('.add-slot').exists()).toBe(false);
  });
});

describe('grid: the row menu', () => {
  it('edits the task in place and saves the new name and period', async () => {
    const w = await ready();
    await w.findAll('.row')[0].find('[data-menu]').trigger('click');
    expect(w.find('.row-menu').exists()).toBe(true);
    await w.find('.row-menu [data-m="edit"]').trigger('click');
    expect(w.find('.add-slot .edit-row').exists()).toBe(true);
    await w.find('.add-slot input[type=text]').setValue('رياضة الصبح');
    await w.find('.add-slot .pchip[data-period="asr"]').trigger('click');
    await w.find('.add-slot [data-a="save"]').trigger('click');
    await flushPromises();
    // "العصر" sits before "المغرب", so the edited task now leads the grid.
    expect(names(w)).toEqual(['رياضة الصبح', 'قراءة']);
  });

  it('deletes a task only after the confirmation', async () => {
    const w = await ready();
    await w.findAll('.row')[0].find('[data-menu]').trigger('click');
    await w.find('.row-menu [data-m="del"]').trigger('click');
    await flushPromises();
    expect(w.find('#askOk').exists()).toBe(true);
    await w.find('#askOk').trigger('click');
    await flushPromises();
    expect(names(w)).toEqual(['قراءة']);
  });
});

describe('grid: reminders', () => {
  it('shows a bell on a row with a reminder, and its time in a popover', async () => {
    pushState.settings.items = { a: { on: true, hour: 9, minute: 30 } };
    const w = await ready();
    const row = w.findAll('.row')[0];
    expect(row.find('.r-bell').classes()).toContain('on');
    expect(w.findAll('.row')[1].find('.r-bell').exists()).toBe(false);
    await row.find('.r-bell').trigger('click');
    await flushPromises();
    expect(w.find('.bell-pop').text()).toContain('9:30');
    await row.find('.r-bell').trigger('click');
    await flushPromises();
    expect(w.find('.bell-pop').exists()).toBe(false);
  });

  it('offers the reminder from the row menu', async () => {
    const w = await ready();
    await w.findAll('.row')[0].find('[data-menu]').trigger('click');
    expect(w.find('.row-menu [data-m="remind"]').text()).toBe('تذكير');
  });
});
