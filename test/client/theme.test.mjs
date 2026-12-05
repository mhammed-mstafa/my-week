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
