// Registers the service worker that keeps the app files for offline use. Failing is fine: the app still works online.
// A phone often resumes the app without reloading it, and the browser only looks for a new worker on a reload.
// So the page asks for the check itself: after load, whenever the app comes back to the screen, and when the
// connection returns. Once a worker controls the page it is also asked to fill in any file it is missing.
export function registerServiceWorker(nav = globalThis.navigator, win = globalThis) {
  if (!nav || !('serviceWorker' in nav)) return;
  const doc = win.document;
  const register = async () => {
    let reg;
    try { reg = await nav.serviceWorker.register('/legacy/sw.js', { scope: '/legacy/', updateViaCache: 'none' }); } catch (_) { return; }
    const check = () => { try { reg.update().catch(() => {}); } catch (_) { /* no registration */ } };
    const warm = () => {
      const worker = reg.active || nav.serviceWorker.controller;
      if (worker && nav.onLine !== false) worker.postMessage({ type: 'warm' });
    };
    if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') { check(); warm(); } });
    if (win.addEventListener) win.addEventListener('online', () => { check(); warm(); });
    nav.serviceWorker.addEventListener?.('controllerchange', warm);
    try { await nav.serviceWorker.ready; } catch (_) { return; }
    check();
    warm();
  };
  if (doc && doc.readyState === 'complete') register();
  else win.addEventListener('load', register, { once: true });
}
