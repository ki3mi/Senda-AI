import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { COURSE_FORMAT } from '../src/course.js';
import storeModule from '../electron/store.cjs';
import transfer from '../electron/transfer.cjs';

const { CourseStore } = storeModule;

function libraryPair(t) {
  const tempRoot = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(tempRoot, 'education-mcp-test-'));
  const source = new CourseStore(path.join(root, 'source'));
  const target = new CourseStore(path.join(root, 'target'));
  t.after(() => {
    source.close();
    target.close();
    const resolved = fs.realpathSync(root);
    assert.equal(path.dirname(resolved), tempRoot);
    assert.ok(path.basename(resolved).startsWith('education-mcp-test-'));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return { root, source, target };
}

const course = {
  format: COURSE_FORMAT, version: 1, id: 'robotica', title: 'Robótica', lessons: [
    { id: 'introduccion', title: 'Introducción' },
    { id: 'motores', title: 'Motores' },
    { id: 'sensores', title: 'Sensores', subtopics: [
      { id: 'luz', title: 'Luz' }, { id: 'distancia', title: 'Distancia' },
      { id: 'contacto', title: 'Contacto' }, { id: 'umbrales', title: 'Umbrales' },
    ] },
  ],
};

test('un lote guarda clases y subtemas juntos, permite correcciones y admite reintentos', (t) => {
  const { source } = libraryPair(t);
  source.importCourse(course);
  const changes = [
    { lessonId: 'introduccion', completed: true },
    { lessonId: 'motores', completed: true },
    { lessonId: 'sensores', subtopicId: 'luz', completed: true },
    { lessonId: 'sensores', subtopicId: 'distancia', completed: true },
  ];
  assert.throws(() => source.markProgress({ courseId: course.id, changes: [
    ...changes, { lessonId: 'sensores', subtopicId: 'otro', completed: true },
  ] }), /No se encontró ese subtema/u);
  assert.deepEqual(source.completed(course.id), []);
  assert.equal(source.snapshot().events.length, 0);
  const operation = { courseId: course.id, operationId: 'sesion', changes };
  const result = source.markProgress(operation);
  assert.deepEqual(result.map(({ percent }) => percent), [100, 100, 50]);
  assert.deepEqual(source.markProgress(operation), result);
  assert.equal(source.snapshot().events.length, 4);
  source.mark({ courseId: course.id, lessonId: 'sensores', subtopicId: 'luz', completed: false });
  assert.deepEqual(source.markProgress(operation), result);
  assert.deepEqual(source.courseProgress(course.id).completedSubtopics.sensores, ['distancia']);
  source.mark({ courseId: course.id, lessonId: 'sensores', completed: true });
  assert.ok(source.completed(course.id).includes('sensores'));
  const corrected = source.mark({ courseId: course.id, lessonId: 'sensores', subtopicId: 'luz', completed: false });
  assert.equal(corrected[0].percent, 75);
  assert.ok(!source.completed(course.id).includes('sensores'));
});

test('ZIP y avance conservan estados parciales, paneles y coincidencias por ID', async (t) => {
  const { root, source, target } = libraryPair(t);
  source.importCourse(course);
  const zip = path.join(root, 'curso.zip');
  const hydrated = source.getCourse(course.id);
  await transfer.writePackage(zip, hydrated, source.archiveFiles(hydrated));
  await transfer.openPackage(target, zip);
  assert.deepEqual(target.getLesson(course.id, 'sensores').subtopics, course.lessons[2].subtopics);
  source.mark({ courseId: course.id, lessonId: 'sensores', subtopicId: 'luz', completed: true });
  source.mark({ courseId: course.id, lessonId: 'sensores', subtopicId: 'distancia', completed: true });
  const layout = [{ id: 'class:sensores', x: 0, y: 0, w: 6, h: 4, status: 'open' }];
  source.saveLayout({ courseId: course.id, lessonId: 'sensores', layout });
  const backup = source.exportProgress(course.id);
  target.saveLesson({ courseId: course.id, lessonId: 'sensores', title: 'Entradas',
    subtopics: [{ id: 'distancia', title: 'Medición' }, { id: 'contacto', title: 'Contacto' }] });
  const report = target.importProgress(backup);
  assert.deepEqual(report.skippedSubtopics.map(({ subtopic }) => subtopic), ['Luz', 'Umbrales']);
  assert.deepEqual(target.courseProgress(course.id).completedSubtopics.sensores, ['distancia']);
  assert.deepEqual(target.savedLayout(course.id, 'sensores'), layout);
  target.importProgress(backup);
  assert.deepEqual(target.exportProgress(course.id).events.map(({ subtopicId }) => subtopicId), ['distancia']);
  const legacy = { ...backup, version: 1, events: [] };
  target.importProgress(legacy);
  assert.deepEqual(target.courseProgress(course.id).completedSubtopics.sensores, ['distancia']);
});

test('la creación completa revierte un fallo de archivo y la misma petición no duplica cursos', (t) => {
  const { source } = libraryPair(t);
  const generated = { operationId: 'curso-nuevo', title: 'Robótica', lessons: [
    { title: 'Sensores', subtopics: [{ title: 'Luz' }], items: [
      { type: 'note', title: 'Primera nota', body: '## Luz' },
      { type: 'activity', title: 'Primera actividad', body: 'Mide la iluminación.' },
    ] },
  ] };
  const writeText = source.writeText.bind(source);
  source.writeText = (courseId, lessonId, item) => {
    if (item.type === 'activity') throw new Error('Fallo de escritura de prueba');
    return writeText(courseId, lessonId, item);
  };
  assert.throws(() => source.createCompleteCourse(generated), /Fallo de escritura/u);
  assert.equal(source.snapshot().courses.length, 0);
  assert.equal(source.db.prepare('SELECT count(*) AS count FROM assets').get().count, 0);
  source.writeText = writeText;
  const created = source.createCompleteCourse(generated);
  assert.deepEqual(source.createCompleteCourse(generated), created);
  assert.throws(() => source.createCompleteCourse({ ...generated, title: 'Otro curso' }), /otra operación/u);
  const lesson = source.getCourse(created.courseId).lessons[0];
  assert.ok(lesson.subtopics[0].id);
  assert.equal(lesson.items[0].body, '## Luz');
  assert.equal(source.snapshot().courses.length, 1);
});
