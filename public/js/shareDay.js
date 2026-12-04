// One day of the notebook as a picture: what goes in it and where. No DOM, so it can be tested;
// ui/shareDayCanvas.js only paints. Mirrors share.js, which does the same for the whole week.
import { DAYS, SHARE } from './config.js';
import { addDays, dayHijriText, dayText, fromKey, keyOf } from './dates.js';
import { dayOf, groupSessions, logMinutes, sessionStats } from './day.js';
import { checkState, checksOf, dayOn, periodOf } from './week.js';

const D = SHARE.DAY, L = D.LAYOUT, W = SHARE.WIDTH, M = SHARE.LAYOUT.margin;

// The order of the sections on the picture; the preview offers one toggle per section in the same order.
export const DAY_SECTIONS = ['items', 'sessions', 'log', 'notes'];
export const DEFAULT_SECTIONS = { items: true, sessions: true, log: true, notes: true };

const paragraphsOf = text => String(text || '').split('\n').map(s => s.trim()).filter(Boolean);

// "3 س 15 د" / "45 د" for the time log's total.
export function logTotalText(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} د`;
  return m ? `${h} س ${m} د` : `${h} س`;
}

// "+ 3 مهام أكتر في التطبيق" — the cut is always announced, with the Arabic number agreement.
// Arabic number agreement for "task": one, two, three to ten, eleven and above.
const taskWord = n => (n === 1 ? 'مهمة' : n === 2 ? 'مهمتين' : n <= 10 ? 'مهام' : 'مهمة');

export function moreInApp(n, kind) {
  const words = {
    item: ['مهمة', 'مهمتين', 'مهام', 'مهمة'],
    session: ['جلسة', 'جلستين', 'جلسات', 'جلسة'],
    break: ['استراحة', 'استراحتين', 'استراحات', 'استراحة'],
    log: ['فترة', 'فترتين', 'فترات', 'فترة'],
  }[kind] || ['مهمة', 'مهمتين', 'مهام', 'مهمة'];
  const one = n === 1 ? words[0] : n === 2 ? words[1] : n <= 10 ? words[2] : words[3];
  // One and two are written without a number; from three on it is counted.
  return n <= 2 ? `+ ${one} أكتر في التطبيق` : `+ ${n} ${one} أكتر في التطبيق`;
}

export function buildDayModel({ items, week, weekKey, index, userName = '' }) {
  const day = dayOf(week, index);
  const rows = items.filter(item => dayOn(item, index)).map(item => ({
    name: item.name,
    period: periodOf(item.period),
    state: checkState(checksOf(week, item.id)[index]),
  }));
  const done = rows.filter(r => r.state === 1).length;
  const stats = sessionStats(day.w);
  const log = day.l.map(r => ({ from: r.s || '', to: r.e || '', label: r.x || '' }));
  const notes = paragraphsOf(day.n);
  const minutes = logMinutes(day.l);
  // A day with nothing recorded still gets a picture: the habits stay, faded, with a line saying the page is blank.
  const empty = !done && !day.w.length && !log.length && !notes.length;
  const ratio = rows.length ? done / rows.length : 0;
  const parts = [];
  if (rows.length) parts.push(`${done} من ${rows.length} ${taskWord(rows.length)}`);
  if (stats.total) parts.push(`${stats.total} جلسة`);

  return {
    weekKey,
    index,
    userName: String(userName || '').trim(),
    dateText: dayText(weekKey, index),
    hijri: dayHijriText(weekKey, index),
    title: `يوم ${DAYS[index]}`,
    subtitle: empty || !parts.length ? 'يوم فاضي' : parts.join(' · '),
    percent: empty ? '—' : Math.round(ratio * 100),
    ratio: empty ? 0 : ratio,
    empty,
    rows,
    done,
    total: rows.length,
    sessions: { groups: groupSessions(day.w), total: stats.total, done: stats.done, minutes: stats.minutes },
    log: { rows: log, minutes, total: logTotalText(minutes) },
    notes,
  };
}

// Words are wrapped against the real font, so the height a section asks for is the height it needs.
export function wrapText(str, maxW, measure) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (line && measure(trial) > maxW) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

// The notes as paragraphs of wrapped lines, so a long note can be cut line by line and still read.
function wrapNotes(notes, maxW, measure) {
  return notes.map(text => wrapText(text, maxW, measure)).filter(lines => lines.length);
}

const sessionsPerRow = () => Math.max(1, Math.floor((W - 2 * M + L.sesGapX) / (L.sesCell + L.sesGapX)));

function sessionsHeight(groups) {
  let h = 0;
  groups.forEach((g, i) => {
    if (i) h += L.grpPad;
    h += g.type === 'break' ? L.brkH : Math.ceil(g.items.length / sessionsPerRow()) * L.sesRow;
  });
  return h;
}

// Every section that has something to show, in picture order, with its full content first.
function planOf(model, on, notes, measure) {
  const plan = [];
  const wanted = key => on[key] !== false;
  if (wanted('items') && model.rows.length) plan.push({ key: 'items', heading: false, shown: model.rows.length, total: model.rows.length });
  if (wanted('sessions') && model.sessions.groups.length) {
    plan.push({ key: 'sessions', heading: true, shown: model.sessions.groups.length, total: model.sessions.groups.length });
  }
  if (wanted('log') && model.log.rows.length) plan.push({ key: 'log', heading: true, shown: model.log.rows.length, total: model.log.rows.length });
  if (wanted('notes') && notes.length) {
    const lines = notes.reduce((sum, p) => sum + p.length, 0);
    plan.push({ key: 'notes', heading: true, shown: lines, total: lines });
  }
  return plan;
}

function sectionBody(s, model, notes) {
  const hidden = s.total - s.shown;
  if (s.key === 'items') return s.shown * L.itemRow + (hidden ? L.moreH : 0);
  if (s.key === 'sessions') {
    const kept = model.sessions.groups.slice(0, s.shown);
    return sessionsHeight(kept) + (hidden ? L.moreH : 0);
  }
  if (s.key === 'log') return s.shown * L.logRow + (hidden ? L.moreH : 0);
  if (s.key === 'notes') return s.shown * L.noteLine + (hidden ? L.moreH : 0);
  if (s.key === 'empty') return L.emptyH;
  return 0;
}

const heightOf = (s, model, notes) => sectionBody(s, model, notes) + (s.heading ? L.secHead : 0);

// Takes one unit off the section that can best spare it: prose first, then the habit list, then the log, then sessions.
function trimOnce(plan, model) {
  const by = key => plan.find(s => s.key === key);
  const notes = by('notes');
  if (notes && notes.shown > L.minNoteLines) { notes.shown--; return true; }
  const items = by('items');
  if (items && items.shown > L.minItems) { items.shown--; return true; }
  const log = by('log');
  if (log && log.shown > 1) { log.shown--; return true; }
  const sessions = by('sessions');
  if (sessions && sessions.shown > 1) { sessions.shown--; return true; }
  if (notes && notes.shown > 1) { notes.shown--; return true; }
  // Last resort, so a long day forced onto the short picture still ends above the footer.
  if (items && items.shown > 1) { items.shown--; return true; }
  return false;
}

export function layoutDay(model, { sizeKey = 'portrait', sections = DEFAULT_SECTIONS, measure } = {}) {
  const H = SHARE.SIZES[sizeKey];
  const inner = W - 2 * M;
  const measureText = measure || (str => String(str).length * 16);
  const wrapped = wrapNotes(model.notes, inner, measureText);

  const headY = L.pad;
  const summaryY = headY + L.head + L.gap;
  const ruleY = summaryY + L.summary + L.gap;
  const bodyY = ruleY + 10;
  const footerY = H - 34;

  const plan = planOf(model, sections, wrapped, measureText);
  if (model.empty) plan.push({ key: 'empty', heading: false, shown: 1, total: 1 });
  const budget = footerY - 40 - bodyY;
  const total = () => plan.reduce((sum, s) => sum + heightOf(s, model, wrapped), 0) + L.secGap * Math.max(0, plan.length - 1);
  while (total() > budget && trimOnce(plan, model)) { /* take room back from the longest sections */ }

  // Leftover room goes into the gaps between the sections (a little at the top too), never into a stretched row.
  const slack = Math.max(0, budget - total());
  const gaps = Math.max(1, plan.length - 1);
  const gap = L.secGap + Math.min(40, Math.floor((slack * .5) / gaps));
  const top = bodyY + Math.min(16, Math.floor(slack / 10));

  const out = [];
  let y = top;
  plan.forEach((s, i) => {
    if (i) y += gap;
    out.push({ ...s, y, h: heightOf(s, model, wrapped) });
    y += heightOf(s, model, wrapped);
  });

  return {
    W,
    H,
    sizeKey,
    y: { head: headY, summary: summaryY, rule: ruleY, footer: footerY },
    sections: out,
    wrapped,
    truncated: plan.some(s => s.key !== 'empty' && s.shown < s.total),
    fits: y <= footerY - 20,
  };
}

// "auto" takes the portrait picture while everything fits on it, and the tall one when it does not.
export function chooseDaySize(model, sections, measure) {
  const portrait = layoutDay(model, { sizeKey: 'portrait', sections, measure });
  return portrait.truncated || !portrait.fits ? 'story' : 'portrait';
}

export const dayShareFileName = (weekKey, index) => `my-week-${keyOf(addDays(fromKey(weekKey), index))}.png`;

export const dayShareAlt = model => `${model.dateText}: ${model.percent}٪ — ${model.title}. ${model.subtitle}`;
