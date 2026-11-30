// The per-day section's markup and styles keep the shape the owner asked for:
// the section sits above the week rhythm, sessions are circles holding their minutes,
// a break is a plain line, and the time-log time fields take about a third of the width.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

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

test('a break is a line with its text in the middle, not a pill', () => {
  assert.match(dayCss, /\.db-brk::before, \.db-brk::after \{ content: "";/, 'line on both sides of the break text');
  assert.doesNotMatch(dayCss, /\.db-brk \{[^}]*dashed/, 'no dashed pill border');
});

test('time-log time fields take about a third of the width, and add buttons are compact', () => {
  assert.match(dayCss, /\.db-log label \{[^}]*calc\(\(100% - 2 \* var\(--space-sm\)\) \/ 3\)/, 'time field is a third of the row');
  assert.match(dayCss, /\.btn\.compact \{/, 'compact button style exists');
  for (const act of ['add-s', 'add-b', 'add-log']) {
    const i = daybook.indexOf(`data-act="${act}"`);
    assert.ok(daybook.slice(Math.max(0, i - 80), i).includes('compact'), `${act} uses the compact button`);
  }
});

test('daybook type sizes step up on wider screens', () => {
  const wide = dayCss.slice(dayCss.indexOf('@media (min-width: 560px)'));
  assert.match(wide, /\.daybook h3 \{ font-size: 20px; \}/, 'heading grows on wide screens');
  assert.match(dayCss.slice(0, dayCss.indexOf('@media (min-width: 560px)')), /\.daybook h3 \{[^}]*18px/, 'heading is smaller on phones');
});
