// Registers the service worker that keeps the app files for offline use. Failing is fine: the app still works online.
export function registerServiceWorker(nav = globalThis.navigator, win = globalThis) {
  if (!nav || !('serviceWorker' in nav)) return;
  const register = () => nav.serviceWorker.register('/sw.js').catch(() => {});
  if (win.document && win.document.readyState === 'complete') register();
  else win.addEventListener('load', register, { once: true });
}
