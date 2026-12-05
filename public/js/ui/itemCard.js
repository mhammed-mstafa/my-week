// The item card, shared by the edit dialog and the inline add card on the grid so the two never drift:
// name, period, days behind a caret, then icon controls (bell + native time chip, task tracking, delete).
import { DAYS, DAYS_SHORT, LIMITS, PERIODS } from '../config.js';
import { esc } from '../dom.js';
import { allDaysOn, dayOn, daysSummary, periodOf, toggleAllDays, toggleDay } from '../week.js';
import { toTime } from './pushSettings.js';

export const periodChips = selected => Object.entries(PERIODS)
  .map(([key, name]) => `<button type="button" class="pchip" data-period="${key}" style="--pc:var(--p-${key})" aria-pressed="${key === selected}">${name}</button>`)
  .join('');

const dayButtons = item => DAYS.map((day, i) => {
  const on = dayOn(item, i);
  return `<button type="button" class="day-chip" data-day="${i}" aria-pressed="${on}" aria-label="${day}">${DAYS_SHORT[i]}</button>`;
}).join('');

// One button above the chips: selects every day, or (when all are on) clears them all but Saturday.
const allLabel = item => (allDaysOn(item)
  ? '<i class="ph-bold ph-x"></i> إلغاء الكل'
  : '<i class="ph-bold ph-checks"></i> تحديد الكل');
const allButton = item => `<button type="button" class="all-days" data-all>${allLabel(item)}</button>`;

// Every day reads "كل ٧ أيام" (not "كل يوم ٧ أيام"); the other cases keep text + count.
const sumHtml = item => {
  const s = daysSummary(item);
  return allDaysOn(item) ? `<span class="ds-t">كل</span><b>${s.count}</b>` : `<span class="ds-t">${s.text}</span><b>${s.count}</b>`;
};

// The card of one item: name, period, days behind a caret, then icon controls (bell + time, task tracking, delete).
export const cardHtml = (item, rem, daysOpen, { add = false, locked = false, saveLabel = 'إضافة المهمة' } = {}) => `
  <div class="${add ? 'edit-row add-card' : 'edit-row'}" data-id="${esc(item.id)}" ${add ? `style="--pc:var(--p-${periodOf(item.period)})"` : ''}>
    <div class="l1">
      ${add ? '' : '<button type="button" class="grip" data-grip aria-label="اسحب لتغيير الترتيب"><i class="ph-bold ph-dots-six-vertical"></i></button>'}
      <input type="text" data-k="name" maxlength="${LIMITS.MAX_NAME}" value="${esc(item.name)}" placeholder="اسم المهمة" aria-label="اسم المهمة">
    </div>
    ${locked ? '' : `<div class="period-pick" role="group" aria-label="الفترة">${periodChips(periodOf(item.period))}</div>`}
    <div class="days-bar"><span>أيام المتابعة</span>${daysOpen ? allButton(item) : ''}</div>
    <button type="button" class="days-sum" data-daysum aria-expanded="${daysOpen}">
      <span class="ds-l">${sumHtml(item)}</span><i class="ph-bold ph-caret-down"></i>
    </button>
    <div class="days-pick" role="group" aria-label="أيام المتابعة" ${daysOpen ? '' : 'hidden'}>${dayButtons(item)}</div>
    <div class="tools">
      <button type="button" class="sm-btn bell${rem.on ? ' on' : ''}" data-a="bell" aria-pressed="${rem.on}" aria-label="تذكير ${esc(item.name)}"><i class="ph-bold ${rem.on ? 'ph-bell-ringing' : 'ph-bell'}"></i></button>
      ${rem.on ? `<label class="rem-chip"><input type="time" class="rem-time" data-rtime step="900" value="${toTime(rem)}" aria-label="وقت تذكير ${esc(item.name)}"></label>` : ''}
      <button type="button" class="sm-btn track${item.track ? ' on' : ''}" data-a="track" aria-pressed="${!!item.track}"><i class="ph ph-timer"></i><span>تتبع المهمة</span></button>
      ${add ? '' : '<button type="button" class="sm-btn danger" data-a="del" aria-label="حذف"><i class="ph-bold ph-trash"></i></button>'}
    </div>
    ${add ? `<div class="acts"><button type="button" class="btn primary" data-a="save"><i class="ph-bold ph-check"></i> ${saveLabel}</button><button type="button" class="btn ghost" data-a="cancel">إلغاء</button></div>` : ''}
  </div>`;


// The behaviour of a card, by delegation on `root` (the dialog list, or the inline slot).
// ctx: itemById(id), changed(), rerender(), openDays (Set of ids), pushUi, onAction(action, id) for the rest.
export function bindCard(root, ctx) {
  const rowOf = el => el.closest('.edit-row');
  const itemOf = el => ctx.itemById(rowOf(el).dataset.id);
  // Patch the chips in place so focus stays where it is.
  function showDays(row, item) {
    row.querySelectorAll('[data-day]').forEach(c => c.setAttribute('aria-pressed', dayOn(item, +c.dataset.day)));
    const all = row.querySelector('[data-all]');
    if (all) all.innerHTML = allLabel(item); // same button, so keyboard focus stays on it
    row.querySelector('.days-sum .ds-l').innerHTML = sumHtml(item);
  }
  root.addEventListener('input', e => {
    const field = e.target.closest('[data-k]');
    const item = field && itemOf(field);
    if (!item) return;
    item[field.dataset.k] = field.value;
    ctx.changed();
  });
  root.addEventListener('change', e => {
    const tm = e.target.closest('[data-rtime]');
    if (tm) ctx.pushUi.setItemTime(rowOf(tm).dataset.id, tm.value);
  });
  root.addEventListener('click', e => {
    const chip = e.target.closest('[data-day], [data-all]');
    if (chip) {
      const item = itemOf(chip);
      if (!item) return;
      item.days = 'all' in chip.dataset ? toggleAllDays(item) : toggleDay(item, +chip.dataset.day);
      ctx.changed();
      return showDays(rowOf(chip), item);
    }
    const pc = e.target.closest('[data-period]');
    if (pc) {
      const item = itemOf(pc);
      if (!item) return;
      item.period = pc.dataset.period;
      ctx.changed();
      return rowOf(pc).querySelectorAll('[data-period]').forEach(b => b.setAttribute('aria-pressed', b === pc));
    }
    const sum = e.target.closest('[data-daysum]');
    if (sum) {
      const row = rowOf(sum), id = row.dataset.id, item = ctx.itemById(id);
      if (ctx.openDays.has(id)) ctx.openDays.delete(id); else ctx.openDays.add(id);
      const open = ctx.openDays.has(id);
      sum.setAttribute('aria-expanded', open);
      row.querySelector('.days-pick').hidden = !open;
      row.querySelector('.days-bar').innerHTML = `<span>أيام المتابعة</span>${open ? allButton(item) : ''}`;
      return;
    }
    const button = e.target.closest('[data-a]');
    if (!button) return;
    const id = rowOf(button).dataset.id, action = button.dataset.a;
    if (action === 'bell') return ctx.pushUi.toggleItem(id).then(() => ctx.afterBell && ctx.afterBell());
    if (action === 'track') {
      const item = ctx.itemById(id);
      if (!item) return;
      item.track = !item.track;
      ctx.changed();
      return ctx.rerender();
    }
    ctx.onAction(action, id);
  });
}
