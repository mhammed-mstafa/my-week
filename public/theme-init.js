// Picks the colour mode before the page paints, so there is no flash of the wrong one. Loaded as a plain script in <head>.
// The choice is "system" (default: follow the phone), "light" or "dark", kept on this device in localStorage.
// <html data-theme> always holds the mode actually shown (light or dark); style.css reads only that.
// The settings switch calls window.mwTheme.set(pref). test/client/theme.test.mjs runs this file against fakes.
(function () {
  var KEY = 'mw-theme';
  var PREFS = ['system', 'light', 'dark'];
  var COLORS = { dark: '#0f1320', light: '#e8f3fc' }; // same as --theme-color in style.css (the test checks)
  var root = document.documentElement;
  var query = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

  function read() {
    try { var v = localStorage.getItem(KEY); return PREFS.indexOf(v) >= 0 ? v : 'system'; } catch (e) { return 'system'; }
  }
  // No preference set and no way to ask the system: keep the original dark look.
  function resolve(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return query && !query.matches ? 'light' : 'dark';
  }
  function apply() {
    var mode = resolve(read());
    root.setAttribute('data-theme', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', COLORS[mode]);
    return mode;
  }
  function set(pref) {
    if (PREFS.indexOf(pref) < 0) return;
    try { if (pref === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, pref); } catch (e) { /* blocked storage: the choice lasts until reload */ }
    var mode = apply();
    document.dispatchEvent(new CustomEvent('mw-themechange', { detail: { pref: pref, mode: mode } }));
  }

  apply();
  // Another tab changed the choice, or the phone switched between day and night while "system" is chosen.
  if (query && query.addEventListener) query.addEventListener('change', function () { if (read() === 'system') { apply(); document.dispatchEvent(new CustomEvent('mw-themechange', { detail: { pref: 'system', mode: resolve('system') } })); } });
  addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  window.mwTheme = { get: read, set: set, mode: function () { return root.getAttribute('data-theme'); } };
})();
