// Paints the day picture on a canvas. The model and the positions come from shareDay.js; nothing here decides content.
import { SHARE } from '../config.js';
import { formatDuration, toMinutes } from '../day.js';
import { layoutDay, moreInApp } from '../shareDay.js';
import {
  C, HAND, L, M, UI, W, background, cell, font, line, logo, moon, mug, sessionMark, text, usePalette, width,
} from './shareDraw.js';

const D = SHARE.DAY, DL = D.LAYOUT;
const TITLE = {
  items: D.SECTIONS.items,
  sessions: D.SECTIONS.sessions,
  log: D.SECTIONS.log,
  notes: D.SECTIONS.notes,
};

// Centred on the page, exactly like the week picture: logo and name as one unit, the owner under it, then the date.
function header(ctx, model, y) {
  const titleF = font(700, 64, HAND), gap = 28, size = 80;
  const titleW = width(ctx, 'أسبوعي', titleF);
  const right = (W + size + gap + titleW) / 2;
  logo(ctx, right - size, y, size);
  text(ctx, 'أسبوعي', right - size - gap - titleW / 2, y + size / 2, { f: titleF, color: C.moonText, align: 'center' });
  const byline = model.userName ? `دفتر ${model.userName}` : 'دفتر العادات والبدايات';
  text(ctx, byline, W / 2, y + size + 34, {
    f: font(model.userName ? 600 : 500, 28, UI), color: C.ink2, align: 'center', maxW: W - 2 * M,
  });
  const when = model.hijri ? `${model.dateText} · ${model.hijri}` : model.dateText;
  text(ctx, when, W / 2, y + size + 82, { f: font(600, 30, UI), color: C.ink, align: 'center', maxW: W - 2 * M });
}

// The day's own moon: how much of the day's habit list is done.
function summary(ctx, model, y) {
  const r = 100, gap = 44, cy = y + L.summary / 2;
  const pctF = font(700, 96, UI), titleF = font(700, 46, HAND), subF = font(500, 26, UI);
  const pctText = model.percent === '—' ? '—' : `${model.percent}%`;
  const textW = Math.min(W - 2 * M - 2 * r - gap, Math.max(
    width(ctx, pctText, pctF), width(ctx, model.title, titleF), width(ctx, model.subtitle, subF),
  ));
  const right = (W + 2 * r + gap + textW) / 2;
  moon(ctx, right - r, cy, r, model.ratio, true);
  const mid = right - 2 * r - gap - textW / 2;
  text(ctx, pctText, mid, y + 66, { f: pctF, color: C.moonText, align: 'center', maxW: textW });
  text(ctx, model.title, mid, y + 140, { f: titleF, color: C.ink, align: 'center', maxW: textW });
  text(ctx, model.subtitle, mid, y + 190, { f: subF, color: C.ink2, align: 'center', maxW: textW });
}

// The section heading: its name in the hand font on the right, its numbers on the left, a rule under both.
function heading(ctx, title, meta, y) {
  text(ctx, title, W - M, y + 26, { f: font(700, 36, HAND), color: C.ink });
  if (meta) text(ctx, meta, M, y + 30, { f: font(600, 26, UI), color: C.ink2, align: 'left', maxW: W - 2 * M - 40 });
  line(ctx, M, W - M, y + DL.secHead - 8, C.ruleStrong);
}

const moreLine = (ctx, label, y) => text(ctx, label, W / 2, y + DL.moreH / 2, { f: font(600, 26, UI), color: C.ink2, align: 'center' });

