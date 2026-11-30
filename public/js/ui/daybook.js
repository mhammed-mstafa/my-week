// The per-day section under the grid: pick a day, pick what that day holds (notes, time log or work sessions).
// render() rebuilds the section (week change, day or type change, rows added or removed); typing patches the
// stored value in place so text boxes keep their focus.
import { BREAK_DEFAULT_MIN, BREAK_STEP_MIN, DAY_TYPES, DAYS, DAYS_SHORT, LIMITS, MESSAGES, SESSION_DEFAULT_MIN, SESSION_STEP_MIN } from '../config.js';
import { addDays, fromKey } from '../dates.js';
import { $, cls, esc } from '../dom.js';
import { ensureWeek, weekOf } from '../store.js';
import {
  BOX, BULLET, LOG_ERRORS, addToList, checkLogEdit, continueList, dayId, dayOf, daySummary, defaultDay, ensureDay,
  formatDuration, groupSessions, isDayType, logMinutes, newBreak, newLogRow, newSession, parseMinutes, sessionStats,
  toggleMark, toggleSession, toggleTick,
} from '../day.js';
import { elapsedDays, todayIndexIn } from '../week.js';

const ERROR_MS = 4000;
const PRESETS = { s: [15, 25, 45, 60, 90], b: [5, 10, 15, 20] };
// The up/down arrows move the pending session by five minutes, the pending break by one.
const STEP = { s: SESSION_STEP_MIN, b: BREAK_STEP_MIN };

