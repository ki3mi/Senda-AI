import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  columnsForWidth, defaultLayout, fitLayout, isSavedLayout, movePanel, resizePanel, setPanelStatus,
} from '../src/layout.js';

function assertNoOverlaps(layout, columns) {
  const cells = new Set();
  for (const { id, x, y, w, h, status } of layout) {
    if (status !== 'open') continue;
    assert.ok(x >= 0 && x + w <= columns, `${id} fits within the grid`);
    for (let row = y; row < y + h; row += 1) {
      for (let column = x; column < x + w; column += 1) {
        const cell = `${row}:${column}`;
        assert.ok(!cells.has(cell), `${id} overlaps another panel at ${cell}`);
        cells.add(cell);
      }
    }
  }
}

test('moving a panel displaces all collisions while keeping the confirmed positions intact', () => {
  const confirmed = defaultLayout();
  const preview = movePanel(confirmed, 'pdf', 5, 0, 12);

  assert.equal(preview[0].x, 5);
  assert.notDeepEqual(preview[1], confirmed[1]);
  assert.notDeepEqual(preview[2], confirmed[2]);
  assert.equal(confirmed[0].x, 0);
  assertNoOverlaps(preview, 12);
});

test('resizing reduces neighbors until their minimum and then parks them', () => {
  const confirmed = defaultLayout();
  const reduced = resizePanel(confirmed, 'pdf', 2, 0, 12);
  assert.deepEqual(reduced.map(({ w }) => w), [9, 3, 3]);
  assertNoOverlaps(reduced, 12);

  const parked = resizePanel(confirmed, 'pdf', 3, 0, 12);
  assert.deepEqual(parked.map(({ status }) => status), ['open', 'minimized', 'minimized']);
  assert.equal(confirmed[2].status, 'open');
});

test('each resize corner leaves the opposite corner anchored', () => {
  const layout = [{ id: 'notes', x: 4, y: 5, w: 4, h: 4, status: 'open' }];
  const geometry = (corner, dx, dy) => {
    const [{ x, y, w, h }] = resizePanel(layout, 'notes', dx, dy, 12, corner);
    return [x, y, w, h];
  };
  assert.deepEqual(geometry('nw', -1, -1), [3, 4, 5, 5]);
  assert.deepEqual(geometry('ne', 1, -1), [4, 4, 5, 5]);
  assert.deepEqual(geometry('sw', -1, 1), [3, 5, 5, 5]);
  assert.deepEqual(geometry('se', 1, 1), [4, 5, 5, 5]);
  assert.deepEqual(geometry('nw', -20, -20), [0, 0, 8, 9]);
  assert.deepEqual(geometry('nw', 20, 20), [5, 6, 3, 3]);
});

test('expanding toward the upper left still minimizes a neighbor that cannot fit', () => {
  const layout = [
    { id: 'notes', x: 4, y: 4, w: 5, h: 4, status: 'open' },
    { id: 'cards', x: 0, y: 3, w: 4, h: 5, status: 'open' },
  ];
  const resized = resizePanel(layout, 'notes', -2, -1, 12, 'nw');
  assert.equal(resized[1].status, 'minimized');
  assertNoOverlaps(resized, 12);
});

test('each edge resizes only its axis and keeps the opposite edge anchored', () => {
  const layout = [{ id: 'notes', x: 4, y: 5, w: 4, h: 4, status: 'open' }];
  const geometry = (edge) => {
    const [{ x, y, w, h }] = resizePanel(layout, 'notes', 1, 1, 12, edge);
    return [x, y, w, h];
  };
  assert.deepEqual(geometry('w'), [5, 5, 3, 4]);
  assert.deepEqual(geometry('e'), [4, 5, 5, 4]);
  assert.deepEqual(geometry('n'), [4, 6, 4, 3]);
  assert.deepEqual(geometry('s'), [4, 5, 4, 5]);
  assert.equal(resizePanel(layout, 'notes', 0, 2, 12, 'w'), layout);
  assert.equal(resizePanel(layout, 'notes', 2, 0, 12, 'n'), layout);
});

test('releasing space leaves previously minimized panels in the dock until selected', () => {
  const parked = resizePanel(defaultLayout(), 'pdf', 3, 0, 12);
  const reduced = resizePanel(parked, 'pdf', -3, 0, 12);
  assert.equal(reduced[0].w, 7);
  assert.equal(reduced[2].status, 'minimized');

  const restored = setPanelStatus(reduced, 'cards', 'open', 12);
  assert.deepEqual(restored[2], defaultLayout()[2]);
  assert.equal(restored[1].status, 'minimized');
  assertNoOverlaps(restored, 12);
});

test('reducing the viewport stacks panels without overwriting the wide layout', () => {
  const confirmed = defaultLayout();
  const narrow = fitLayout(confirmed, columnsForWidth(380));
  assert.equal(narrow.filter(({ status }) => status === 'open').length, 3);
  assert.ok(narrow.every(({ x, w }) => x === 0 && w === 4));
  assertNoOverlaps(narrow, 4);
  assert.deepEqual(fitLayout(confirmed, 12), confirmed);
});

test('rejects malformed saved layouts and accepts previously minimized panels', () => {
  const layout = defaultLayout();
  assert.equal(isSavedLayout([layout[0], layout[1], layout[1]]), false);
  assert.equal(isSavedLayout([{ ...layout[0], w: 99 }, ...layout.slice(1)]), false);
  assert.equal(isSavedLayout(resizePanel(layout, 'pdf', 3, 0, 12)), true);
});
