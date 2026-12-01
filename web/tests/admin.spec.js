import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAudit from '@/components/admin/AdminAudit.vue';
import AdminOverview from '@/components/admin/AdminOverview.vue';
import AdminUsers from '@/components/admin/AdminUsers.vue';
import DailyChart from '@/components/admin/DailyChart.vue';
import { adminAudit, adminStats, adminUsers } from '@/lib/legacy.js';

vi.mock('@/lib/legacy.js', async importOriginal => ({
  ...(await importOriginal()),
  adminStats: vi.fn(), adminUsers: vi.fn(), adminAudit: vi.fn(),
}));

const fail = vi.fn(() => false);
beforeEach(() => vi.clearAllMocks());

const days = Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, active: i % 3, signups: i === 29 ? 4 : 0 }));
const STATS = {
  overview: { total: 4, active7: 1, new7: 4, new30: 4, active30: 2, login7: 3, disabled: 1, admins: 1 },
  activity: days,
  completion: Array.from({ length: 6 }, (_, i) => ({ week: `2026-10-${String(i + 10)}`, rate: i ? i * 10 : null, notebooks: i })),
};

describe('AdminOverview', () => {
  it('shows a skeleton, then the numbers, charts and filter links', async () => {
    let done;
    adminStats.mockReturnValue(new Promise(r => { done = r; }));
    const w = mount(AdminOverview, { props: { fail } });
    const loading = w.vm.load();
    await flushPromises();
    expect(w.find('.skel').exists()).toBe(true);
    done(STATS);
    await loading;
    await flushPromises();
    expect(w.find('.skel').exists()).toBe(false);
    expect(w.find('.hero-link b').text()).toBe('٤');
    expect(w.findAll('.chart')).toHaveLength(2);
    expect(w.find('.kv-link').attributes('href')).toBe('#users?filter=disabled');
    expect(w.findAll('.weekcols > div')).toHaveLength(6);
  });

  it('shows the error and keeps the page when the call fails', async () => {
    adminStats.mockRejectedValue(new Error('تعذّر'));
    const w = mount(AdminOverview, { props: { fail } });
    await w.vm.load();
    await flushPromises();
    expect(w.find('#overviewErr').text()).toBe('تعذّر');
    expect(w.find('#overviewErr').attributes('hidden')).toBeUndefined();
  });

  it('hands 401/403 to the page-level handler and shows no inline error', async () => {
    const e = Object.assign(new Error('x'), { status: 401 });
    adminStats.mockRejectedValue(e);
    const handled = vi.fn(() => true);
    const w = mount(AdminOverview, { props: { fail: handled } });
    await w.vm.load();
    expect(handled).toHaveBeenCalledWith(e);
    expect(w.find('#overviewErr').attributes('hidden')).toBeDefined();
  });
});

describe('DailyChart', () => {
  const props = { id: 'active', rows: days, field: 'active', label: 'نشطون' };
  it('reads a bar with the keyboard and resets on blur', async () => {
    const w = mount(DailyChart, { props });
    const first = w.find('.readout').text();
    expect(first).toContain('المجموع');
    await w.find('.cols').trigger('keydown', { key: 'Home' });
    expect(w.findAll('.cols i')[0].classes()).toContain('on');
    expect(w.find('.readout').text()).not.toBe(first);
    await w.find('.cols').trigger('blur');
    expect(w.find('.readout').text()).toBe(first);
  });
  it('marks empty days as zero bars', () => {
    const w = mount(DailyChart, { props });
    expect(w.findAll('.cols i.zero').length).toBe(days.filter(d => !d.active).length);
  });
});

describe('AdminUsers', () => {
  const user = (n, extra = {}) => ({ id: String(n).padStart(24, 'a'), name: `U${n}`, email: `u${n}@x.io`, role: 'user', disabled: false, createdAt: new Date().toISOString(), lastActive: null, weeks: 1, habits: 2, ...extra });
  it('lists accounts with badges and the count', async () => {
    adminUsers.mockResolvedValue({ users: [user(1), user(2, { role: 'admin', disabled: true })], total: 2, size: 20, page: 1 });
    const w = mount(AdminUsers, { props: { fail } });
    await w.vm.load();
    await flushPromises();
    expect(w.findAll('.u-row')).toHaveLength(2);
    expect(w.find('#usersCount').text()).toBe('٢ مستخدم');
    expect(w.findAll('.badge')).toHaveLength(2);
    expect(w.find('#userPager').attributes('hidden')).toBeDefined();
  });
  it('shows the empty note per filter and pages', async () => {
    adminUsers.mockResolvedValue({ users: [], total: 45, size: 20, page: 1 });
    const w = mount(AdminUsers, { props: { fail } });
    w.vm.setFilter('disabled');
    await w.vm.load();
    await flushPromises();
    expect(w.find('.empty-note').text()).toBe('لا يوجد حسابات موقوفة.');
    expect(w.find('#userPage').text()).toContain('٣');
    expect(w.find('#userPrev').attributes('disabled')).toBeDefined();
    await w.find('#userNext').trigger('click');
    expect(adminUsers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, filter: 'disabled' }));
  });
});

describe('AdminAudit', () => {
  const entry = i => ({ action: 'user.rename', meta: { from: 'a', to: 'b' }, at: new Date().toISOString(), actor: { email: 'a@x.io' }, target: { id: 'b'.repeat(24), email: 't@x.io', name: 'T' }, i });
  it('loads, appends the next page and links to the target account', async () => {
    adminAudit.mockResolvedValueOnce({ entries: [entry(1)], total: 2, size: 1 }).mockResolvedValueOnce({ entries: [entry(2)], total: 2, size: 1 });
    const w = mount(AdminAudit, { props: { fail } });
    await w.vm.load();
    await flushPromises();
    expect(w.findAll('.log > div')).toHaveLength(1);
    expect(w.find('.inline-link').attributes('href')).toBe(`#users/${'b'.repeat(24)}`);
    expect(w.find('.log').text()).toContain('من «a» إلى «b»');
    expect(w.find('#auditMore').attributes('hidden')).toBeUndefined();
    await w.find('#auditMore').trigger('click');
    await flushPromises();
    expect(w.findAll('.log > div')).toHaveLength(2);
    expect(w.find('#auditMore').attributes('hidden')).toBeDefined();
  });
  it('says so when there are no actions', async () => {
    adminAudit.mockResolvedValue({ entries: [], total: 0, size: 20 });
    const w = mount(AdminAudit, { props: { fail } });
    await w.vm.load();
    await flushPromises();
    expect(w.find('.empty-note').text()).toBe('لا توجد إجراءات بعد.');
  });
});
