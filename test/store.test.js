import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import storeModule from '../electron/store.cjs';
import transfer from '../electron/transfer.cjs';
import { COURSE_FORMAT, courseGroups, courseOutline, normalizeCourse } from '../src/course.js';
import { defaultAnimations, paletteId, palettes } from '../src/preferences.js';
import { startingPanels } from '../src/layout.js';
import { searchResources } from '../src/resource-search.js';

const { CourseStore } = storeModule;

function temporary(t) {
  const root = path.resolve(os.tmpdir());
  const directory = fs.mkdtempSync(path.join(root, 'education-test-'));
  const opened = new Set();
  t.after(() => {
    for (const store of opened) store.close();
    const resolved = fs.realpathSync(directory);
    if (path.dirname(resolved).toLowerCase() !== fs.realpathSync(root).toLowerCase() || !path.basename(resolved).startsWith('education-test-')) throw new Error('Ubicación de prueba inesperada.');
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return {
    directory,
    open(name = '', seed) {
      const store = new CourseStore(path.join(directory, name), seed);
      opened.add(store);
      return store;
    },
    close(store) { store.close(); opened.delete(store); },
  };
}

function example() {
  return { format: COURSE_FORMAT, version: 1, id: 'curso', title: 'Sensores', description: '', lessons: [
    { id: 'distancia', title: 'Distancia', items: [{ id: 'resumen', type: 'summary', title: 'Resumen de distancia', body: 'Usa centímetros.' }] },
    { id: 'luz', title: 'Luz', items: [] },
  ], items: [] };
}

test('permite guardar cada paleta y conserva la compatibilidad con estilos anteriores', (t) => {
  const fixture = temporary(t);
  const store = fixture.open();
  for (const { id } of palettes) {
    assert.equal(store.settings({ theme: 'oscuro', style: id }).settings.style, id);
  }
  assert.equal(paletteId('oceano'), 'tokyo-night');
  store.settings({ theme: 'automatico', style: 'dracula' });
  fixture.close(store);
  assert.deepEqual(fixture.open().snapshot().settings, { theme: 'automatico', style: 'dracula', animations: defaultAnimations });
});

test('agrupa tarjetas por clase y recupera paneles guardados de tarjetas individuales', (t) => {
  const store = temporary(t).open();
  const course = example();
  course.lessons[0].items.push(...Array.from({ length: 5 }, (_, index) => ({
    id: `tarjeta-${index}`, type: 'card', title: `Pregunta ${index}`, answer: `Respuesta ${index}`,
  })));
  store.importCourse(course);
  const groups = courseGroups(store.getCourse('curso'));
  const matches = searchResources(groups, { type: 'card', query: 'respuesta 4' });
  assert.equal(matches[0].items.length, 1);
  assert.equal(matches[0].items[0].item.cards.length, 5);
  const id = 'cards:distancia';
  assert.ok(startingPanels(course.lessons[0]).some((panel) => panel.id === id));
  const closed = { id: 'tarjeta-0', x: 0, y: 0, w: 5, h: 3, status: 'closed' };
  const open = { ...closed, id: 'tarjeta-1', y: 4, status: 'open' };
  store.setLayout('curso', 'distancia', [closed, open]);
  assert.deepEqual(store.savedLayout('curso', 'distancia'), [{ ...open, id }]);
  const progress = store.exportProgress('curso');
  assert.equal(progress.lessons[0].layout[0].id, id);
  progress.lessons[0].layout = [{ ...closed, title: 'Pregunta 0' }, { ...open, title: 'Pregunta 1' }];
  assert.deepEqual(store.importProgress(progress).skippedPanels, []);
  assert.deepEqual(store.savedLayout('curso', 'distancia'), [{ ...open, id }]);
});

test('los cursos JSON generan identificadores y detectan referencias inválidas antes de escribir', (t) => {
  const store = temporary(t).open();
  const generated = normalizeCourse({ format: COURSE_FORMAT, version: 1, title: 'Un curso', lessons: [{ title: 'Una clase', description: 'Breve' }] });
  assert.notEqual(generated.id, generated.lessons[0].id);
  assert.equal(generated.lessons[0].items.length, 0);
  assert.throws(() => store.importCourse({ ...example(), lessons: [{ id: 'curso', title: 'Duplicado' }] }), /más de una vez/u);
  assert.throws(() => store.importCourse({ ...example(), items: [{ title: 'URL', type: 'link', url: 'file:///archivo' }] }), /URL válida/u);
  assert.equal(store.snapshot().courses.length, 0);
});

test('el paquete recupera las copias locales y el JSON funciona por sí solo', async (t) => {
  const workspace = temporary(t);
  const { directory } = workspace;
  const source = workspace.open('source');
  const target = workspace.open('target');
  source.importCourse(example());
  const file = path.join(directory, 'Guía de medición.md');
  fs.writeFileSync(file, '# Distancia\n\nMide en centímetros.');
  source.attach({ courseId: 'curso', lessonId: 'distancia' }, [file]);
  fs.unlinkSync(file);

  const raw = source.getCourse('curso');
  const json = path.join(directory, 'curso.json');
  const zip = path.join(directory, 'curso.zip');
  await transfer.writeJson(json, courseOutline(raw));
  await transfer.writePackage(zip, raw, source.archiveFiles(raw));

  const { courseId: outlineId } = target.importOutline(await transfer.readJson(json));
  assert.notEqual(outlineId, raw.id);
  assert.deepEqual(target.getCourse(outlineId).lessons[0].items, []);
  assert.deepEqual(await transfer.openPackage(target, zip), { courseId: 'curso', existed: false, files: 2 });
  const imported = target.snapshot().courses.find((course) => course.id === 'curso');
  assert.equal(imported.lessons[0].items[0].body, 'Usa centímetros.');
  const copied = imported.lessons[0].items.at(-1);
  assert.equal(copied.available, true);
  assert.equal(fs.readFileSync(target.asset(copied.assetKey).path, 'utf8'), '# Distancia\n\nMide en centímetros.');
  assert.equal(target.completed('curso').length, 0);
});

test('el JSON de estructura rechaza contenido y los elementos se guardan como Markdown referenciado', (t) => {
  const workspace = temporary(t);
  const store = workspace.open();
  assert.throws(() => store.importOutline({ title: 'Sensores', lessons: [{ title: 'Medición', description: '', items: [] }] }), /mediante ZIP/u);
  const outline = { title: 'Sensores', lessons: [{ title: 'Medición', description: 'Descripción breve' }] };
  const { courseId } = store.importOutline(outline);
  const lessonId = store.getCourse(courseId).lessons[0].id;
  assert.deepEqual(courseOutline(store.getCourse(courseId)), outline);
  store.saveItem({ courseId, lessonId, item: { type: 'note', title: 'Notas', body: '# Medición\n\n**Unidades**' } });
  store.saveItem({ courseId, lessonId, item: { type: 'card', title: 'Tarjeta', body: '¿Qué unidad?', answer: '**cm**' } });
  store.saveItem({ courseId, item: { type: 'link', title: 'Material', url: 'https://example.org/material', body: 'Guía' } });
  const course = store.getCourse(courseId);
  const entries = store.archiveFiles(course);
  const note = entries.find(({ id }) => id === course.lessons[0].items[0].id);
  assert.equal(path.extname(note.path), '.md');
  assert.ok(note.path.startsWith(`${store.courseFolder(courseId)}${path.sep}clases${path.sep}`));
  assert.equal(fs.readFileSync(note.path, 'utf8'), '# Medición\n\n**Unidades**');
  const persisted = JSON.parse(store.db.prepare('SELECT body FROM courses WHERE id=?').get(courseId).body);
  for (const item of [...persisted.items, ...persisted.lessons[0].items]) {
    assert.ok(!Object.hasOwn(item, 'body') && !Object.hasOwn(item, 'answer') && !Object.hasOwn(item, 'url'));
  }
  store.saveNote({ courseId, itemId: note.id, body: '## Editado' });
  assert.equal(fs.readFileSync(note.path, 'utf8'), '## Editado');
  assert.equal(store.getCourse(courseId).lessons[0].items[1].answer, '**cm**');
  const source = path.join(workspace.directory, 'Guía.txt');
  fs.writeFileSync(source, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('# Guía', 'utf16le')]));
  store.attach({ courseId, lessonId }, [source]);
  const attachment = store.snapshot().courses[0].lessons[0].items.at(-1);
  assert.equal(attachment.mime, 'text/markdown');
  const copy = store.asset(attachment.assetKey).path;
  assert.notEqual(copy, source);
  assert.equal(fs.readFileSync(copy, 'utf8'), '# Guía');
});

