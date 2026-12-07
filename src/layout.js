import { classCardsId } from './course.js';

export const COLUMNS = 12;
export const ROW_HEIGHT = 56;
export const GAP = 14;

export const PANELS = {
  pdf: { title: 'Documento', subtitle: 'Revolución industrial.pdf', minWidth: 4, minHeight: 3 },
  notes: { title: 'Apuntes', subtitle: 'Clase actual', minWidth: 3, minHeight: 3 },
  cards: { title: 'Tarjetas', subtitle: 'Repaso de la clase', minWidth: 3, minHeight: 3 },
};

export function defaultLayout() {
  return [
    { id: 'pdf', x: 0, y: 0, w: 7, h: 7, status: 'open' },
    { id: 'notes', x: 7, y: 0, w: 5, h: 4, status: 'open' },
    { id: 'cards', x: 7, y: 4, w: 5, h: 3, status: 'open' },
  ];
}

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const minimum = (id) => PANELS[id] ?? { minWidth: 3, minHeight: 3 };
const bottom = (panel) => panel.y + panel.h;
const right = (panel) => panel.x + panel.w;

function overlaps(a, b) {
  return a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
}

function fitWidth(panel, columns) {
  if (columns === 4) return { ...panel, w: columns, x: 0 };
  const minWidth = Math.min(minimum(panel.id).minWidth, columns);
  const w = clamp(panel.w, minWidth, columns);
  return { ...panel, w, x: clamp(panel.x, 0, columns - w) };
}

function closestVacancy(panel, occupied, columns) {
  const preferred = fitWidth(panel, columns);
  if (!occupied.some((other) => overlaps(preferred, other))) return preferred;

  const lastRow = Math.max(preferred.y, ...occupied.map(bottom));
  let distance = Infinity;
  let best = preferred;
  for (let y = 0; y <= lastRow; y += 1) {
    for (let x = 0; x <= columns - preferred.w; x += 1) {
      const score = Math.abs(preferred.y - y) * 2 + Math.abs(preferred.x - x);
      if (score >= distance) continue;
      const candidate = { ...preferred, x, y };
      if (occupied.some((other) => overlaps(candidate, other))) continue;
      best = candidate;
      distance = score;
    }
  }
  return best;
}

export function columnsForWidth(width) {
  if (width >= 780) return COLUMNS;
  return width >= 550 ? 8 : 4;
}

export function fitLayout(layout, columns) {
  const occupied = [];
  return layout.map((panel) => {
    if (panel.status !== 'open') return panel;
    const fitted = closestVacancy(panel, occupied, columns);
    occupied.push(fitted);
    return fitted;
  });
}

export function movePanel(layout, id, dx, dy, columns) {
  const panel = layout.find((item) => item.id === id && item.status === 'open');
  if (!panel) return layout;

  const lastRow = Math.max(...layout.filter((item) => item.status === 'open').map(bottom));
  const target = {
    ...panel,
    x: clamp(panel.x + dx, 0, columns - panel.w),
    y: clamp(panel.y + dy, 0, lastRow),
  };
  if (target.x === panel.x && target.y === panel.y) return layout;

  const occupied = [
    target,
    ...layout.filter((item) => item.status === 'open' && item.id !== id && !overlaps(item, target)),
  ];
  return layout.map((item) => {
    if (item.id === id) return target;
    if (item.status !== 'open' || !overlaps(item, target)) return item;
    const moved = closestVacancy(item, occupied, columns);
    occupied.push(moved);
    return moved;
  });
}

function remainingSpace(panel, target, columns) {
  // Any rectangle inside this panel that avoids the enlarged panel lies in one of these strips.
  const left = { ...panel, w: target.x - panel.x };
  const top = { ...panel, h: target.y - panel.y };
  const rightStrip = { ...panel, x: right(target), w: right(panel) - right(target) };
  const bottomStrip = { ...panel, y: bottom(target), h: bottom(panel) - bottom(target) };
  const { minWidth, minHeight } = minimum(panel.id);

  return [left, top, rightStrip, bottomStrip]
    .filter(({ w, h }) => w >= Math.min(minWidth, columns) && h >= minHeight)
    .sort((a, b) => b.w * b.h - a.w * a.h)[0];
}

