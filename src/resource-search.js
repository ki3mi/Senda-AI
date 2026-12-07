import { TYPES } from './course.js';

export const resultSections = {
  class: 'Clases', attachment: 'Archivos', note: 'Apuntes', summary: 'Resúmenes', card: 'Tarjetas',
  concept: 'Conceptos clave', activity: 'Actividades', evaluation: 'Evaluaciones', project: 'Proyectos', link: 'Enlaces',
};

const searchable = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
export const searchScope = (group) => group.id === null ? 'general' : `lesson:${group.id}`;

export function searchResources(groups, { query = '', type = 'all', scope = 'all' } = {}) {
  const words = searchable(query).trim().split(/\s+/u).filter(Boolean);
  const results = new Map();
  for (const group of groups) {
    if (scope !== 'all' && scope !== searchScope(group)) continue;
    for (const item of group.items) {
      if (type !== 'all' && item.type !== type) continue;
      const text = searchable([item.title, item.body, item.answer, item.file?.name, item.url, group.title, TYPES[item.type],
        ...(item.cards ?? []).flatMap(({ title, body, answer }) => [title, body, answer]),
      ].filter(Boolean).join(' '));
      if (!words.every((word) => text.includes(word))) continue;
      if (!results.has(item.type)) results.set(item.type, []);
      results.get(item.type).push({ item, source: group.title });
    }
  }
  return Object.keys(resultSections).flatMap((type) => results.has(type) ? [{ type, title: resultSections[type], items: results.get(type) }] : []);
}