function items(ctx, model, sec) {
  const shown = model.rows.slice(0, sec.shown);
  let top = sec.y + (sec.heading ? DL.secHead : 0);
  // An empty day keeps its habit list, faded, so the picture still looks like the notebook it came from.
  ctx.save();
  if (model.empty) ctx.globalAlpha = .5;
  shown.forEach(row => {
    const cy = top + DL.itemRow / 2, color = C.periods[row.period];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(W - M - 8, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, row.name, W - M - 30, cy + 2, { f: font(600, 30, UI), color: C.ink, maxW: W - 2 * M - 110 });
    cell(ctx, row.state, M + 24, cy, 24, color, false);
    top += DL.itemRow;
    line(ctx, M, W - M, top);
  });
  ctx.restore();
  if (sec.shown < sec.total) moreLine(ctx, moreInApp(sec.total - sec.shown, 'item'), top);
}

function sessions(ctx, model, sec) {
  const kept = model.sessions.groups.slice(0, sec.shown);
  const perRow = Math.max(1, Math.floor((W - 2 * M + DL.sesGapX) / (DL.sesCell + DL.sesGapX)));
  let top = sec.y + (sec.heading ? DL.secHead : 0);
  kept.forEach((group, i) => {
    if (i) top += DL.grpPad;
    if (group.type === 'break') {
      // A break is a dashed line with a mug and its minutes in the middle; breaks in a row each get their own line.
      const label = `${group.item.m} د`;
      const labelW = width(ctx, label, font(700, 26, UI));
      const boxW = 18 + 30 + 10 + labelW + 18;
      const cy = top + DL.brkH / 2, right = (W + boxW) / 2, left = right - boxW;
      ctx.save();
      ctx.setLineDash([8, 8]);
      line(ctx, M, left - 16, cy, C.ruleStrong, 3);
      line(ctx, right + 16, W - M, cy, C.ruleStrong, 3);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(left, cy - 23, boxW, 46, 999);
      ctx.strokeStyle = C.ruleStrong;
      ctx.lineWidth = 2;
      ctx.stroke();
      mug(ctx, left + 18, cy - 15, 30, C.ink2);
      text(ctx, label, right - 18, cy + 2, { f: font(700, 26, UI), color: C.ink2, align: 'right' });
      ctx.restore();
      top += DL.brkH;
      return;
    }
    group.items.forEach((item, n) => {
      const row = Math.floor(n / perRow), col = n % perRow;
      const cx = W - M - DL.sesCell / 2 - col * (DL.sesCell + DL.sesGapX);
      const cy = top + row * DL.sesRow + 32;
      sessionMark(ctx, cx, cy, 30, item.d === 1);
      text(ctx, `${item.m} د`, cx, cy + 52, { f: font(600, 23, UI), color: item.d === 1 ? C.ink : C.ink2, align: 'center' });
    });
    top += Math.ceil(group.items.length / perRow) * DL.sesRow;
  });
  if (sec.shown < sec.total) {
    const dropped = model.sessions.groups.slice(sec.shown);
    const hiddenSessions = dropped.reduce((n, g) => n + (g.type === 'break' ? 0 : g.items.length), 0);
    const hiddenBreaks = dropped.filter(g => g.type === 'break').length;
    moreLine(ctx, hiddenSessions ? moreInApp(hiddenSessions, 'session') : moreInApp(hiddenBreaks, 'break'), top);
  }
}

function log(ctx, model, sec) {
  const shown = model.log.rows.slice(0, sec.shown);
  let top = sec.y + (sec.heading ? DL.secHead : 0);
  shown.forEach(row => {
    const cy = top + DL.logRow / 2;
    ctx.fillStyle = C.moon;
    ctx.beginPath();
    ctx.roundRect(W - M - 8, cy - 17, 8, 34, 4);
    ctx.fill();
    text(ctx, row.label || '—', W - M - 26, cy + 2, { f: font(600, 28, UI), color: C.ink, maxW: W - 2 * M - 300 });
    const when = [row.from, row.to].filter(Boolean).join(' – ');
    if (when) text(ctx, when, M + 236, cy + 2, { f: font(600, 25, UI), color: C.ink2, align: 'right', dir: 'ltr' });
    const from = toMinutes(row.from), to = toMinutes(row.to);
    if (from !== null && to !== null && to > from) {
      text(ctx, formatDuration(to - from), M + 4, cy + 2, { f: font(700, 28, UI), color: C.ink, align: 'left', dir: 'ltr' });
    }
    top += DL.logRow;
    line(ctx, M, W - M, top);
  });
  if (sec.shown < sec.total) moreLine(ctx, moreInApp(sec.total - sec.shown, 'log'), top);
}