export function resizePanel(layout, id, dx, dy, columns, edge = 'se') {
  const panel = layout.find((item) => item.id === id && item.status === 'open');
  if (!panel) return layout;

  const { minWidth, minHeight } = minimum(id);
  const minimumWidth = columns === 4 ? columns : Math.min(minWidth, columns);
  const fromLeft = edge.endsWith('w');
  const fromTop = edge.startsWith('n');
  const x = fromLeft ? clamp(panel.x + dx, Math.max(0, right(panel) - columns), right(panel) - minimumWidth) : panel.x;
  const y = fromTop ? clamp(panel.y + dy, Math.max(0, bottom(panel) - 18), bottom(panel) - minHeight) : panel.y;
  const target = {
    ...panel,
    x, y,
    w: fromLeft ? right(panel) - x : edge.endsWith('e') ? clamp(panel.w + dx, minimumWidth, columns - panel.x) : panel.w,
    h: fromTop ? bottom(panel) - y : edge.startsWith('s') ? clamp(panel.h + dy, minHeight, 18) : panel.h,
  };
  if (target.w === panel.w && target.h === panel.h) return layout;

  return layout.map((item) => {
    if (item.id === id) return target;
    if (item.status !== 'open' || !overlaps(item, target)) return item;
    return remainingSpace(item, target, columns) ?? { ...item, status: 'minimized' };
  });
}

export function setPanelStatus(layout, id, status, columns) {
  const panel = layout.find((item) => item.id === id);
  if (!panel || panel.status === status) return layout;

  const updated = { ...panel, status };
  const placed = status === 'open'
    ? closestVacancy(updated, layout.filter((item) => item.status === 'open'), columns)
    : updated;
  return layout.map((item) => item.id === id ? placed : item);
}

export function addPanel(layout, id, columns) {
  if (layout.some((panel) => panel.id === id)) return setPanelStatus(layout, id, 'open', columns);
  const open = layout.filter((panel) => panel.status === 'open');
  const height = open.length ? 4 : 6;
  const width = open.length ? 5 : Math.min(columns, 8);
  return [...layout, closestVacancy({ id, status: 'open', x: 0, y: 0, w: width, h: height }, open, columns)];
}

export function startingPanels(lesson) {
  const note = lesson.items.find((item) => item.type === 'note');
  const card = lesson.items.some((item) => item.type === 'card');
  const main = lesson.items.find((item) => item.mime === 'application/pdf' && item.available)
    ?? lesson.items.find((item) => item.type === 'summary') ?? { id: `class:${lesson.id}` };
  return [
    { id: main.id, x: 0, y: 0, w: note || card ? 7 : 12, h: 7, status: 'open' },
    ...(note ? [{ id: note.id, x: 7, y: 0, w: 5, h: card ? 4 : 7, status: 'open' }] : []),
    ...(card ? [{ id: classCardsId(lesson.id), x: 7, y: note ? 4 : 0, w: 5, h: note ? 3 : 7, status: 'open' }] : []),
  ];
}

export function isSavedLayout(value) {
  return Array.isArray(value)
    && value.length === Object.keys(PANELS).length
    && new Set(value.map((item) => item?.id)).size === value.length
    && value.every((item) => item && Object.hasOwn(PANELS, item.id)
      && ['open', 'minimized', 'closed'].includes(item.status)
      && [item.x, item.y, item.w, item.h].every(Number.isInteger)
      && item.x >= 0 && item.y >= 0 && item.y <= 1000
      && item.w >= 1 && right(item) <= COLUMNS
      && item.h >= PANELS[item.id].minHeight && item.h <= 18);
}
