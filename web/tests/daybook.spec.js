import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App.vue';
import { todayKey } from '@/lib/legacy.js';
import { useSession } from '@/stores/session.js';

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const items = [{ id: 'a', name: 'رياضة', period: 'sobh', track: true, days: 127 }];
const SESSION = { user: { name: 'Mo', email: 'm@x.io' }, items, weeks: { [todayKey()]: { items, own: true, checks: {}, start: {}, end: {}, day: {} } } };

async function ready() {
  globalThis.fetch = vi.fn(url => (String(url).includes('/session') ? json(200, SESSION) : json(200, {})));
  const pinia = createPinia();
  setActivePinia(pinia);
  const w = mount(App, { global: { plugins: [pinia] }, attachTo: document.body });
  await vi.waitFor(() => expect(w.find('.row').exists()).toBe(true));
  return { w, session: useSession() };
}
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; });

describe('day section', () => {
  it('starts with a hint and switches to notes, which are stored on the day', async () => {
    const { w, session } = await ready();
    expect(w.find('.db-hint').exists()).toBe(true);
    await w.find('[data-type=notes]').trigger('click');
    const area = w.find('textarea.db-notes');
    expect(area.exists()).toBe(true);
    await area.setValue('ملاحظة');
    const days = session.notebook.state.weeks[todayKey()].day;
    expect(Object.values(days)[0]).toMatchObject({ t: 'notes', n: 'ملاحظة' });
  });

  it('adds work sessions and a break, and ticks a session', async () => {
    const { w } = await ready();
    await w.find('[data-type=sessions]').trigger('click');
    await w.find('[data-act=add-s]').trigger('click');
    await w.find('[data-act=add-s]').trigger('click');
    expect(w.findAll('.db-s')).toHaveLength(2);
    await w.find('.db-s').trigger('click');
    expect(w.find('.db-s').classes()).toContain('done');
    await w.find('[data-act=add-b]').trigger('click');
    expect(w.findAll('.db-brk:not(.db-brk-ghost)')).toHaveLength(1);
    expect(w.find('.db-total').text()).toContain('أنجزت 1 من 2');
  });

  it('adds a time log row and refuses an end before the start', async () => {
    const { w } = await ready();
    await w.find('[data-type=log]').trigger('click');
    await w.find('.db-foot .btn').trigger('click');
    const [from, to] = w.findAll('.db-log input[type=time]');
    from.element.value = '10:00'; await from.trigger('change');
    to.element.value = '09:00'; await to.trigger('change');
    expect(to.element.value).toBe('');
    expect(w.find('.db-err').text()).not.toBe('');
  });
});
