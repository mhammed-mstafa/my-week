// The two palettes in public/style.css: same token names, and text colours that stay readable in each mode.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../../public/style.css', import.meta.url), 'utf8');
const block = sel => {
  const start = css.indexOf(sel + ' {');
  assert.ok(start >= 0, sel + ' block exists');
  return css.slice(start, css.indexOf('\n}', start));
};
const tokens = text => Object.fromEntries([...text.matchAll(/^\s*(--[\w-]+):\s*(.+?);\s*$/gm)].map(m => [m[1], m[2]]));
const dark = tokens(block(':root'));
const light = { ...dark, ...tokens(block(':root[data-theme="light"]')) };

function oklch(v) {
  const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(v);
  if (!m) return null;
  const [L, C, h] = [+m[1], +m[2], +m[3] * Math.PI / 180];
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, mm = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * mm + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - .3413193965 * s, -.0041960863 * l - .7034186147 * mm + 1.707614701 * s];
  return lin.map(x => Math.min(1, Math.max(0, x)));
}
function rgb(v, theme) {
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) return rgb(theme[ref[1]], theme);
  const ok = oklch(v);
  if (ok) return ok;
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  assert.ok(hex, 'cannot read colour ' + v);
  return [0, 2, 4].map(i => { const c = parseInt(hex[1].slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
}
const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
const contrast = (a, b, theme) => { const [x, y] = [lum(rgb(a, theme)), lum(rgb(b, theme))].sort((p, q) => q - p); return (x + .05) / (y + .05); };

const PERIODS = ['--p-sobh', '--p-dhuhr', '--p-asr', '--p-maghrib', '--p-isha'];
const MODES = { dark, light };

test('the light block only overrides tokens that exist in the dark block', () => {
  const lightOnly = Object.keys(tokens(block(':root[data-theme="light"]'))).filter(k => !(k in dark));
  assert.deepEqual(lightOnly, []);
});

test('every token the dark mode themes for colour is also decided for light', () => {
  // Layout tokens are shared. These colour tokens must be set explicitly in light (or be derived with var()/color-mix).
  const shared = new Set(['--moon', '--moon-ink', '--moon-mare', '--moon-tint', '--alert-bg', '--alert-border', '--crescent-a', '--crescent-b', '--star-rgb', '--hand', '--ease-out']);
  const own = tokens(block(':root[data-theme="light"]'));
  const missing = Object.keys(dark).filter(k => !/^--(r|r-sm|space-\w+)$/.test(k) && !shared.has(k) && !(k in own) && !/^var\(|color-mix/.test(dark[k]));
  assert.deepEqual(missing, []);
});

for (const [name, t] of Object.entries(MODES)) {
  test(`${name}: body text and secondary text are readable on the page and on cards`, () => {
    for (const bg of ['--bg', '--paper', '--surface-pop'].map(k => t[k])) {
      assert.ok(contrast(t['--ink'], bg, t) >= 7, `ink on ${bg}`);
      assert.ok(contrast(t['--ink-2'], bg, t) >= 4.5, `ink-2 on ${bg}`);
    }
  });
  test(`${name}: period colours are readable as text on the page`, () => {
    for (const k of PERIODS) assert.ok(contrast(t[k], t['--bg'], t) >= 4.5, `${k} on bg: ${contrast(t[k], t['--bg'], t).toFixed(2)}`);
  });
  test(`${name}: ink on a solid period colour is readable (chips, add button, done box)`, () => {
    for (const k of PERIODS) assert.ok(contrast(t['--on-accent'], t[k], t) >= 4.5, `on-accent on ${k}: ${contrast(t['--on-accent'], t[k], t).toFixed(2)}`);
  });
  test(`${name}: gold text, danger and miss are readable`, () => {
    assert.ok(contrast(t['--moon-text'], t['--bg'], t) >= 4.5, 'moon-text');
    assert.ok(contrast(t['--danger'], t['--bg'], t) >= 4.5, 'danger');
    assert.ok(contrast(t['--moon-ink'], t['--moon'], t) >= 7, 'moon-ink on moon');
  });
}

if (process.env.SHOW_CONTRAST) for (const [n, t] of Object.entries(MODES)) console.log(n, PERIODS.map(k => k + ' ' + contrast(t[k], t['--bg'], t).toFixed(1) + '/' + contrast(t['--on-accent'], t[k], t).toFixed(1)).join('  '), 'ink2', contrast(t['--ink-2'], t['--bg'], t).toFixed(1), 'moontext', contrast(t['--moon-text'], t['--bg'], t).toFixed(1));

// ---------- the switch: public/theme-init.js run against fake browser objects ----------
import vm from 'node:vm';
import { initThemeSwitch, renderThemeSwitch, THEME_CHOICES } from '../../public/js/ui/theme.js';

const initSrc = readFileSync(new URL('../../public/theme-init.js', import.meta.url), 'utf8');

function boot({ stored, systemDark = true, noMatchMedia = false, brokenStorage = false } = {}) {
  const attrs = {}, meta = { content: '#0f1320', setAttribute(k, v) { this.content = v; } };
  const store = new Map(stored ? [['mw-theme', stored]] : []);
  const mqListeners = [], winListeners = {}, events = [];
  const mq = { matches: systemDark, addEventListener: (_, f) => mqListeners.push(f) };
  const win = {
    document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k] }, querySelector: () => meta, dispatchEvent: e => events.push(e.detail) },
    localStorage: brokenStorage ? { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } }
      : { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    addEventListener: (n, f) => { winListeners[n] = f; },
    CustomEvent: class { constructor(t, o) { this.detail = o.detail; } },
  };
  win.window = win;
  if (!noMatchMedia) win.matchMedia = () => mq;
  win.CustomEvent = win.CustomEvent;
  vm.runInNewContext(initSrc, new Proxy(win, { get: (t, k) => (k in t ? t[k] : undefined) }));
  return { attrs, meta, store, events, theme: win.mwTheme, flipSystem(dark) { mq.matches = dark; mqListeners.forEach(f => f()); }, winListeners };
}

