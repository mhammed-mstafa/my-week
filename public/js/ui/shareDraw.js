// Drawing helpers shared by the week picture and the day picture: fonts, text, moon, logo, rules, cells,
// session marks and the break mug. Nothing here decides content; share.js and shareDay.js own the models
// and the positions, and each renderer only paints what they hand it.
import { DAYS_IN_WEEK, SHARE } from '../config.js';
import { MOON_RADIUS, moonPath } from '../moon.js';

export const L = SHARE.LAYOUT, W = SHARE.WIDTH, M = L.margin;
// The colours of the picture being drawn. usePalette() fills it from the app's mode; every draw function calls it first.
export const C = { ...SHARE.PALETTES.dark };
export const currentMode = () => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
export function usePalette(mode = currentMode()) {
  return Object.assign(C, SHARE.PALETTES[mode] || SHARE.PALETTES.dark);
}
export const UI = '"Cairo", sans-serif';
export const HAND = '"Aref Ruqaa", "Cairo", serif';
const MARIA = [[38, 34, 11], [62, 48, 7], [44, 68, 9], [72, 28, 4]];
const LOGO_DOTS = [[22.05, 7.98], [13.62, 13.62], [7.98, 22.05], [6, 32], [7.98, 41.95], [13.62, 50.38], [22.05, 56.02]];
const LOGO = new Path2D('M32 6A26 26 0 0 1 32 58A13.5 26 0 0 0 32 6Z');
const MUG_BODY = new Path2D('M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z');
const MUG_HANDLE = new Path2D('M16 10h2a2.5 2.5 0 0 1 0 5h-2');
const MUG_STEAM = new Path2D('M8 3v2M12 3v2');

export const font = (weight, size, family) => `${weight} ${size}px ${family}`;

let fontsReady = null;
// The picture must not be painted in a fallback font because the real one was still downloading.
export function loadShareFonts() {
  fontsReady ||= (async () => {
    const sample = 'أسبوعي الأحد السبت 0123456789';
    const faces = [
      '700 56px "Aref Ruqaa"', '400 30px "Aref Ruqaa"', '400 32px "Aref Ruqaa"', '700 36px "Aref Ruqaa"',
      '500 30px Cairo', '600 30px Cairo', '700 30px Cairo', '700 96px Cairo',
    ];
    try { await Promise.all(faces.map(face => document.fonts.load(face, sample))); } catch (_) { /* paint with what we have */ }
  })();
  return fontsReady;
}

export function text(ctx, str, x, y, { f, color, align = 'right', maxW, dir = 'rtl' }) {
  ctx.font = f;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.direction = dir;
  let out = String(str);
  if (maxW && ctx.measureText(out).width > maxW) {
    while (out.length > 1 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
    out += '…';
  }
  ctx.fillText(out, x, y);
  ctx.direction = 'rtl';
}

export function moon(ctx, cx, cy, r, fraction, withMaria) {
  ctx.save();
  ctx.translate(cx - r, cy - r);
  const k = (r * 2) / 100;
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.arc(50, 50, MOON_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = C.moonDark;
  ctx.fill();
  if (fraction > 0) {
    const lit = new Path2D(moonPath(fraction));
    ctx.fillStyle = C.moon;
    ctx.fill(lit);
    if (withMaria) {
      ctx.save();
      ctx.clip(lit);
      ctx.fillStyle = C.mare;
      for (const [x, y, rad] of MARIA) { ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
  }
  ctx.restore();
}

export function logo(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = C.moon;
  ctx.fill(LOGO);
  for (const [cx, cy] of LOGO_DOTS) { ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

export function line(ctx, x1, x2, y, color = C.rule, width = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
}

export function cell(ctx, state, cx, cy, r, color, future) {
  ctx.save();
  if (state === -1) { // not tracked this day: keeps its place but fades
    ctx.globalAlpha = .2;
    ctx.strokeStyle = C.rule;
  } else {
    ctx.globalAlpha = state === 0 && future ? .45 : 1;
    ctx.strokeStyle = state === 1 ? color : C.ruleStrong;
  }
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (state === 1) { ctx.fillStyle = color; ctx.fill(); }
  else if (state === 2) { ctx.fillStyle = C.missFill; ctx.fill(); }
  if (state !== 2) ctx.stroke();
  ctx.restore();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = r * .22;
  if (state === 1) {
    ctx.strokeStyle = C.onAccent;
    ctx.beginPath();
    ctx.moveTo(cx - r * .38, cy + r * .02);
    ctx.lineTo(cx - r * .1, cy + r * .3);
    ctx.lineTo(cx + r * .42, cy - r * .28);
    ctx.stroke();
  } else if (state === 2) {
    ctx.strokeStyle = C.miss;
    ctx.beginPath();
    ctx.moveTo(cx - r * .32, cy);
    ctx.lineTo(cx + r * .32, cy);
    ctx.stroke();
  }
}

export function background(ctx, H) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
}

export const width = (ctx, str, f) => { ctx.font = f; return ctx.measureText(str).width; };

// The day columns of the week grid. The seven moons of the rhythm sit in the same columns, so the page reads as one table.
export function columns() {
  const areaRight = W - M - L.nameW;
  const cellW = (areaRight - (M + L.countW)) / DAYS_IN_WEEK;
  return { areaRight, cellW, dayX: i => areaRight - cellW * (i + .5) };
}

// A work session: a gold disc with a check when it is done, an empty ring while it is not.
export function sessionMark(ctx, cx, cy, r, done) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (done) { ctx.fillStyle = C.moon; ctx.fill(); }
  else { ctx.strokeStyle = C.ruleStrong; ctx.lineWidth = 3; ctx.stroke(); }
  ctx.restore();
  if (!done) return;
  ctx.save();
  ctx.strokeStyle = C.moonInk;
  ctx.lineWidth = r * .21;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * .38, cy + r * .02);
  ctx.lineTo(cx - r * .12, cy + r * .28);
  ctx.lineTo(cx + r * .4, cy - r * .26);
  ctx.stroke();
  ctx.restore();
}

// The coffee mug of a break, drawn from a 24x24 icon box.
export function mug(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(MUG_BODY);
  ctx.stroke(MUG_HANDLE);
  ctx.stroke(MUG_STEAM);
  ctx.restore();
}
