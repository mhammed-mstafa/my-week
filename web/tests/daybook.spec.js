import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App.vue';
import { todayKey } from '@/lib/legacy.js';
import { useSession } from '@/stores/session.js';

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const items = [{ id: 'a', name: 'رياضة', period: 'sobh', track: true, days: 127 }];
const freshSession = () => {
  const copy = JSON.parse(JSON.stringify(items));
  return { user: { name: 'Mo', email: 'm@x.io' }, items: copy, weeks: { [todayKey()]: { items: copy, own: true, checks: {}, start: {}, end: {}, day: {} } } };
};

const mounted = [];
afterEach(() => { while (mounted.length) mounted.pop().unmount(); });
async function ready() {
  const SESSION = freshSession();
  globalThis.fetch = vi.fn(url => (String(url).includes('/session') ? json(200, SESSION) : json(200, {})));
  const pinia = createPinia();
  setActivePinia(pinia);
  const w = mount(App, { global: { plugins: [pinia] }, attachTo: document.body });
  mounted.push(w);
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

  it('adds work sessions and a break, ticks a session, and shows the goal bar', async () => {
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
    // 25 + 25 minutes against the default 5-hour goal.
    expect(w.find('.db-goal').attributes('aria-valuemax')).toBe('300');
    expect(w.find('.db-goal-note').text()).toContain('٪ من هدف');
    expect(w.find('.db-sum').text()).toContain('المجموع');
  });

  it('adds a time log row and refuses an end before the start', async () => {
    const { w } = await ready();
    await w.find('[data-type=log]').trigger('click');
    await w.find('.db-foot .btn').trigger('click');
    const [from, to] = w.findAll('.db-entry input[type=time]');
    from.element.value = '10:00'; await from.trigger('change');
    to.element.value = '09:00'; await to.trigger('change');
    expect(to.element.value).toBe('');
    expect(w.find('.db-err').text()).not.toBe('');
  });

  it('keeps the period note as bullets under its row, and marks the empty stretch between two periods', async () => {
    const { w, session } = await ready();
    await w.find('[data-type=log]').trigger('click');
    await w.find('.db-foot .btn').trigger('click');
    const [from, to] = w.findAll('.db-entry input[type=time]');
    from.element.value = '10:00'; await from.trigger('change');
    to.element.value = '11:00'; await to.trigger('change');
    // The note is a bullet list once it is typed and the box is left.
    await w.find('.db-note-view').trigger('click');
    await flushPromises();
    const box = w.find('.db-note-box');
    expect(box.exists()).toBe(true);
    await box.setValue('قرأت صفحتين');
    await box.trigger('blur');
    await flushPromises();
    expect(w.find('.db-note-list li').text()).toBe('قرأت صفحتين');
    const day = Object.values(session.notebook.state.weeks[todayKey()].day).find(d => d.l.length);
    expect(day.l[0].x).toBe('قرأت صفحتين');
    // A second period after a gap draws the gap line.
    await w.find('.db-foot .btn').trigger('click');
    const times = w.findAll('.db-entry input[type=time]');
    times[2].element.value = '12:00'; await times[2].trigger('change');
    times[3].element.value = '13:00'; await times[3].trigger('change');
    expect(w.find('.db-gap').exists()).toBe(true);
  });

  it('the notebook settings set the day goal in hours', async () => {
    const { w, session } = await ready();
    await w.find('#editBtn').trigger('click');
    const hours = w.find('#goalHours');
    expect(hours.attributes('value')).toBe('5');
    hours.element.value = '3';
    await hours.trigger('change');
    expect(session.notebook.goal).toBe(180);
  });

  it('deletes a period from its own menu and offers to undo', async () => {
    const { w } = await ready();
    await w.find('[data-type=log]').trigger('click');
    await w.find('.db-foot .btn').trigger('click');
    await w.find('.db-more').trigger('click');
    await w.find('.db-menu-item').trigger('click');
    await flushPromises();
    expect(w.findAll('.db-entry')).toHaveLength(0);
    expect(w.find('.db-toast').exists()).toBe(true);
    await w.find('.db-undo').trigger('click');
    await flushPromises();
    expect(w.findAll('.db-entry')).toHaveLength(1);
  });
});
