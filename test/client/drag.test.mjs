// Where a dragged row lands: the anchors the grid offers, and which one a finger at a given height picks.
// The geometry below is a 390px-wide phone page: a period header is ~28px tall and a row ~110px, with a ~16px
// gap between a group's last row and the next header.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropAnchors, dropTarget } from '../../public/js/week.js';

// sobh: two rows, then maghrib with no rows at all, then isha with one row.
const grid = () => ([
  { period: 'sobh', top: 0, rows: [50, 150], bottom: 200 },
  { period: 'maghrib', top: 216, rows: [], bottom: 244 },
  { period: 'isha', top: 260, rows: [310], bottom: 360 },
]);

test('every group offers its start, a place before each row, and its end', () => {
  const a = dropAnchors(grid());
  assert.deepEqual(a.map(x => [x.y, x.period, x.to]), [
    [0, 'sobh', 0], [50, 'sobh', 0], [150, 'sobh', 1], [200, 'sobh', 2],
    [216, 'maghrib', 2], [244, 'maghrib', 2],
    [260, 'isha', 2], [310, 'isha', 2], [360, 'isha', 3],
  ]);
  assert.deepEqual(a.filter(x => x.row >= 0).map(x => [x.group, x.row]), [[0, 0], [0, 1], [2, 0]]);
  assert.deepEqual(a.filter(x => x.end).map(x => x.period), ['sobh', 'maghrib', 'isha']);
});

test('an empty period is a target: its header takes the row', () => {
  const hit = dropTarget(grid(), 230);
  assert.equal(hit.period, 'maghrib');
  assert.equal(hit.to, 2); // after the two sobh rows, before isha's row
  assert.equal(dropTarget(grid(), 218).period, 'maghrib'); // just under its header line
  assert.equal(dropTarget(grid(), 242).period, 'maghrib'); // at its foot
});

test('the gap above a group belongs to the group above it, the header to the group itself', () => {
  assert.deepEqual(pick(dropTarget(grid(), 205)), ['sobh', 2, 'end']); // gap under sobh's last row
  assert.deepEqual(pick(dropTarget(grid(), 216)), ['maghrib', 2, 'start']); // the header itself
  assert.deepEqual(pick(dropTarget(grid(), 252)), ['isha', 2, 'start']); // gap above isha's header
});

test('the top and the bottom of the list are places too', () => {
  assert.deepEqual(pick(dropTarget(grid(), -80)), ['sobh', 0, 'start']);
  assert.deepEqual(pick(dropTarget(grid(), 900)), ['isha', 3, 'end']);
});

test('between two rows of one group the line goes before the nearer one', () => {
  assert.deepEqual(pick(dropTarget(grid(), 40)), ['sobh', 0, 'row']);
  assert.deepEqual(pick(dropTarget(grid(), 120)), ['sobh', 1, 'row']); // past the first row's middle
  assert.deepEqual(pick(dropTarget(grid(), 100)), ['sobh', 1, 'row']); // a tie goes to the later place
});

test('a grid with a single row still has every group to drop into', () => {
  const one = [
    { period: 'sobh', top: 0, rows: [], bottom: 28 },
    { period: 'dhuhr', top: 44, rows: [100], bottom: 150 },
    { period: 'asr', top: 166, rows: [], bottom: 194 },
  ];
  assert.equal(dropTarget(one, 10).period, 'sobh');
  assert.equal(dropTarget(one, 120).period, 'dhuhr');
  assert.equal(dropTarget(one, 180).period, 'asr');
});

test('every height on the page has a place, so the line is never missing', () => {
  const periods = new Set(['sobh', 'dhuhr', 'asr', 'maghrib', 'isha']);
  const g = grid();
  for (let y = -200; y <= 900; y += 3) {
    const hit = dropTarget(g, y);
    assert.ok(hit, `no place at y=${y}`);
    assert.ok(periods.has(hit.period), `bad period at y=${y}: ${hit.period}`);
    assert.ok(hit.to >= 0 && hit.to <= 3, `bad index at y=${y}: ${hit.to}`);
  }
});

test('dropping where the row already is changes nothing', () => {
  // the anchor says the same index and the same period the row already has: the grid treats that as no move
  const hit = dropTarget(grid(), 150);
  assert.equal(hit.to, 1);
  assert.equal(hit.period, 'sobh');
});

function pick(hit) {
  return [hit.period, hit.to, hit.row >= 0 ? 'row' : hit.end ? 'end' : 'start'];
}