test('switch: no preference follows the system, dark and light', () => {
  assert.equal(boot({ systemDark: true }).attrs['data-theme'], 'dark');
  assert.equal(boot({ systemDark: false }).attrs['data-theme'], 'light');
  assert.equal(boot({ systemDark: false }).theme.get(), 'system');
});

test('switch: a browser that cannot report its mode keeps the original dark look', () => {
  assert.equal(boot({ noMatchMedia: true }).attrs['data-theme'], 'dark');
});

test('switch: a saved light or dark choice beats the system', () => {
  assert.equal(boot({ stored: 'light', systemDark: true }).attrs['data-theme'], 'light');
  assert.equal(boot({ stored: 'dark', systemDark: false }).attrs['data-theme'], 'dark');
});

test('switch: a junk saved value is ignored', () => {
  const b = boot({ stored: 'purple', systemDark: false });
  assert.equal(b.theme.get(), 'system');
  assert.equal(b.attrs['data-theme'], 'light');
});

test('switch: set() saves the choice, applies it at once, updates theme-color and announces it', () => {
  const b = boot({ systemDark: true });
  b.theme.set('light');
  assert.equal(b.store.get('mw-theme'), 'light');
  assert.equal(b.attrs['data-theme'], 'light');
  assert.equal(b.meta.content, '#e8f3fc');
  assert.deepEqual({ ...b.events.at(-1) }, { pref: 'light', mode: 'light' });
  b.theme.set('system');
  assert.equal(b.store.has('mw-theme'), false, 'back to system forgets the choice');
  assert.equal(b.attrs['data-theme'], 'dark');
  assert.equal(b.meta.content, '#0f1320');
  b.theme.set('nonsense');
  assert.equal(b.attrs['data-theme'], 'dark', 'an unknown choice changes nothing');
});

test('switch: while on system the page follows the phone live; a fixed choice does not', () => {
  const sys = boot({ systemDark: true });
  sys.flipSystem(false);
  assert.equal(sys.attrs['data-theme'], 'light');
  const fixed = boot({ stored: 'dark', systemDark: true });
  fixed.flipSystem(false);
  assert.equal(fixed.attrs['data-theme'], 'dark');
});

test('switch: blocked storage still works for the visit', () => {
  const b = boot({ brokenStorage: true, systemDark: false });
  assert.equal(b.attrs['data-theme'], 'light');
  assert.doesNotThrow(() => b.theme.set('dark'));
});

test('switch: another tab changing the choice is picked up', () => {
  const b = boot({ systemDark: true });
  b.store.set('mw-theme', 'light');
  b.winListeners.storage({ key: 'mw-theme' });
  assert.equal(b.attrs['data-theme'], 'light');
});

test('switch: theme-color in the script matches the page background tokens', () => {
  const colors = /COLORS = \{ dark: '(#\w+)', light: '(#\w+)' \}/.exec(initSrc);
  assert.equal(colors[1], dark['--theme-color']);
  assert.equal(colors[2], light['--theme-color']);
  for (const f of ['public/legacy/index.html', 'public/legacy/admin.html', 'web/index.html']) {
    const html = readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
    assert.ok(html.indexOf('theme-init.js') > 0 && html.indexOf('theme-init.js') < html.indexOf('style.css'), `${f} loads theme-init.js before the stylesheet`);
  }
});

test('switch UI: the dialog buttons show and change the choice', () => {
  const buttons = THEME_CHOICES.map(([key]) => ({ dataset: { themePref: key }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }));
  let clicked, pref = 'system';
  const group = {
    querySelectorAll: () => buttons,
    addEventListener: (_, f) => { clicked = f; },
  };
  const theme = { get: () => pref, set: p => { pref = p; } };
  initThemeSwitch(theme, group);
  assert.deepEqual(buttons.map(b => b.attrs['aria-checked']), ['true', 'false', 'false']);
  clicked({ target: { closest: () => buttons[2] } });
  assert.equal(pref, 'dark');
  assert.deepEqual(buttons.map(b => b.attrs['aria-checked']), ['false', 'false', 'true']);
  clicked({ target: { closest: () => null } });
  assert.equal(pref, 'dark', 'a tap outside the buttons does nothing');
  renderThemeSwitch(group, 'light');
  assert.equal(buttons[1].attrs['aria-checked'], 'true');
});