test('migra Markdown y copias previas sin cambiar las clases ni su avance', (t) => {
  const workspace = temporary(t);
  let store = workspace.open();
  const legacy = example();
  legacy.lessons[0].items.push({ id: 'archivo', type: 'attachment', title: 'Guía', file: { name: 'Guía.txt' } });
  store.db.prepare('INSERT INTO courses (id, body, updated_at) VALUES (?, ?, ?)').run(legacy.id, JSON.stringify(legacy), new Date().toISOString());
  fs.writeFileSync(path.join(store.assets, 'anterior.txt'), '# Guía anterior');
  const attachmentKey = createHash('sha256').update('curso:archivo').digest('hex');
  store.db.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?)').run(attachmentKey, legacy.id, 'archivo', 'anterior.txt', 'Guía.txt');
  store.setPreference('course-files-v2', false);
  store.mark({ courseId: legacy.id, lessonId: 'distancia', completed: true });
  workspace.close(store);
  store = workspace.open();
  const saved = store.snapshot().courses[0];
  assert.deepEqual(saved.completed, ['distancia']);
  assert.equal(saved.lessons[0].items[0].body, 'Usa centímetros.');
  const migrated = store.asset(attachmentKey);
  assert.equal(migrated.mime, 'text/markdown');
  assert.ok(migrated.path.startsWith(`${store.courseFolder(legacy.id)}${path.sep}`));
  assert.equal(fs.readFileSync(migrated.path, 'utf8'), '# Guía anterior');
  assert.ok(!Object.hasOwn(JSON.parse(store.db.prepare('SELECT body FROM courses').get().body).lessons[0].items[0], 'body'));
});

