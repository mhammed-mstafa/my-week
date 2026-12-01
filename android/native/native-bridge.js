// Loaded first inside the Android app. Sends /api calls through the native HTTP client and adds haptics.
(function () {
  if (!window.NativeHttp) return;
  window.__isNativeApp = true;
  // The app is bundled on the device, so no service worker is needed (and the legacy cache would only get in the way).
  try { Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true }); } catch (_) { /* ignore */ }
  const pending = new Map();
  let n = 0;
  window.__nativeResolve = (id, json) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    const r = JSON.parse(json);
    if (r.error) return p.reject(new TypeError('Failed to fetch'));
    let body = r.body;
    if (r.base64) { const bin = atob(body); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); body = u; }
    const empty = [101, 204, 205, 304].includes(r.status);
    p.resolve(new Response(empty ? null : body, { status: r.status, headers: r.contentType ? { 'content-type': r.contentType } : {} }));
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const req = typeof input === 'string' || input instanceof URL ? null : input;
    let url = req ? req.url : String(input);
    const u = new URL(url, location.href);
    if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) return realFetch(input, init);
    const method = ((init && init.method) || (req && req.method) || 'GET').toUpperCase();
    const headers = {};
    new Headers((init && init.headers) || (req && req.headers) || {}).forEach((v, k) => { headers[k] = v; });
    let body = init && init.body != null ? init.body : null;
    if (req && body == null && method !== 'GET') body = await req.clone().text();
    if (body != null && typeof body !== 'string') body = await new Response(body).text();
    return new Promise((resolve, reject) => {
      const id = 'r' + (++n);
      pending.set(id, { resolve, reject });
      if (init && init.signal) init.signal.addEventListener('abort', () => { pending.delete(id); reject(new DOMException('Aborted', 'AbortError')); });
      window.NativeHttp.request(id, method, u.pathname + u.search, JSON.stringify(headers), body);
    });
  };
  // Light tick on taps of buttons and toggles.
  if (window.NativeDevice) {
    document.addEventListener('click', e => {
      if (e.target.closest && e.target.closest('button, .btn, .icon-btn, a.btn, input[type=checkbox], [role=button]')) window.NativeDevice.haptic(0);
    }, true);
  }
})();