// ---------- no colour is written by hand outside the token blocks ----------
import { readdirSync } from 'node:fs';

test('stylesheets use colour tokens only: no literal colour outside the two token blocks', () => {
  const strip = text => text.replace(/\/\*[\s\S]*?\*\//g, '');
  const lit = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/;
  const bad = [];
  const scan = (name, text) => text.split('\n').forEach((line, i) => { if (lit.test(line)) bad.push(`${name}:${i + 1}: ${line.trim().slice(0, 80)}`); });
  const tokenEnd = css.indexOf('/* ---------- base ---------- */');
  scan('style.css', strip(css.slice(tokenEnd)).replace(/rgb\(var\(--star-rgb\)[^)]*\)\)\)/g, '').replace(/transparent 99%, #000 100%/g, ''));
  for (const f of ['public/admin.css', 'public/offline.css', 'web/src/v2.css', 'web/src/admin.css']) scan(f, strip(readFileSync(new URL('../../' + f, import.meta.url), 'utf8')));
  assert.deepEqual(bad, []);
});

// ---------- share images follow the mode ----------
import { SHARE } from '../../public/js/config.js';
globalThis.Path2D ??= class {}; // the drawing modules build a path at load time
const { drawShare } = await import('../../public/js/ui/shareCanvas.js');
const { drawShareDay } = await import('../../public/js/ui/shareDayCanvas.js');
import { buildShareModel } from '../../public/js/share.js';
import { buildDayModel } from '../../public/js/shareDay.js';
import { emptyWeek, newItem } from '../../public/js/week.js';

test('share palettes: each mode repeats its css tokens exactly', () => {
  const pairs = { bg: '--bg', rule: '--rule', ruleStrong: '--rule-strong', ink: '--ink', ink2: '--ink-2', moon: '--moon', moonInk: '--moon-ink', moonDark: '--moon-dark', mare: '--moon-mare', miss: '--miss', moonText: '--moon-text', onAccent: '--on-accent' };
  for (const [mode, t] of Object.entries(MODES)) {
    const p = SHARE.PALETTES[mode];
    for (const [key, token] of Object.entries(pairs)) assert.equal(p[key], t[token].replace(/^var\((--[\w-]+)\)$/, (_, n) => t[n]), `${mode}.${key} vs ${token}`);
    PERIODS.forEach(tok => assert.equal(p.periods[tok.slice(4)], t[tok], `${mode} period ${tok}`));
    assert.equal(p.moonTint, p.moon.replace(')', ' / .09)'));
    assert.equal(p.missFill, p.miss.replace(')', ' / .16)'));
  }
});

// A canvas stand-in that records every colour painted.
function fakeCanvas() {
  const painted = new Set();
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'measureText' ? s => ({ width: String(s).length * 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop: (_, c) => painted.add(c) }) : () => {}),
    set: (t, k, v) => { if (k === 'fillStyle' || k === 'strokeStyle') painted.add(v); t[k] = v; return true; },
  });
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, painted };
}
const NOW = new Date(2026, 10, 4);
const list = ['sobh', 'dhuhr', 'asr', 'maghrib', 'isha'].map((period, i) => ({ ...newItem('بند ' + i, period, true), id: 'i' + i }));
const weekModel = () => buildShareModel({ items: list, week: emptyWeek(), prevWeek: null, weekKey: '2026-10-31', userName: 'محمد', now: NOW });
const dayModel = () => { const w = emptyWeek(); w.day.d3 = { t: 'sessions', n: 'ملاحظة', l: [{ s: '09:00', e: '10:00', x: 'عمل' }], w: [{ k: 's', m: 25, d: 1 }, { k: 'b', m: 5, d: 0 }] }; return buildDayModel({ items: list, week: w, weekKey: '2026-11-28', index: 3, userName: 'محمد' }); };

for (const mode of ['dark', 'light']) {
  const other = mode === 'dark' ? 'light' : 'dark';
  for (const [name, draw] of [['week', (c, m) => drawShare(c, weekModel(), 'portrait', true, m)], ['day', (c, m) => drawShareDay(c, dayModel(), 'portrait', ['items', 'sessions', 'log', 'notes'], m)]]) {
    test(`share image (${name}) in ${mode}: paints with the ${mode} palette only`, () => {
      const { canvas, painted } = fakeCanvas();
      draw(canvas, mode);
      const mine = SHARE.PALETTES[mode];
      assert.ok(painted.has(mine.bg), 'background');
      assert.ok(painted.has(mine.ink) || painted.has(mine.ink2), 'text colours');
      const periods = Object.values(mine.periods).filter(c => painted.has(c));
      assert.ok(name === 'week' ? periods.length === 5 : periods.length >= 1, 'period colours painted: ' + periods.length);
      assert.ok(!painted.has(SHARE.PALETTES[other].bg), `no ${other} background`);
      assert.ok(!painted.has(SHARE.PALETTES[other].ink), `no ${other} ink`);
    });
  }
}