test('restaurar el avance sustituye marcas e historial y comunica las omisiones', (t) => {
  const workspace = temporary(t);
  const origin = workspace.open('origin');
  const edited = workspace.open('edited');
  origin.importCourse(example());
  origin.mark({ courseId: 'curso', lessonId: 'distancia', completed: true });
  origin.mark({ courseId: 'curso', lessonId: 'distancia', completed: false });
  origin.mark({ courseId: 'curso', lessonId: 'luz', completed: true });
  origin.saveLayout({ courseId: 'curso', lessonId: 'distancia', layout: [
    { id: 'resumen', x: 0, y: 0, w: 6, h: 4, status: 'open' }, { id: 'class:distancia', x: 6, y: 0, w: 6, h: 4, status: 'minimized' },
  ] });

  edited.importCourse({ ...example(), lessons: [{ id: 'distancia', title: 'Distancia renombrada', items: [] }, { id: 'ruido', title: 'Ruido', items: [] }] });
  edited.mark({ courseId: 'curso', lessonId: 'distancia', completed: true });
  edited.mark({ courseId: 'curso', lessonId: 'ruido', completed: true });
  const progress = origin.exportProgress('curso');
  const report = edited.importProgress(progress, 'curso');
  assert.deepEqual(report, { courseId: 'curso', restored: 1, skippedLessons: ['Luz'], skippedPanels: [{ lesson: 'Distancia', resource: 'Resumen de distancia' }] });
  assert.deepEqual(edited.completed('curso'), ['ruido']);
  assert.deepEqual(edited.savedLayout('curso', 'distancia'), [{ id: 'class:distancia', x: 6, y: 0, w: 6, h: 4, status: 'minimized' }]);
  const saved = edited.exportProgress('curso').events.filter((event) => event.lessonId === 'distancia');
  assert.deepEqual(saved, progress.events.filter((event) => event.lessonId === 'distancia'));
  edited.importProgress(progress, 'curso');
  assert.equal(edited.exportProgress('curso').events.length, 3);
});

test('el curso de ejemplo se instala una vez y conserva los ajustes y el avance al reabrir', (t) => {
  const workspace = temporary(t);
  const seed = path.resolve('public/seed');
  let store = workspace.open('', seed);
  const courseId = 'robotica-desde-cero';
  const before = store.snapshot().courses[0];
  assert.equal(before.lessons.length, 8);
  assert.equal(before.lessons[0].items.filter((item) => item.available).length, 3);
  store.mark({ courseId, lessonId: 'que-es-un-robot', completed: true });
  store.suspendCourse({ courseId, suspended: true });
  store.settings({ theme: 'oscuro', style: 'oceano' });
  workspace.close(store);
  store = workspace.open('', seed);
  assert.equal(store.snapshot().courses[0].suspended, true);
  assert.deepEqual(store.snapshot().settings, { theme: 'oscuro', style: 'oceano', animations: defaultAnimations });
  assert.equal(store.snapshot().events.length, 1);
  store.removeCourse({ courseId });
  workspace.close(store);
  store = workspace.open('', seed);
  assert.equal(store.snapshot().courses.length, 0);
});

test('los ajustes de animación se conservan al volver a cambiar el tema o el estilo', (t) => {
  const workspace = temporary(t);
  const animations = { enabled: false, panels: false, finder: true, speed: 'suave' };
  let store = workspace.open();
  store.settings({ theme: 'oscuro', style: 'oceano', animations });
  store.settings({ theme: 'claro', style: 'calido' });
  workspace.close(store);
  store = workspace.open();
  assert.deepEqual(store.snapshot().settings, { theme: 'claro', style: 'calido', animations });
});
