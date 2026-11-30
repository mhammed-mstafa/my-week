// The per-day section under the grid: pick a day, pick what that day holds (notes, time log or work sessions).
// render() rebuilds the section (week change, day or type change, rows added or removed); typing patches the
// stored value in place so text boxes keep their focus.
import { BREAK_DEFAULT_MIN, DAY_TYPES, DAYS, DAYS_SHORT, LIMITS, SESSION_DEFAULT_MIN } from '../config.js';
import { addDays, fromKey } from '../dates.js';
import { $, cls, esc } from '../dom.js';
import { ensureWeek, weekOf } from '../store.js';
import {
  BOX, BULLET, LOG_ERRORS, addToList, checkLogEdit, continueList, dayId, dayOf, daySummary, defaultDay, ensureDay,
  formatDuration, groupSessions, isDayType, logMinutes, newBreak, newLogRow, newSession, parseMinutes, sessionStats,
  toggleMark, toggleSession, toggleTick,
} from '../day.js';
import { todayIndexIn } from '../week.js';

const ERROR_MS = 4000;

export function createDaybook({ store, sync, sound }) {
  const root = $('#daybook');
  let weekShown = null, selected = 0, errorTimer = 0;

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
  // A break is a plain line with its text in the middle, not a pill.
  const breakHtml = r => `<span class="db-brk"><span class="db-brk-t">استراحة ${r.m} د</span><button type="button" class="db-x" data-act="del-s" data-i="${r.index}" aria-label="حذف الاستراحة"><i class="ph-bold ph-x"></i></button></span>`;
  const sessionsHtml = day => {
    const stats = sessionStats(day.w);
    const list = groupSessions(day.w).map(g => (g.type === 'set'
      ? `<div class="db-set">${g.items.map(sessionHtml).join('')}</div>`
      : breakHtml(g.item))).join('');
    const full = day.w.length >= LIMITS.MAX_SESSIONS;
    return `<div class="db-add">
        <label><input type="number" inputmode="numeric" min="1" max="${LIMITS.MAX_SESSION_MIN}" value="${SESSION_DEFAULT_MIN}" data-m="s" aria-label="دقائق الجلسة"><span>د</span></label>
        <button type="button" class="btn primary compact" data-act="add-s" ${full ? 'disabled' : ''}><i class="ph-bold ph-plus"></i> جلسة</button>
        <label><input type="number" inputmode="numeric" min="1" max="${LIMITS.MAX_SESSION_MIN}" value="${BREAK_DEFAULT_MIN}" data-m="b" aria-label="دقائق الاستراحة"><span>د</span></label>
        <button type="button" class="btn compact" data-act="add-b" ${full ? 'disabled' : ''}><i class="ph-bold ph-plus"></i> استراحة</button>
      </div>
      <p class="db-err" role="alert" hidden></p>
      <div class="db-list">${list || '<p class="db-hint">أضف جلسة بعدد الدقائق، ثم اضغط عليها لتعليمها منجزة.</p>'}</div>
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
    root.innerHTML = `<h3>قسم اليوم</h3>
      <div class="db-days" role="group" aria-label="اليوم">${chipsHtml()}</div>
      <div class="seg" role="group" aria-label="نوع قسم اليوم">${typesHtml(day.t)}</div>
      <div class="db-body">${bodyHtml(day)}</div>`;
  }

  function renderBody() {
    const day = view();
    // The minutes typed for the next session / break survive a redraw.
    const typed = [...root.querySelectorAll('[data-m]')].map(el => [el.dataset.m, el.value]);
    body().innerHTML = bodyHtml(day);
    typed.forEach(([kind, value]) => { const el = root.querySelector(`[data-m=${kind}]`); if (el) el.value = value; });
    root.querySelector('.seg').innerHTML = typesHtml(day.t);
    refreshChips();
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
    const input = root.querySelector(`[data-m=${kind}]`);
    const minutes = parseMinutes(input && input.value);
    if (minutes === null) return showError(`اكتب عدد دقائق من 1 إلى ${LIMITS.MAX_SESSION_MIN}`);
    const day = edit();
    if (!addToList(day.w, kind === 'b' ? newBreak(minutes) : newSession(minutes))) return;
    saved();
    renderBody();
  }

  root.addEventListener('click', e => {
    const dayChip = e.target.closest('.db-day');
    if (dayChip) {
      selected = +dayChip.dataset.day;
      root.querySelectorAll('.db-day').forEach(c => c.setAttribute('aria-pressed', c === dayChip));
      return renderBody();
    }
    const typeChip = e.target.closest('[data-type]');
    if (typeChip) return pickType(typeChip.dataset.type);
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act, i = +act.dataset.i;
    if (name === 'bullet' || name === 'box' || name === 'tick') return notesAction(name, root.querySelector('.db-notes'));
    if (name === 'add-log') return addLog();
    if (name === 'del-log') {
      edit().l.splice(+act.closest('.db-log').dataset.i, 1);
      saved();
      return renderBody();
    }
    if (name === 'add-s') return addSession('s');
    if (name === 'add-b') return addSession('b');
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
