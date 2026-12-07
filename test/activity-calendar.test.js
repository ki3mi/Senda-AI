import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityCalendar } from '../src/activity-calendar.js';

test('organiza 365 días locales y conserva las marcas, desmarcas y subtemas del día correcto', () => {
  const today = new Date(2026, 11, 7, 22);
  const events = [
    { at: new Date(2026, 11, 7, 0, 1).toISOString(), completed: true },
    { at: new Date(2026, 11, 7, 23, 59).toISOString(), subtopicId: 'uno', completed: false },
    { at: new Date(2026, 11, 6, 23, 59).toISOString(), completed: false },
    { at: new Date(2026, 11, 8, 0, 1).toISOString(), completed: true },
  ];
  const { days, weeks } = activityCalendar(events, today);
  assert.equal(days.length, 365);
  assert.equal(weeks, 53);
  assert.equal(days.at(-1).row, 0);
  assert.equal(days.at(-2).row, 6);
  assert.deepEqual(days.at(-1).records, events.slice(0, 2));
  assert.equal(days.at(-1).level, 2);
  assert.deepEqual(days.at(-2).records, [events[2]]);
  assert.equal(days.at(-3).level, 0);
});
