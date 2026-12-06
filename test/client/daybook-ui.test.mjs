// The per-day section's markup and styles keep the shape the owner asked for:
// the section sits above the week rhythm, sessions are circles holding their minutes,
// a break is a plain line, and the time-log time fields take about a third of the width.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BREAK_STEP_MIN, SESSION_STEP_MIN } from '../../public/js/config.js';

const PUBLIC = new URL('../../public/', import.meta.url).pathname;
const html = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const daybook = readFileSync(join(PUBLIC, 'js/ui/daybook.js'), 'utf8');
const css = readFileSync(join(PUBLIC, 'style.css'), 'utf8');
const dayCss = css.slice(css.indexOf('قسم اليوم'));

test('the day section renders above the week rhythm', () => {
  const day = html.indexOf('id="daybook"');
  const rhythm = html.indexOf('class="rhythm"');
  assert.ok(day > -1 && rhythm > -1);
  assert.ok(day < rhythm, 'daybook must come before the rhythm section');
});

test('a session is a circle holding its minutes, done state changes colour only', () => {
  assert.match(daybook, /<b>\$\{arNumber\(r\.m\)\}<\/b><small>دقيقة<\/small>/, 'minutes stay visible inside the session');
  const sessionButton = daybook.slice(daybook.indexOf('db-sess'), daybook.indexOf('breakHtml'));
  assert.doesNotMatch(sessionButton, /ph-check/, 'no check icon that grows the session or hides its minutes');
  assert.match(dayCss, /\.db-s \{[^}]*border-radius: 50%/, 'sessions are circles');
  assert.match(dayCss, /\.db-s\.done \{[^}]*background: var\(--moon\)/, 'done is a colour change');
});

