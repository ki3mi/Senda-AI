import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchResources } from '../src/resource-search.js';

const groups = [
  { id: null, title: 'Material general', items: [{ id: 'archivo', type: 'attachment', title: 'Guía', file: { name: 'Medición.txt' } }] },
  { id: 'estabilidad', title: 'Mecánica y movimiento', items: [{ id: 'resumen-mecanica', type: 'summary', title: 'Resumen', body: 'El chasis sostiene las piezas.' }] },
  { id: 'programa', title: 'Programación', items: [{ id: 'resumen-programa', type: 'summary', title: 'Resumen', body: 'Leer entradas y decidir.' }] },
];

test('busca todos los términos sin distinguir tildes y conserva las secciones por tipo', () => {
  assert.deepEqual(searchResources(groups, { query: 'mecanica CHASIS' }), [{ type: 'summary', title: 'Resúmenes', items: [{ item: groups[1].items[0], source: groups[1].title }] }]);
  assert.deepEqual(searchResources(groups, { query: 'medicion' }).map(({ type }) => type), ['attachment']);
});

test('combina los filtros de origen y tipo sin confundir material general con una clase', () => {
  assert.deepEqual(searchResources(groups, { type: 'summary', scope: 'lesson:programa' })[0].items.map(({ item }) => item.id), ['resumen-programa']);
  assert.deepEqual(searchResources(groups, { type: 'summary', scope: 'general' }), []);
});
