import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App.vue';
import { todayKey } from '@/lib/legacy.js';
import { useSession } from '@/stores/session.js';

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const items = [
  { id: 'a', name: 'رياضة', period: 'sobh', track: true, days: 127 },
  { id: 'b', name: 'قراءة', period: 'maghrib', track: false, days: 127 },
];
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

describe('week screen', () => {
  it('renders one row per habit, grouped under period headings, with 7 cells each', async () => {
    const { w } = await ready();
    expect(w.findAll('.row')).toHaveLength(2);
    expect(w.findAll('h3.period').map(h => h.element.dataset.p)).toEqual(['sobh', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(w.findAll('.row')[0].findAll('button.cb')).toHaveLength(7);
    expect(w.find('#pct').text()).toBe('0%');
  });

  it('cycles a cell empty -> done -> missed -> empty and updates counts and percent', async () => {
    const { w } = await ready();
    const cell = () => w.findAll('.row')[0].findAll('button.cb')[0];
    await cell().trigger('click');
    expect(cell().classes()).toContain('s1');
    expect(w.findAll('.row')[0].find('.r-count b').text()).toBe('1');
    expect(w.find('#pct').text()).not.toBe('0%');
    await cell().trigger('click');
    expect(cell().classes()).toContain('s2');
    await cell().trigger('click');
    expect(cell().classes()).toContain('s0');
    expect(w.find('#pct').text()).toBe('0%');
  });

  it('shows notes inputs only for tracked habits and stores what is typed', async () => {
    const { w, session } = await ready();
    expect(w.findAll('.row')[0].find('input[data-f=end]').exists()).toBe(true);
    expect(w.findAll('.row')[1].find('input[data-f=end]').exists()).toBe(false);
    await w.find('input[data-f=end]').setValue('صفحة ١٠');
    expect(session.notebook.state.weeks[todayKey()].end.a).toBe('صفحة ١٠');
  });

  it('the settings dialog keeps settings only: tasks are edited on the grid now', async () => {
    const { w, session } = await ready();
    await w.find('#editBtn').trigger('click');
    expect(session.editOpen).toBe(true);
    expect(w.find('#editList').exists()).toBe(false);
    expect(w.find('#addItem').exists()).toBe(false);
    expect(w.find('#applyForward').exists()).toBe(true);
  });

  it('shows an empty state with an add button when there are no habits', async () => {
    const { w, session } = await ready();
    session.notebook.state.weeks[todayKey()].items.splice(0);
    await flushPromises();
    expect(w.find('.empty').exists()).toBe(true);
    expect(w.find('#emptyAdd').exists()).toBe(true);
  });
});