test('a break is a line with a mug and its minutes, below its group, with no word label', () => {
  assert.match(dayCss, /\.db-brk::before, \.db-brk::after \{ content: "";/, 'line on both sides of the break');
  const brk = daybook.slice(daybook.indexOf('const breakHtml'), daybook.indexOf('const arrowsHtml'));
  assert.match(brk, /ph-coffee/, 'a mug stands for the break');
  assert.match(brk, /<b>\$\{arNumber\(r\.m\)\}<\/b>/, 'minutes stay visible');
  assert.doesNotMatch(brk, />\s*استراحة\s/, 'the word is not printed on the break');
});

test('groups are panels, the next-session ring lives in the last group, and presets open under it', () => {
  assert.match(dayCss, /\.db-set \{[^}]*border: 1px solid/, 'a group of sessions is one panel');
  assert.match(daybook, /PRESETS = \{ s: \[15, 25, 45, 60, 90\], b: \[5, 10, 15, 20\] \}/);
  assert.match(daybook, /data-act="pick"/, 'tapping the minutes opens the presets');
  assert.match(daybook, /data-act="up"[\s\S]*data-act="down"/, 'arrows change the minutes');
  assert.match(daybook, /if \(!endsWithSet\) segs\.push\(\{ type: 'set', items: \[\] \}\)/, 'after a break a new group starts below it');
});

test('a time entry is one capsule holding start – end, with its own length beside it', () => {
  assert.match(dayCss, /\.db-line \{[^}]*display: flex/, 'the capsule, its length and the ⋮ share one line');
  assert.match(dayCss, /\.db-capsule \{[^}]*border: 1px solid var\(--rule\)/, 'the capsule is the box, not the fields');
  assert.match(dayCss, /\.db-time \{[^}]*min-width: 72px/, 'each native field is wide enough for the whole AM/PM');
  assert.match(dayCss, /\.db-time \{[^}]*font-size: 13px/, 'and its font stays small enough to fit');
  assert.match(dayCss, /\.db-time::-webkit-calendar-picker-indicator \{ display: none/, 'one clock, not three');
  assert.match(dayCss, /\.db-clock \{/, 'the capsule carries a clock');
  assert.match(dayCss, /\.db-dur \{/, 'the period length sits beside the capsule');
  assert.match(daybook, /class="db-capsule" dir="ltr"/, 'the times read start – end inside the capsule');
  assert.match(daybook, /class="db-dur">\$\{rowMinutes\(r\) \? durationWords\(rowMinutes\(r\)\)/, 'the length is that period, in words');
  assert.doesNotMatch(daybook, /<span>من<\/span>|<span>إلى<\/span>/, 'no من / إلى labels above two separate fields');
  assert.match(dayCss, /\.db-note-list li \{[^}]*font-size: 16px/, 'a bullet line is the size of a single-line note');
  assert.match(dayCss, /\.db-note-box \{[^}]*font-size: 16px/, 'the note box matches the bullets');
  const entry = daybook.slice(daybook.indexOf('const logRowHtml'), daybook.indexOf('function gapHtml'));
  assert.match(entry, /class="db-more"[^>]*data-act="menu"/, 'the ⋮ sits at the row trailing edge');
  assert.match(entry, /data-act="del-log"/, 'delete lives inside the ⋮ menu');
  assert.match(entry, /\$\{noteHtml\(r, i\)\}/, 'the note comes under the line');
});

test('the title bar has no background, and the day strip is the one sticky strip', () => {
  const bar = dayCss.slice(dayCss.indexOf('.db-bar {'), dayCss.indexOf('.db-bar .btn'));
  assert.doesNotMatch(bar, /background/, 'no background behind the title');
  assert.match(dayCss, /\.db-days \{[^}]*position: sticky/, 'the day strip is the one sticky element');
  assert.match(dayCss, /\.db-days \{[^}]*top: 0/, 'it sticks at the very top, covering the week day header');
  assert.match(dayCss, /\.db-days \{[^}]*background: var\(--surface-bar\)/, 'and it is opaque, so two strips never show at once');
  assert.match(dayCss, /\.db-days \{[^}]*backdrop-filter: blur/, 'the bar is a blurred strip, not a card');
  assert.match(daybook, /<div class="db-bar">[\s\S]{0,200}<h3>قسم اليوم<\/h3>[\s\S]{0,200}data-act="share-day"/, 'title and share share the bar');
  assert.equal(daybook.split('class="db-days"').length - 1, 1, 'the days are drawn once');
  assert.doesNotMatch(daybook, /class="db-head"/, 'the old separate head is gone');
});

test('two periods that do not touch are separated by a gap line', () => {
  assert.match(daybook, /durationWords\(gap\)\} فاضية/, 'the gap is written in words');
  assert.match(dayCss, /\.db-gap::before, \.db-gap::after/, 'a dashed line on both sides of the words');
});

test('the total is small and in words, with the bar and its percentage under it', () => {
  assert.match(daybook, /class="db-sum"><span>المجموع:<\/span> <b>\$\{durationWords\(mins\)\}<\/b>/, 'the total is words, not digits');
  assert.match(daybook, /role="progressbar"[^>]*aria-valuemax="\$\{goal\}"/, 'the bar measures against the goal');
  assert.match(daybook, /class="db-goal-note">\$\{arNumber\(pct\)\}٪ من هدف/, 'the percentage is written under the bar');
  assert.match(dayCss, /\.db-goal i \{[^}]*background: var\(--moon\)/, 'the bar fills with the app gold');
  assert.match(dayCss, /\.db-sum \{[^}]*font-size: 13px/, 'the total stays small');
  assert.match(html, /id="goalHours"/, 'the goal is a setting');
});

test('the sessions tab writes every count in Arabic-Indic digits, like the rest of the page', () => {
  const sessions = daybook.slice(daybook.indexOf('const sessionHtml'), daybook.indexOf('function bodyHtml'));
  assert.doesNotMatch(sessions, /\$\{r\.m\}/, 'no latin session minutes');
  assert.doesNotMatch(sessions, /\$\{pend\.s\}|\$\{pend\.b\}/, 'no latin pending minutes');
  assert.doesNotMatch(sessions, /\$\{stats\.done\}|\$\{stats\.total\}/, 'no latin session counts');
  assert.match(sessions, /sessionWords\(stats\.total\)/, 'the count follows the Arabic plural rule');
  assert.match(sessions, /\$\{arNumber\(m\)\}<\/button>/, 'the ready-made durations are Arabic digits');
});

test('deleting a period offers an undo bar', () => {
  assert.match(daybook, /className = 'db-toast'/);
  assert.match(daybook, /MESSAGES\.UNDO/);
  assert.match(dayCss, /\.db-toast \{[^}]*position: fixed/, 'the bar floats above the page');
});

test('a note is a bullet list that folds after three lines', () => {
  assert.match(daybook, /NOTE_PREVIEW = 3/);
  assert.match(daybook, /عرض المزيد/);
  assert.match(dayCss, /\.db-note-list li::before \{ content: "•"/, 'every line gets a bullet');
  assert.match(dayCss, /\.db-note-list li:only-child::before \{ content: none/, 'a one-line note stays plain, as in the mockup');
});

test('the goal bar sits under both totals, as the approved mockup shows', () => {
  const log = daybook.slice(daybook.indexOf('const logHtml'), daybook.indexOf('// A session is a free-standing circle'));
  const sessions = daybook.slice(daybook.indexOf('const sessionsHtml'), daybook.indexOf('function bodyHtml'));
  assert.match(sessions, /goalHtml\(stats\.minutes\)/, 'the sessions footer carries the goal');
  assert.match(log, /goalHtml\(mins\)/, 'the time log carries it too, under its own total');
  assert.match(log, /db-sum/, 'the time log still shows its own total in words');
  const foot = log.slice(log.indexOf('db-foot'), log.indexOf('goalHtml'));
  assert.ok(foot.indexOf('db-sum') > -1, 'the bar comes after the total row');
});

test('the bullet markers stay visible while typing a note', () => {
  assert.match(dayCss, /\.db-note-box \{[^}]*background-image: radial-gradient/, 'a dot per line inside the box');
  assert.match(dayCss, /\.db-note-box \{[^}]*background-size: 6px 25\.6px/, 'the dots follow the line rhythm');
  assert.match(daybook, /placeholder="أضف ملاحظة…"/, 'an empty box shows the placeholder, not a stray dot');
});

test('the selected type tab gets a gold fill as well as its border', () => {
  assert.match(dayCss, /\.daybook \.seg \.day-chip\[aria-pressed="true"\] \{ background: var\(--moon-fill\)/, 'a light gold fill');
});

test('daybook type sizes step up on wider screens', () => {
  const wide = dayCss.slice(dayCss.indexOf('@media (min-width: 560px)'));
  assert.match(wide, /\.daybook h3 \{ font-size: 20px; \}/, 'heading grows on wide screens');
  assert.match(dayCss.slice(0, dayCss.indexOf('@media (min-width: 560px)')), /\.daybook h3 \{[^}]*18px/, 'heading is smaller on phones');
});

test('a break can be added right after a break: the break line is always the last row once the list has items', () => {
  assert.match(daybook, /last && day\.w\.length \? ghostBreakHtml\(full\)/);
  assert.doesNotMatch(daybook, /k === 'b'\) return;/, 'no rule that stops a break after a break');
});

test('the notes box and the time-log fields each keep their own complete rules', () => {
  assert.match(dayCss, /\.db-notes \{[^}]*border: 1px solid var\(--rule\)[^}]*background: var\(--wash\)/, 'the notes box keeps its border and background');
  assert.match(dayCss, /\.db-capsule \{[^}]*border: 1px solid var\(--rule\)[^}]*background: var\(--wash\)/, 'the time capsule keeps its border and background');
  assert.doesNotMatch(dayCss, /\.db-notes\s*,|,\s*\.db-notes/, 'the notes box shares no selector with another part');
});

test('session arrows step by five minutes, break arrows by one minute', () => {
  assert.equal(SESSION_STEP_MIN, 5);
  assert.equal(BREAK_STEP_MIN, 1);
  assert.match(daybook, /const STEP = \{ s: SESSION_STEP_MIN, b: BREAK_STEP_MIN \}/);
  assert.match(daybook, /pend\[kind\] \+ delta \* STEP\[kind\]/, 'the step applies per kind');
});

test('the break arrows sit on the left of the ghost break pill', () => {
  const ghost = daybook.slice(daybook.indexOf('const ghostBreakHtml'), daybook.indexOf('const pickerHtml'));
  assert.ok(ghost.indexOf('db-brk-t') < ghost.indexOf("arrowsHtml('b')"), 'the pill comes first, so its arrows fall to its left');
});