export function createDaybook({ store, sync, sound, onShareDay }) {
  const root = $('#daybook');
  let weekShown = null, selected = 0, errorTimer = 0;
  // The minutes of the next session / break, and which ready-made list is open ('s', 'b' or null).
  const pend = { s: SESSION_DEFAULT_MIN, b: BREAK_DEFAULT_MIN };
  let pick = null;

  const week = () => weekOf(store, store.cur);
  const view = () => dayOf(week(), selected);
  // The stored day for editing; marks it as changed so it is saved.
  const edit = () => ensureDay(ensureWeek(store, store.cur), selected);
  const saved = () => sync.markDirty(store.cur, 'day', dayId(selected));
  const body = () => root.querySelector('.db-body');

  function chipsHtml() {
    const first = fromKey(store.cur), today = todayIndexIn(store.cur);
    const w = week();
    return DAYS.map((name, i) => {
      const note = daySummary(dayOf(w, i));
      return `<button type="button" class="${cls('db-day', i === today && 'today', note && 'has')}" data-day="${i}"
        aria-pressed="${i === selected}" aria-label="${name}${note ? ': ' + esc(note) : ''}">
        <b class="f">${name}</b><b class="s">${DAYS_SHORT[i]}</b><small>${addDays(first, i).getDate()}</small><i aria-hidden="true"></i>
      </button>`;
    }).join('');
  }

  const typesHtml = type => Object.entries(DAY_TYPES).map(([key, label]) =>
    `<button type="button" class="day-chip" data-type="${key}" aria-pressed="${key === type}">${label}</button>`).join('');

  // ---- bodies ----
  const notesHtml = day => `<div class="db-tools" role="toolbar" aria-label="تنسيق الملاحظات">
      <button type="button" class="sm-btn" data-act="bullet" aria-label="نقطة"><i class="ph-bold ph-list-bullets"></i></button>
      <button type="button" class="sm-btn" data-act="box" aria-label="خانة اختيار"><i class="ph-bold ph-check-square"></i></button>
      <button type="button" class="sm-btn" data-act="tick" aria-label="تحديد الخانة أو إلغاؤها"><i class="ph-bold ph-checks"></i></button>
    </div>
    <textarea class="db-notes" data-n rows="9" maxlength="${LIMITS.MAX_DAY_NOTES}" placeholder="اكتب ملاحظات يومك هنا…" aria-label="ملاحظات اليوم">${esc(day.n)}</textarea>`;

  const logRowHtml = (r, i) => `<div class="db-log" data-i="${i}">
      <label><span>من</span><input type="time" data-f="s" value="${esc(r.s || '')}" aria-label="وقت البداية"></label>
      <label><span>إلى</span><input type="time" data-f="e" value="${esc(r.e || '')}" aria-label="وقت النهاية"></label>
      <input type="text" class="db-what" data-f="x" maxlength="${LIMITS.MAX_LOG_TEXT}" value="${esc(r.x || '')}" placeholder="ماذا فعلت؟" aria-label="ماذا فعلت">
      <button type="button" class="sm-btn" data-act="del-log" aria-label="حذف الفترة"><i class="ph ph-trash"></i></button>
    </div>`;
  const logHtml = day => {
    const mins = logMinutes(day.l);
    return `<div class="db-rows">${day.l.map(logRowHtml).join('')}</div>
      <p class="db-err" role="alert" hidden></p>
      <div class="db-foot">
        <button type="button" class="btn compact" data-act="add-log" ${day.l.length >= LIMITS.MAX_LOG_ROWS ? 'disabled' : ''}><i class="ph-bold ph-plus"></i> إضافة فترة</button>
        <span class="db-total">${mins ? `المجموع: ${formatDuration(mins)} ساعة` : ''}</span>
      </div>`;
  };

  // A session is a free-standing circle holding its minutes; a tap marks it done (colour only, no size change).
  const sessionHtml = r => `<span class="db-sess"><button type="button" class="${cls('db-s', r.d === 1 && 'done')}" data-act="tick-s" data-i="${r.index}"
      aria-pressed="${r.d === 1}" aria-label="جلسة ${r.m} دقيقة"><b>${r.m}</b><small>دقيقة</small></button><button type="button" class="db-x" data-act="del-s" data-i="${r.index}" aria-label="حذف الجلسة"><i class="ph-bold ph-x"></i></button></span>`;
  // A break is a line with a mug and its minutes in the middle. It always sits below a group of sessions.
  const breakHtml = r => `<div class="db-brk"><span class="db-brk-t" role="group" aria-label="استراحة ${r.m} دقيقة"><i class="ph-bold ph-coffee" aria-hidden="true"></i><b>${r.m}</b><small>د</small><button type="button" class="db-x" data-act="del-s" data-i="${r.index}" aria-label="حذف الاستراحة"><i class="ph-bold ph-x"></i></button></span></div>`;

  // Up / down arrows that sit right next to the control they change (by STEP[kind] minutes).
  const arrowsHtml = kind => {
    const up = STEP[kind] === 1 ? 'زيادة دقيقة' : `زيادة ${STEP[kind]} دقائق`;
    const down = STEP[kind] === 1 ? 'إنقاص دقيقة' : `إنقاص ${STEP[kind]} دقائق`;
    return `<span class="db-arrows"><button type="button" class="db-arrow" data-act="up" data-k="${kind}" aria-label="${up}"><i class="ph-bold ph-caret-up"></i></button><button type="button" class="db-arrow" data-act="down" data-k="${kind}" aria-label="${down}"><i class="ph-bold ph-caret-down"></i></button></span>`;
  };

  // The next session: a dotted ring holding "+" (adds it) and its minutes (opens the ready-made durations).
  const ghostSessionHtml = full => `<span class="db-ghost-wrap"><span class="${cls('db-ghost', pick === 's' && 'on')}">
      <button type="button" class="db-g-add" data-act="add-s" ${full ? 'disabled' : ''} aria-label="أضف جلسة ${pend.s} دقيقة"><i class="ph-bold ph-plus"></i></button>
      <button type="button" class="db-g-dur" data-act="pick" data-k="s" aria-expanded="${pick === 's'}" aria-label="مدة الجلسة ${pend.s} دقيقة">${pend.s} د <i class="ph-bold ph-caret-down"></i></button></span>${arrowsHtml('s')}</span>`;
  // The next break: a dashed line with a mug pill, "+" to add and its minutes to open the durations.
  // The arrows come after the pill, so they sit on its left.
  const ghostBreakHtml = full => `<div class="db-brk db-brk-ghost"><span class="${cls('db-brk-t', 'ghost', pick === 'b' && 'on')}">
      <button type="button" class="db-g-add" data-act="add-b" ${full ? 'disabled' : ''} aria-label="أضف استراحة ${pend.b} دقيقة"><i class="ph-bold ph-coffee"></i><i class="ph-bold ph-plus"></i></button>
      <button type="button" class="db-g-dur" data-act="pick" data-k="b" aria-expanded="${pick === 'b'}" aria-label="مدة الاستراحة ${pend.b} دقيقة">${pend.b} د <i class="ph-bold ph-caret-down"></i></button></span>${arrowsHtml('b')}</div>`;
  const pickerHtml = kind => `<div class="db-pick ${kind === 'b' ? 'brk' : ''}" role="group" aria-label="${kind === 'b' ? 'مدد الاستراحة' : 'مدد الجلسة'}">${PRESETS[kind].map(m =>
    `<button type="button" class="${cls('db-preset', m === pend[kind] && 'sel')}" data-act="preset" data-k="${kind}" data-m="${m}" aria-pressed="${m === pend[kind]}">${m}</button>`).join('')}</div>`;

  // Groups of sessions are panels; a break is a line below its group; the "+" ring is always inside the last group,
  // or starts a new group right under the breaks that end the day. The "+ break" line is always the last row, so
  // breaks can follow each other.
  const sessionsHtml = day => {
    const stats = sessionStats(day.w);
    const segs = groupSessions(day.w);
    const full = day.w.length >= LIMITS.MAX_SESSIONS;
    const endsWithSet = segs.length > 0 && segs[segs.length - 1].type === 'set';
    if (!endsWithSet) segs.push({ type: 'set', items: [] });
    const lastSet = segs.length - 1;
    const parts = segs.map((g, n) => {
      if (g.type === 'break') return breakHtml(g.item);
      const last = n === lastSet;
      return `<div class="db-set">${g.items.map(sessionHtml).join('')}${last ? ghostSessionHtml(full) : ''}</div>${last && pick === 's' ? pickerHtml('s') : ''}${last && day.w.length ? ghostBreakHtml(full) + (pick === 'b' ? pickerHtml('b') : '') : ''}`;
    }).join('');
    return `<p class="db-err" role="alert" hidden></p>
      <div class="db-list">${parts}</div>
      <p class="db-total">${stats.total ? `أنجزت ${stats.done} من ${stats.total} جلسات${stats.minutes ? ` · ${stats.minutes} دقيقة` : ''}` : ''}</p>`;
  };

  function bodyHtml(day) {
    if (day.t === 'notes') return notesHtml(day);
    if (day.t === 'log') return logHtml(day);
    if (day.t === 'sessions') return sessionsHtml(day);
    return '<p class="db-hint">اختر ما تريد تسجيله في هذا اليوم.</p>';
  }

  function render() {
    if (!store.user) return clear();
    // Opening another week starts on today (or its first day); redrawing the same week keeps the chosen day.
    if (weekShown !== store.cur) {
      weekShown = store.cur;
      selected = defaultDay(todayIndexIn(store.cur));
    }
    const day = view();
    root.hidden = false;
    root.innerHTML = `<div class="db-head">
        <h3>قسم اليوم</h3>
        <button type="button" class="btn compact db-share" data-act="share-day"><i class="ph ph-share-network"></i> مشاركة اليوم</button>
      </div>
      <div class="db-days" role="group" aria-label="اليوم">${chipsHtml()}</div>
      <div class="seg" role="group" aria-label="نوع قسم اليوم">${typesHtml(day.t)}</div>
      <div class="db-body">${bodyHtml(day)}</div>`;
    refreshShare();
  }

  // A day that has not started yet cannot be shared, the same way a future week cannot.
  function refreshShare() {
    const btn = root.querySelector('.db-share');
    if (!btn) return;
    const future = selected >= elapsedDays(store.cur);
    btn.disabled = future;
    btn.title = future ? MESSAGES.DAY_SHARE_FUTURE : '';
  }

  function renderBody() {
    const day = view();
    body().innerHTML = bodyHtml(day);
    root.querySelector('.seg').innerHTML = typesHtml(day.t);
    refreshChips();
    refreshShare();
  }
  // Only the day chips' "has content" marks.
  function refreshChips() {
    const w = week();
    root.querySelectorAll('.db-day').forEach(chip => chip.classList.toggle('has', !!daySummary(dayOf(w, +chip.dataset.day))));
  }

  function clear() {
    weekShown = null;
    clearTimeout(errorTimer);
    root.innerHTML = '';
    root.hidden = true;
  }

  function showError(message) {
    const el = root.querySelector('.db-err');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => { el.hidden = true; }, ERROR_MS);
  }

  // ---- actions ----
  function pickType(type) {
    if (!isDayType(type) || type === view().t) return;
    edit().t = type;
    saved();
    renderBody();
  }

  function formatNotes(area, change) {
    if (!change) return;
    area.value = change.text;
    area.setSelectionRange(change.caret, change.caret);
    edit().n = area.value;
    saved();
    refreshChips();
  }
  function notesAction(act, area) {
    if (!area) return;
    area.focus();
    const { value, selectionStart: at } = area;
    if (act === 'bullet') formatNotes(area, toggleMark(value, at, BULLET));
    else if (act === 'box') formatNotes(area, toggleMark(value, at, BOX));
    else if (act === 'tick') formatNotes(area, toggleTick(value, at));
  }

  function addLog() {
    const day = edit();
    if (day.l.length >= LIMITS.MAX_LOG_ROWS) return;
    day.l.push(newLogRow(day.l));
    saved();
    renderBody();
    const rows = root.querySelectorAll('.db-log');
    const last = rows[rows.length - 1];
    if (last) last.querySelector(last.querySelector('[data-f=s]').value ? '[data-f=e]' : '[data-f=s]').focus();
  }
  function editLog(input) {
    const i = +input.closest('.db-log').dataset.i, field = input.dataset.f, day = edit(), row = day.l[i];
    if (!row) return;
    if (field !== 'x') {
      const problem = checkLogEdit(day.l, i, field, input.value);
      if (problem) {
        input.value = row[field] || ''; // refused: keep what was there
        showError(LOG_ERRORS[problem]);
        return;
      }
    }
    row[field] = input.value;
    saved();
    if (field !== 'x') {
      const total = root.querySelector('.db-total');
      const mins = logMinutes(day.l);
      if (total) total.textContent = mins ? `المجموع: ${formatDuration(mins)} ساعة` : '';
    }
    refreshChips();
  }

  function addSession(kind) {
    const minutes = parseMinutes(pend[kind]);
    if (minutes === null) return showError(`اكتب عدد دقائق من 1 إلى ${LIMITS.MAX_SESSION_MIN}`);
    const day = edit();
    // A break needs something before it (breaks may follow each other).
    if (kind === 'b' && !day.w.length) return;
    if (!addToList(day.w, kind === 'b' ? newBreak(minutes) : newSession(minutes))) return;
    pick = null;
    saved();
    renderBody();
  }
  function step(kind, delta) {
    pend[kind] = Math.min(LIMITS.MAX_SESSION_MIN, Math.max(1, pend[kind] + delta * STEP[kind]));
    renderBody();
  }

  root.addEventListener('click', e => {
    const dayChip = e.target.closest('.db-day');
    if (dayChip) {
      selected = +dayChip.dataset.day;
      pick = null;
      root.querySelectorAll('.db-day').forEach(c => c.setAttribute('aria-pressed', c === dayChip));
      return renderBody();
    }
    const typeChip = e.target.closest('[data-type]');
    if (typeChip) return pickType(typeChip.dataset.type);
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act, i = +act.dataset.i;
    if (name === 'share-day') return onShareDay && onShareDay(selected);
    if (name === 'bullet' || name === 'box' || name === 'tick') return notesAction(name, root.querySelector('.db-notes'));
    if (name === 'add-log') return addLog();
    if (name === 'del-log') {
      edit().l.splice(+act.closest('.db-log').dataset.i, 1);
      saved();
      return renderBody();
    }
    if (name === 'add-s') return addSession('s');
    if (name === 'add-b') return addSession('b');
    if (name === 'pick') { pick = pick === act.dataset.k ? null : act.dataset.k; return renderBody(); }
    if (name === 'preset') { pend[act.dataset.k] = +act.dataset.m; pick = null; return renderBody(); }
    if (name === 'up' || name === 'down') return step(act.dataset.k, name === 'up' ? 1 : -1);
    if (name === 'tick-s') {
      const day = edit();
      if (toggleSession(day.w, i)) {
        saved();
        if (day.w[i].d === 1) sound.play('check');
        renderBody();
      }
      return;
    }
    if (name === 'del-s') {
      edit().w.splice(i, 1);
      saved();
      renderBody();
    }
  });

  // Toolbar buttons must not take focus from the text box, or the caret position is lost.
  root.addEventListener('pointerdown', e => {
    if (e.target.closest('.db-tools button')) e.preventDefault();
  });

  root.addEventListener('input', e => {
    if (e.target.matches('textarea[data-n]')) {
      edit().n = e.target.value;
      saved();
      refreshChips();
    } else if (e.target.matches('.db-what')) editLog(e.target);
  });
  root.addEventListener('change', e => {
    if (e.target.matches('.db-log input[type=time]')) editLog(e.target);
  });
  root.addEventListener('keydown', e => {
    const area = e.target;
    if (e.key !== 'Enter' || e.isComposing || !area.matches('textarea[data-n]') || area.selectionStart !== area.selectionEnd) return;
    const change = continueList(area.value, area.selectionStart);
    if (!change) return;
    e.preventDefault();
    formatNotes(area, change);
  });

  return { render, clear };
}