function notes(ctx, model, sec, lay) {
  const lines = [];
  lay.wrapped.forEach(paragraph => lines.push(...paragraph));
  const shown = lines.slice(0, sec.shown);
  let top = sec.y + (sec.heading ? DL.secHead : 0) + DL.notePad / 2;
  ctx.save();
  shown.forEach(str => {
    text(ctx, str, W - M, top + DL.noteLine / 2, { f: font(400, DL.noteSize, HAND), color: C.ink, maxW: W - 2 * M });
    top += DL.noteLine;
  });
  ctx.restore();
  if (sec.shown < sec.total) {
    // A long note fades out at the cut, and says where the rest of it is.
    const fadeTop = top - 110;
    const fade = ctx.createLinearGradient(0, fadeTop, 0, top);
    fade.addColorStop(0, 'rgba(15,19,32,0)');
    fade.addColorStop(1, C.bg);
    ctx.fillStyle = fade;
    ctx.fillRect(M, fadeTop, W - 2 * M, 110);
    moreLine(ctx, 'الملاحظة كاملة في التطبيق', top);
  }
}

function emptyBlock(ctx, sec) {
  const cx = W / 2;
  text(ctx, 'لسه الصفحة بيضا', cx, sec.y + 60, { f: font(700, 52, HAND), color: C.ink, align: 'center', maxW: W - 2 * M });
  text(ctx, 'مفيش جلسات ولا سجل وقت ولا ملاحظات اتسجلت في اليوم ده.', cx, sec.y + 122, {
    f: font(500, 28, UI), color: C.ink2, align: 'center', maxW: W - 2 * M,
  });
}

const metaOf = (key, model) => {
  if (key === 'sessions') return `${model.sessions.minutes} د · ${model.sessions.done} من ${model.sessions.total} تمت`;
  if (key === 'log') return model.log.total;
  return '';
};

// The measuring function both the size choice and the layout use, so they agree on every line of the notes.
export function dayMeasure(canvas) {
  const ctx = canvas.getContext('2d');
  return str => { ctx.font = font(400, DL.noteSize, HAND); return ctx.measureText(str).width; };
}

// Sizes the canvas and paints the whole picture. Returns the layout that was used.
export function drawShareDay(canvas, model, sizeKey, sections, mode) {
  usePalette(mode);
  const ctx = canvas.getContext('2d');
  const lay = layoutDay(model, { sizeKey, sections, measure: dayMeasure(canvas) });
  canvas.width = lay.W;
  canvas.height = lay.H;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  background(ctx, lay.H);
  header(ctx, model, lay.y.head);
  summary(ctx, model, lay.y.summary);
  line(ctx, M, W - M, lay.y.rule, C.ruleStrong);
  lay.sections.forEach(sec => {
    if (sec.heading) heading(ctx, TITLE[sec.key], metaOf(sec.key, model), sec.y);
    if (sec.key === 'items') items(ctx, model, sec);
    else if (sec.key === 'sessions') sessions(ctx, model, sec);
    else if (sec.key === 'log') log(ctx, model, sec);
    else if (sec.key === 'notes') notes(ctx, model, sec, lay);
    else if (sec.key === 'empty') emptyBlock(ctx, sec);
  });
  text(ctx, 'أسبوعي · دفتر العادات والبدايات', W / 2, lay.y.footer, { f: font(500, 24, UI), color: C.ink2, align: 'center' });
  return lay;
}
