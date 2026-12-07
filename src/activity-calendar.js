const shiftDay = (date, shift) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift);
const weekday = (date) => (date.getDay() + 6) % 7;
const localKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

export function activityCalendar(events, today = new Date()) {
  const grouped = new Map();
  for (const event of events) {
    const key = localKey(new Date(event.at));
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(event);
  }

  const first = shiftDay(today, -364);
  const leading = weekday(first);
  const days = Array.from({ length: 365 }, (_, index) => {
    const date = shiftDay(first, index);
    const key = localKey(date);
    const records = grouped.get(key) ?? [];
    const count = records.length;
    const level = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 7 ? 3 : 4;
    const cell = index + leading;
    return { key, date, records, level, column: Math.floor(cell / 7), row: cell % 7 };
  });
  const months = days.filter(({ date }, index) => index === 0 || date.getDate() === 1);
  if (months[1].column - months[0].column < 3) months.shift();
  return { days, months, weeks: days.at(-1).column + 1 };
}
