import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import storage from '../electron/store.cjs';
import mcp from '../electron/study-mcp.cjs';

test('aplica el alcance y los permisos MCP, guarda cambios y sobrevive al reinicio', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'education-mcp-'));
  let store = new storage.CourseStore(root);
  let changes = 0;
  let service = new mcp.StudyMcp(store, () => { changes += 1; });
  try {
    const courseId = store.createCourse({ title: 'Robótica desde cero' });
    const hiddenCourse = store.createCourse({ title: 'Curso privado' });
    const lessonId = store.saveLesson({ courseId, title: 'Sensores', subtopics: ['A', 'B', 'C', 'D'].map((title) => ({ title })) });
    const intro = store.saveLesson({ courseId, title: 'Introducción' });
    const mechanics = store.saveLesson({ courseId, title: 'Mecánica' });
    const note = store.saveItem({ courseId, lessonId, item: { type: 'note', title: 'Práctica', body: '# 🔧 Sensores\n\nSirven para medir.' } });
    const [first, second] = store.getLesson(courseId, lessonId).subtopics;
    const profile = () => store.preference('mcp');
    let status = await service.start();
    assert.equal(status.running, true);
    assert.equal(status.connected, false);
    assert.equal(status.elevated, false);
    assert.match(status.url, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/u);
    assert.equal(Object.hasOwn(status, 'token'), false);
    assert.deepEqual(Object.keys(status.clients).sort(), ['claude-code', 'claude-desktop', 'codex', 'gemini', 'opencode']);
    assert.ok(!JSON.stringify(status).includes(profile().token));
    await assert.rejects(service.configure('__proto__'), /cliente MCP compatible/u);
    let copied;
    await service.copyConfig({ writeText: (value) => { copied = value; } }, 'gemini');
    assert.match(copied, /"httpUrl"/u);
    assert.ok(copied.includes(status.url));
    assert.ok(copied.includes(`Bearer ${profile().token}`));

    const rpc = (method, params, headers = {}) => fetch(status.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${profile().token}`, ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
    });
    const call = async (name, args = {}) => (await (await rpc('tools/call', { name, arguments: args })).json()).result;
    const value = async (name, args) => {
      const result = await call(name, args);
      assert.equal(result.isError, undefined, JSON.stringify(result));
      return result.structuredContent;
    };

    assert.equal((await rpc('ping', {}, { Authorization: '' })).status, 401);
    assert.equal((await rpc('ping', {}, { Origin: 'https://example.com' })).status, 403);
    assert.equal((await (await rpc('initialize', { protocolVersion: '2025-11-25' })).json()).result.protocolVersion, '2025-11-25');
    const listed = (await (await rpc('tools/list', {})).json()).result.tools;
    assert.ok(listed.some(({ name }) => name === 'registrar_avance'));
    assert.ok(listed.every((tool) => !Object.hasOwn(tool, 'run')));
    assert.equal((await service.status()).connected, false);
    assert.deepEqual((await value('listar_cursos')).entries, []);
    assert.equal((await service.status()).connected, true);

    await service.setAccess({ courseId, enabled: true });
    assert.deepEqual((await value('listar_cursos')).entries.map(({ id }) => id), [courseId]);
    assert.equal((await call('consultar_curso', { courseId: hiddenCourse })).isError, true);
    assert.deepEqual((await value('listar_materiales', { courseId, lessonId })).entries.map(({ id }) => id), [note]);
    const firstChunk = await value('leer_markdown', { courseId, itemId: note, length: 4 });
    const next = await value('leer_markdown', { courseId, itemId: note, offset: firstChunk.nextOffset });
    assert.equal(firstChunk.markdown + next.markdown, '# 🔧 Sensores\n\nSirven para medir.');

    const batch = { courseId, operationId: 'avance-a', changes: [
      { lessonId: intro, completed: true }, { lessonId: mechanics, completed: true },
      { lessonId, subtopicId: first.id, completed: true }, { lessonId, subtopicId: second.id, completed: true },
    ] };
    assert.equal((await value('registrar_avance', batch)).clases.find((entry) => entry.lessonId === lessonId).percent, 50);
    const eventCount = store.progressEvents(courseId).length;
    await value('registrar_avance', batch);
    assert.equal(store.progressEvents(courseId).length, eventCount);
    const correction = { courseId, operationId: 'avance-b', changes: [{ lessonId, subtopicId: second.id, completed: false }] };
    assert.equal((await value('registrar_avance', correction)).clases[0].percent, 25);
    await value('registrar_avance', batch);
    assert.equal((await value('consultar_curso', { courseId })).entries[0].percent, 25);

    const create = { operationId: 'curso-a', title: 'Robótica en simulación', lessons: [{ title: 'Primer robot', subtopics: [{ title: 'Entradas' }], items: [{ type: 'card', title: 'Sensores', body: '¿Qué miden?', answer: 'El entorno.' }] }] };
    assert.equal((await call('crear_curso', create)).isError, true);
    await service.setElevated({ enabled: true });
    const created = await value('crear_curso', create);
    assert.deepEqual(await value('crear_curso', create), created);
    assert.equal(created.requiereHabilitacion, true);
    assert.equal((await call('consultar_curso', { courseId: created.courseId })).isError, true);
    const generatedCourse = store.getCourse(created.courseId);
    assert.equal(generatedCourse.lessons[0].items[0].answer, 'El entorno.');
    await service.setAccess({ courseId: created.courseId, enabled: true });
    const target = { courseId: created.courseId, lessonId: generatedCourse.lessons[0].id };
    const payload = { ...target, operationId: 'clase-edicion', title: 'Diseña tu robot' };
    await value('editar_clase', payload);
    const add = { courseId: created.courseId, operationId: 'nueva-clase', title: 'Ponlo a prueba' };
    assert.deepEqual(await value('agregar_clase', add), await value('agregar_clase', add));
    const addTopic = { ...target, operationId: 'subtema-a', title: 'Motor' };
    assert.deepEqual(await value('agregar_subtema', addTopic), await value('agregar_subtema', addTopic));
    const save = { ...target, operationId: 'material-a', item: { type: 'activity', title: 'Mide', body: 'Haz tres mediciones.' } };
    assert.deepEqual(await value('guardar_material', save), await value('guardar_material', save));
    assert.equal(store.getCourse(created.courseId).lessons.length, 2);
    assert.equal(store.getLesson(target.courseId, target.lessonId).title, 'Diseña tu robot');

    await service.stop();
    await assert.rejects(rpc('ping', {}));
    store.close();
    store = new storage.CourseStore(root);
    service = new mcp.StudyMcp(store, () => { changes += 1; });
    assert.equal((await service.status()).running, false);
    assert.equal((await service.status()).elevated, true);
    status = await service.start();
    assert.equal((await value('consultar_curso', { courseId })).entries[0].percent, 25);
    await service.setElevated({ enabled: false });
    assert.equal((await call('editar_clase', { ...payload, operationId: 'clase-edicion-2' })).isError, true);
    await service.setAccess({ courseId, enabled: false });
    assert.equal((await call('registrar_avance', correction)).isError, true);
    assert.ok(changes > 0);
  } finally {
    await service.closeServer();
    store.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});
