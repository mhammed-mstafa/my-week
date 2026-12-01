import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App.vue';
import { formError, useSession } from '@/stores/session.js';

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });
const SESSION = { user: { name: 'Mo', email: 'm@x.io' }, items: [{ id: 'a', name: 'x', period: 'sobh', track: true, days: 127 }], weeks: {} };

function mountApp(fetchImpl) {
  globalThis.fetch = vi.fn(fetchImpl);
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(App, { global: { plugins: [pinia] } });
}

beforeEach(() => document.body.classList.remove('locked', 'booting'));

describe('formError', () => {
  it('matches the production messages', () => {
    expect(formError({ registering: true, name: '', email: 'a@b.co', password: 'x' })).toBe('اكتب اسمك');
    expect(formError({ registering: false, name: '', email: 'bad', password: 'x' })).toBe('اكتب إيميلًا صحيحًا');
    expect(formError({ registering: false, name: '', email: 'a@b.co', password: '' })).toBe('اكتب كلمة المرور');
    expect(formError({ registering: true, name: 'n', email: 'a@b.co', password: '1234567' })).toBe('كلمة المرور ٨ أحرف على الأقل');
    expect(formError({ registering: false, name: '', email: 'a@b.co', password: 'x' })).toBe('');
  });
});

describe('boot and sign-in', () => {
  it('shows the login form on 401', async () => {
    const w = mountApp(() => json(401, { error: 'no' }));
    await flushPromises();
    expect(w.find('#authTitle').text()).toBe('تسجيل الدخول');
    expect(document.body.classList.contains('locked')).toBe(true);
  });

  it('opens the shell when the session loads', async () => {
    const w = mountApp(() => json(200, SESSION));
    await flushPromises();
    expect(w.text()).toContain('Mo');
    expect(useSession().phase).toBe('ready');
    expect(document.body.classList.contains('locked')).toBe(false);
  });

  it('signs in from the form, then signs out back to the form', async () => {
    let signedIn = false;
    const w = mountApp(url => {
      if (url.startsWith('/api/auth/login')) { signedIn = true; return json(200, {}); }
      if (url.startsWith('/api/auth/logout')) { signedIn = false; return json(200, {}); }
      return signedIn ? json(200, SESSION) : json(401, { error: 'no' });
    });
    await flushPromises();
    await w.find('input[type=email]').setValue('m@x.io');
    await w.find('input[type=password]').setValue('secret123');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(w.text()).toContain('Mo');
    await w.find('button.sign-out').trigger('click');
    await flushPromises();
    expect(w.find('#authTitle').exists()).toBe(true);
  });

  it('shows the server error for a wrong password and stays on the form', async () => {
    const w = mountApp(url => (url.startsWith('/api/auth/login') ? json(401, { error: 'بيانات غير صحيحة' }) : json(401, { error: 'no' })));
    await flushPromises();
    await w.find('input[type=email]').setValue('m@x.io');
    await w.find('input[type=password]').setValue('wrong');
    await w.find('form').trigger('submit');
    await flushPromises();
    expect(w.find('.auth-err').text()).toBe('بيانات غير صحيحة');
  });

  it('offers a retry when the server cannot be reached', async () => {
    vi.useFakeTimers();
    const w = mountApp(() => Promise.reject(new TypeError('net')));
    await vi.advanceTimersByTimeAsync(5000); // the boot retries (700 ms, 1800 ms); the app also keeps intervals running
    vi.useRealTimers();
    await flushPromises();
    expect(w.find('.boot-fail').exists()).toBe(true);
  });
});
