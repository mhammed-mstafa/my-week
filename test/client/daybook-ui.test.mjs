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
  assert.match(daybook, /<b>\$\{r\.m\}<\/b><small>دقيقة<\/small>/, 'minutes stay visible inside the session');
  const sessionButton = daybook.slice(daybook.indexOf('db-sess'), daybook.indexOf('breakHtml'));
  assert.doesNotMatch(sessionButton, /ph-check/, 'no check icon that grows the session or hides its minutes');
  assert.match(dayCss, /\.db-s \{[^}]*border-radius: 50%/, 'sessions are circles');
  assert.match(dayCss, /\.db-s\.done \{[^}]*background: var\(--moon\)/, 'done is a colour change');
});

test('a break is a line with a mug and its minutes, below its group, with no word label', () => {
  assert.match(dayCss, /\.db-brk::before, \.db-brk::after \{ content: "";/, 'line on both sides of the break');
  const brk = daybook.slice(daybook.indexOf('const breakHtml'), daybook.indexOf('const arrowsHtml'));
  assert.match(brk, /ph-coffee/, 'a mug stands for the break');
  assert.match(brk, /<b>\$\{r\.m\}<\/b>/, 'minutes stay visible');
  assert.doesNotMatch(brk, />\s*استراحة\s/, 'the word is not printed on the break');
});

test('groups are panels, the next-session ring lives in the last group, and presets open under it', () => {
  assert.match(dayCss, /\.db-set \{[^}]*border: 1px solid/, 'a group of sessions is one panel');
  assert.match(daybook, /PRESETS = \{ s: \[15, 25, 45, 60, 90\], b: \[5, 10, 15, 20\] \}/);
  assert.match(daybook, /data-act="pick"/, 'tapping the minutes opens the presets');
  assert.match(daybook, /data-act="up"[\s\S]*data-act="down"/, 'arrows change the minutes');
  assert.match(daybook, /if \(!endsWithSet\) segs\.push\(\{ type: 'set', items: \[\] \}\)/, 'after a break a new group starts below it');
});

test('time-log time fields take about a third of the width, and the add-row button is compact', () => {
  assert.match(dayCss, /\.db-log label \{[^}]*calc\(\(100% - 2 \* var\(--space-sm\)\) \/ 3\)/, 'time field is a third of the row');
  assert.match(dayCss, /\.btn\.compact \{/, 'compact button style exists');
  const i = daybook.indexOf('data-act="add-log"');
  assert.ok(daybook.slice(Math.max(0, i - 80), i).includes('compact'), 'add-log uses the compact button');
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
  assert.match(dayCss, /\.db-log input \{[^}]*border: 1px solid var\(--rule\)[^}]*background: var\(--wash\)/, 'the log inputs keep their border and background');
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
