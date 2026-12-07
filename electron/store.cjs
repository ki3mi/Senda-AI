const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { COURSE_FORMAT, PROGRESS_FORMAT, courseItems, courseGroups, mediaType, normalizeCourse, normalizeOutline, validId, webUrl } = require('../src/course.js');
const { seedCourse, seedFiles } = require('./seed.cjs');
const { animationSettings } = require('../src/preferences.js');

const validStatuses = ['open', 'minimized', 'closed'];
const defaultSettings = { theme: 'automatico', style: 'botanico' };

function assetKey(courseId, itemId) {
  return createHash('sha256').update(`${courseId}:${itemId}`).digest('hex');
}

const textId = (id) => `${id}:markdown`;
const markdownName = (name) => name.replace(/\.txt$/iu, '.md');
const separator = '\n\n<!-- espacio-de-estudio:detalle -->\n\n';
function locatedItems(course) {
  return [...course.items.map((item) => ({ item, lessonId: null })),
    ...course.lessons.flatMap((lesson) => lesson.items.map((item) => ({ item, lessonId: lesson.id })))];
}

function markdown(item) {
  const body = item.body ?? '';
  if (item.type === 'card') return `${body}${separator}${item.answer ?? ''}`;
  if (item.type === 'link') return `${body}${separator}${item.url ?? ''}`;
  return body;
}

function readMarkdown(item, text) {
  if (item.type !== 'card' && item.type !== 'link') return { ...item, body: text };
  const split = text.lastIndexOf(separator);
  const detail = split < 0 ? '' : text.slice(split + separator.length);
  return { ...item, body: split < 0 ? text : text.slice(0, split), ...(item.type === 'card' ? { answer: detail } : { url: detail.trim() }) };
}

function panelShape(panel) {
  return panel && (validId(panel.id) || (typeof panel.id === 'string' && panel.id.startsWith('class:') && validId(panel.id.slice(6))))
    && validStatuses.includes(panel.status) && [panel.x, panel.y, panel.w, panel.h].every(Number.isInteger)
    && panel.x >= 0 && panel.y >= 0 && panel.y <= 1000 && panel.w >= 1 && panel.h >= 3 && panel.h <= 18 && panel.x + panel.w <= 12;
}

function normalizeLayout(layout) {
  if (!Array.isArray(layout) || !layout.every(panelShape) || new Set(layout.map((panel) => panel.id)).size !== layout.length) {
    throw new Error('La distribución de paneles contiene posiciones o identificadores inválidos.');
  }
  return layout.map(({ id, x, y, w, h, status }) => ({ id, x, y, w, h, status }));
}

function progressInput(input) {
  if (input?.format !== PROGRESS_FORMAT || input.version !== 1 || !validId(input.courseId)
    || !Array.isArray(input.lessons) || !Array.isArray(input.events)) {
    throw new Error('El archivo no tiene el formato de avance esperado.');
  }
  const lessonIds = new Set();
  const lessons = input.lessons.map((lesson) => {
    if (!validId(lesson?.id) || typeof lesson.completed !== 'boolean' || lessonIds.has(lesson.id)) throw new Error('El avance incluye una clase inválida o duplicada.');
    lessonIds.add(lesson.id);
    return { id: lesson.id, title: typeof lesson.title === 'string' ? lesson.title : lesson.id, completed: lesson.completed,
      layout: lesson.layout == null ? null : normalizeLayout(lesson.layout).map((panel, index) => ({
        ...panel, title: typeof lesson.layout[index].title === 'string' ? lesson.layout[index].title : panel.id,
      })) };
  });
  const eventIds = new Set();
  const events = input.events.map((event) => {
    if (!validId(event?.id) || !lessonIds.has(event.lessonId) || typeof event.completed !== 'boolean'
      || eventIds.has(event.id) || typeof event.at !== 'string' || !Number.isFinite(Date.parse(event.at))) {
      throw new Error('El historial del archivo contiene una acción inválida o duplicada.');
    }
    eventIds.add(event.id);
    return { id: event.id, lessonId: event.lessonId, completed: event.completed, at: new Date(event.at).toISOString() };
  });
  return { courseId: input.courseId, lessons, events };
}

class CourseStore {
  constructor(root, seedDirectory) {
    this.root = root;
    this.assets = path.join(root, 'archivos');
    fs.mkdirSync(this.assets, { recursive: true });
    this.db = new DatabaseSync(path.join(root, 'estudio.sqlite'));
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 4000;
      CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, body TEXT NOT NULL, suspended INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS assets (key TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL, disk_name TEXT NOT NULL, display_name TEXT NOT NULL, UNIQUE(course_id, item_id));
      CREATE TABLE IF NOT EXISTS completed (course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        lesson_id TEXT NOT NULL, PRIMARY KEY(course_id, lesson_id));
      CREATE TABLE IF NOT EXISTS layouts (course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        lesson_id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(course_id, lesson_id));
      CREATE TABLE IF NOT EXISTS events (course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        id TEXT NOT NULL, lesson_id TEXT NOT NULL, completed INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(course_id, id));
      CREATE INDEX IF NOT EXISTS timeline_dates ON events(at);
      CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, body TEXT NOT NULL);
    `);

    this.migrateFiles();

    if (seedDirectory && !this.preference('sample-v1')) {
      const files = new Map(Object.entries(seedFiles).map(([id, file]) => [id, path.join(seedDirectory, file)]));
      this.importCourse(seedCourse, files);
      this.setPreference('sample-v1', true);
    }
  }

  close() { this.db.close(); }

  transaction(action) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  preference(key) {
    const row = this.db.prepare('SELECT body FROM preferences WHERE key = ?').get(key);
    return row ? JSON.parse(row.body) : null;
  }

  setPreference(key, value) {
    this.db.prepare('INSERT INTO preferences VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body=excluded.body').run(key, JSON.stringify(value));
  }

  settings(value) {
    if (!['claro', 'oscuro', 'automatico'].includes(value?.theme) || !['botanico', 'oceano', 'calido'].includes(value?.style)) throw new Error('El tema o estilo es inválido.');
    const animations = animationSettings(value.animations ?? this.preference('settings')?.animations);
    this.setPreference('settings', { theme: value.theme, style: value.style, animations });
    return this.snapshot();
  }

  getCourse(id) {
    return this.hydrate(this.storedCourse(id));
  }

  storedCourse(id) {
    const row = this.db.prepare('SELECT body FROM courses WHERE id = ?').get(id);
    if (!row) throw new Error('No se encontró ese curso.');
    return JSON.parse(row.body);
  }

  hydrate(course, assets) {
    const load = (item) => {
      const key = assetKey(course.id, textId(item.id));
      const file = assets ? assets.get(key) : this.asset(key);
      let text = '';
      try { if (file) text = fs.readFileSync(file.path, 'utf8').replace(/^\uFEFF/u, ''); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      return readMarkdown(item, text);
    };
    return { ...course, items: course.items.map(load), lessons: course.lessons.map((lesson) => ({ ...lesson, items: lesson.items.map(load) })) };
  }

  courseFolder(courseId) { return path.join(this.assets, 'cursos', `curso-${assetKey(courseId, '').slice(0, 20)}`); }

  itemFolder(courseId, lessonId) {
    return lessonId ? path.join(this.courseFolder(courseId), 'clases', `clase-${assetKey(courseId, lessonId).slice(0, 20)}`) : path.join(this.courseFolder(courseId), 'general');
  }

  openCourseFolder(courseId) {
    this.storedCourse(courseId);
    const folder = this.courseFolder(courseId);
    fs.mkdirSync(folder, { recursive: true });
    return folder;
  }

  getLesson(courseId, lessonId) {
    const lesson = this.storedCourse(courseId).lessons.find((item) => item.id === lessonId);
    if (!lesson) throw new Error('No se encontró esa clase.');
    return lesson;
  }

  snapshot() {
    const fileRows = this.db.prepare('SELECT key, display_name, disk_name FROM assets').all();
    const assets = new Map(fileRows.map((file) => [file.key, { path: path.join(this.assets, file.disk_name) }])
      .filter(([, file]) => fs.existsSync(file.path)));
    const courses = this.db.prepare('SELECT id, body, suspended FROM courses ORDER BY updated_at DESC').all().map((row) => {
      const course = this.hydrate(JSON.parse(row.body), assets);
      const decorate = (item) => {
        if (item.type !== 'attachment') return item;
        const key = assetKey(course.id, item.id);
        return { ...item, available: assets.has(key), assetKey: key, mime: mediaType(item.file.name) };
      };
      return { ...course, items: course.items.map(decorate), lessons: course.lessons.map((lesson) => ({ ...lesson, items: lesson.items.map(decorate) })),
        suspended: Boolean(row.suspended), completed: this.completed(course.id) };
    });
    const events = this.db.prepare('SELECT course_id AS courseId, lesson_id AS lessonId, id, completed, at FROM events ORDER BY at DESC, rowid DESC').all();
    const preferences = this.preference('settings') ?? defaultSettings;
    return { courses, events, settings: { ...preferences, animations: animationSettings(preferences.animations) } };
  }

  writeCourse(course, create = false) {
    const timestamp = new Date().toISOString();
    const body = JSON.stringify(normalizeCourse(course, { metadata: true }));
    if (create) {
      fs.mkdirSync(this.courseFolder(course.id), { recursive: true });
      this.db.prepare('INSERT INTO courses (id, body, updated_at) VALUES (?, ?, ?)').run(course.id, body, timestamp);
    } else this.db.prepare('UPDATE courses SET body = ?, updated_at = ? WHERE id = ?').run(body, timestamp, course.id);
  }

  importOutline(input) { return this.importCourse(normalizeOutline(input), new Map(), { metadata: true }); }

  createCourse({ title, description }) {
    const course = normalizeCourse({ format: COURSE_FORMAT, version: 1, title, description, lessons: [], items: [] });
    this.writeCourse(course, true);
    return course.id;
  }

  editCourse({ courseId, title, description }) {
    this.writeCourse({ ...this.storedCourse(courseId), title, description });
  }

  suspendCourse({ courseId, suspended }) {
    if (typeof suspended !== 'boolean') throw new Error('El estado del curso es inválido.');
    this.storedCourse(courseId);
    this.db.prepare('UPDATE courses SET suspended = ? WHERE id = ?').run(Number(suspended), courseId);
  }

  discardFiles(files) {
    for (const { disk_name } of files) {
      try { fs.rmSync(path.join(this.assets, disk_name), { force: true }); } catch { /* The database no longer references the file. */ }
    }
  }

  removeCourse({ courseId }) {
    const files = this.db.prepare('SELECT disk_name FROM assets WHERE course_id = ?').all(courseId);
    this.db.prepare('DELETE FROM courses WHERE id = ?').run(courseId);
    this.discardFiles(files);
  }

  saveLesson({ courseId, lessonId, title, description }) {
    const course = this.storedCourse(courseId);
    const lesson = lessonId ? course.lessons.find((item) => item.id === lessonId) : { id: randomUUID(), items: [] };
    if (!lesson) throw new Error('No se encontró esa clase.');
    Object.assign(lesson, { title, description });
    if (!lessonId) course.lessons.push(lesson);
    this.writeCourse(course);
    return lesson.id;
  }

  removeLesson({ courseId, lessonId }) {
    const course = this.storedCourse(courseId);
    const lesson = course.lessons.find((item) => item.id === lessonId);
    if (!lesson) throw new Error('No se encontró esa clase.');
    course.lessons = course.lessons.filter((item) => item.id !== lessonId);
    const files = this.transaction(() => {
      this.writeCourse(course);
      this.db.prepare('DELETE FROM completed WHERE course_id = ? AND lesson_id = ?').run(courseId, lessonId);
      this.db.prepare('DELETE FROM layouts WHERE course_id = ? AND lesson_id = ?').run(courseId, lessonId);
      this.db.prepare('DELETE FROM events WHERE course_id = ? AND lesson_id = ?').run(courseId, lessonId);
      return lesson.items.flatMap((item) => this.unlinkItemFiles(courseId, item.id));
    });
    this.discardFiles(files);
  }

  listFor(course, lessonId) {
    if (!lessonId) return course.items;
    const lesson = course.lessons.find((item) => item.id === lessonId);
    if (!lesson) throw new Error('No se encontró esa clase.');
    return lesson.items;
  }

  saveItem({ courseId, lessonId, item }) {
    const course = this.storedCourse(courseId);
    const list = this.listFor(course, lessonId);
    const index = item.id ? list.findIndex((entry) => entry.id === item.id) : -1;
    if (item.id && index < 0) throw new Error('No se encontró ese elemento.');

    if (index < 0) {
      if (item.type === 'attachment') throw new Error('Usa Adjuntar archivo para agregar una copia local.');
      list.push({ ...item, id: randomUUID() });
    } else {
      if (item.type !== list[index].type) throw new Error('El tipo del elemento existente es incompatible.');
      list[index] = { ...list[index], title: item.title, body: item.body, answer: item.answer, url: item.url };
    }
    const changed = list[index < 0 ? list.length - 1 : index];
    if (changed.type === 'link') changed.url = webUrl(changed.url);
    this.replaceFiles(({ added, removed }) => {
      this.writeCourse(course);
      removed.push(...this.unlinkAsset(courseId, textId(changed.id)));
      if (changed.type !== 'attachment' || changed.body) added.push(this.writeText(courseId, lessonId, changed));
    });
  }

  saveNote({ courseId, itemId, body }) {
    const course = this.storedCourse(courseId);
    const item = courseItems(course).find((entry) => entry.id === itemId && entry.type === 'note');
    if (!item || typeof body !== 'string') throw new Error('No se encontró ese apunte.');
    const current = this.asset(assetKey(courseId, textId(itemId)));
    if (!current) {
      const owner = course.lessons.find((lesson) => lesson.items.some((entry) => entry.id === itemId));
      this.replaceFiles(({ added, removed }) => {
        removed.push(...this.unlinkAsset(courseId, textId(itemId)));
        added.push(this.writeText(courseId, owner?.id, { ...item, body }));
      });
      return;
    }
    const temporary = `${current.path}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, body, { encoding: 'utf8', flag: 'wx' });
      fs.renameSync(temporary, current.path);
    } finally { fs.rmSync(temporary, { force: true }); }
  }

  unlinkAsset(courseId, itemId) {
    return this.db.prepare('DELETE FROM assets WHERE course_id = ? AND item_id = ? RETURNING disk_name').all(courseId, itemId);
  }

  unlinkItemFiles(courseId, itemId) { return [...this.unlinkAsset(courseId, itemId), ...this.unlinkAsset(courseId, textId(itemId))]; }

  removeItem({ courseId, lessonId, itemId }) {
    const course = this.storedCourse(courseId);
    const list = this.listFor(course, lessonId);
    const index = list.findIndex((item) => item.id === itemId);
    if (index < 0) throw new Error('No se encontró ese elemento.');
    list.splice(index, 1);
    const files = this.transaction(() => { this.writeCourse(course); return this.unlinkItemFiles(courseId, itemId); });
    this.discardFiles(files);
  }

  writeManaged(courseId, lessonId, id, name, write) {
    const key = assetKey(courseId, id);
    const extension = path.extname(name).toLowerCase();
    const safeExtension = /^\.[a-z0-9]{1,12}$/.test(extension) ? extension : '.bin';
    const stem = path.parse(name).name.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-').replace(/[. ]+$/u, '').trim().slice(0, 46) || 'archivo';
    const folder = this.itemFolder(courseId, lessonId);
    fs.mkdirSync(folder, { recursive: true });
    const destination = path.join(folder, `${randomUUID().slice(0, 12)}-${stem}${safeExtension}`);
    const diskName = path.relative(this.assets, destination);
    try {
      write(destination);
      this.db.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?)').run(key, courseId, id, diskName, name);
      return { disk_name: diskName };
    } catch (error) {
      this.discardFiles([{ disk_name: diskName }]);
      throw error;
    }
  }

  copyAsset(courseId, lessonId, id, name, source) {
    return this.writeManaged(courseId, lessonId, id, name, (file) => {
      if (/\.(md|markdown)$/iu.test(name)) {
        const header = Buffer.alloc(2);
        const sourceHandle = fs.openSync(source, 'r');
        try { fs.readSync(sourceHandle, header, 0, header.length, 0); }
        finally { fs.closeSync(sourceHandle); }
        const bom = header.toString('hex');
        if (bom === 'fffe' || bom === 'feff') {
          const content = new TextDecoder(bom === 'fffe' ? 'utf-16le' : 'utf-16be').decode(fs.readFileSync(source));
          fs.writeFileSync(file, content, { encoding: 'utf8', flag: 'wx' });
          return;
        }
      }
      fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
    });
  }

  writeText(courseId, lessonId, item) {
    return this.writeManaged(courseId, lessonId, textId(item.id), `${item.title}.md`, (file) => fs.writeFileSync(file, markdown(item), { encoding: 'utf8', flag: 'wx' }));
  }

  replaceFiles(action) {
    const added = [];
    const removed = [];
    let result;
    try { result = this.transaction(() => action({ added, removed })); }
    catch (error) { this.discardFiles(added); throw error; }
    this.discardFiles(removed);
    return result;
  }

  migrateFiles() {
    if (this.preference('course-files-v2')) return;
    for (const row of this.db.prepare('SELECT body FROM courses').all()) {
      const course = JSON.parse(row.body);
      this.replaceFiles(({ added, removed }) => {
        for (const { item, lessonId } of locatedItems(course)) {
          if ((Object.hasOwn(item, 'body') || Object.hasOwn(item, 'answer') || Object.hasOwn(item, 'url'))
            && (item.type !== 'attachment' || item.body) && !this.asset(assetKey(course.id, textId(item.id)))) {
            added.push(this.writeText(course.id, lessonId, item));
          }
          if (item.type !== 'attachment') continue;
          const file = this.asset(assetKey(course.id, item.id));
          if (!file || path.dirname(file.path) !== this.assets) continue;
          item.file.name = markdownName(item.file.name);
          removed.push(...this.unlinkAsset(course.id, item.id));
          added.push(this.copyAsset(course.id, lessonId, item.id, item.file.name, file.path));
        }
        // Keep course ordering and progress when moving the content files.
        const body = JSON.stringify(normalizeCourse(course, { metadata: true }));
        this.db.prepare('UPDATE courses SET body = ? WHERE id = ?').run(body, course.id);
      });
    }
    this.setPreference('course-files-v2', true);
  }

  attach({ courseId, lessonId }, sources) {
    const course = this.storedCourse(courseId);
    const list = this.listFor(course, lessonId);
    const files = sources.map((source) => {
      const name = path.basename(source);
      const item = { id: randomUUID(), type: 'attachment', title: name, file: { name: markdownName(name) } };
      list.push(item);
      return { source, item };
    });
    this.replaceFiles(({ added }) => {
      this.writeCourse(course);
      for (const { source, item } of files) added.push(this.copyAsset(courseId, lessonId, item.id, item.file.name, source));
    });
  }

  relink({ courseId, itemId }, source) {
    const course = this.storedCourse(courseId);
    const match = locatedItems(course).find(({ item }) => item.id === itemId && item.type === 'attachment');
    if (!match) throw new Error('No se encontró ese archivo.');
    match.item.file.name = markdownName(path.basename(source));
    this.replaceFiles(({ added, removed }) => {
      removed.push(...this.unlinkAsset(courseId, itemId));
      this.writeCourse(course);
      added.push(this.copyAsset(courseId, match.lessonId, itemId, match.item.file.name, source));
    });
  }

  asset(key) {
    if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) return null;
    const row = this.db.prepare('SELECT display_name, disk_name FROM assets WHERE key = ?').get(key);
    if (!row) return null;
    const file = path.join(this.assets, row.disk_name);
    return fs.existsSync(file) ? { path: file, name: row.display_name, mime: mediaType(row.display_name) } : null;
  }

  archiveFiles(course) {
    return courseItems(course).flatMap((item) => {
      const attachment = item.type === 'attachment' && this.asset(assetKey(course.id, item.id));
      const text = this.asset(assetKey(course.id, textId(item.id)));
      return [
        ...(attachment ? [{ id: item.id, kind: 'attachment', path: attachment.path }] : []),
        ...(text ? [{ id: item.id, kind: 'text', path: text.path }] : []),
      ];
    });
  }

  importCourse(input, sources = new Map(), { metadata = false } = {}) {
    const incoming = normalizeCourse(input, { metadata });
    for (const item of courseItems(incoming)) if (item.file) item.file.name = markdownName(item.file.name);
    const row = this.db.prepare('SELECT body FROM courses WHERE id = ?').get(incoming.id);
    const course = row ? JSON.parse(row.body) : incoming;
    const eligible = new Map(courseItems(incoming).map((item) => [item.id, item]));
    return this.replaceFiles(({ added, removed }) => {
        if (!row) this.writeCourse(course, true);
        let files = 0;
        for (const { item, lessonId } of locatedItems(course)) {
          const imported = eligible.get(item.id);
          if (imported?.type !== item.type) continue;
          if (item.type === 'attachment' && sources.has(item.id) && imported.file.name === item.file.name && !this.asset(assetKey(course.id, item.id))) {
            removed.push(...this.unlinkAsset(course.id, item.id));
            added.push(this.copyAsset(course.id, lessonId, item.id, item.file.name, sources.get(item.id)));
            files += 1;
          }
          const content = sources.get(textId(item.id));
          if (this.asset(assetKey(course.id, textId(item.id)))) continue;
          if (content || (!metadata && !row && (item.type !== 'attachment' || item.body))) {
            removed.push(...this.unlinkAsset(course.id, textId(item.id)));
            added.push(content ? this.copyAsset(course.id, lessonId, textId(item.id), `${item.title}.md`, content) : this.writeText(course.id, lessonId, item));
            if (content) files += 1;
          }
        }
        return { courseId: course.id, existed: Boolean(row), files };
    });
  }

  completed(courseId) {
    return this.db.prepare('SELECT lesson_id FROM completed WHERE course_id = ?').all(courseId).map((row) => row.lesson_id);
  }

  mark({ courseId, lessonId, completed }) {
    this.getLesson(courseId, lessonId);
    if (typeof completed !== 'boolean') throw new Error('El estado de la clase es inválido.');
    if (completed === this.completed(courseId).includes(lessonId)) return;
    this.transaction(() => {
      this.setCompleted(courseId, lessonId, completed);
      this.db.prepare('INSERT INTO events VALUES (?, ?, ?, ?, ?)').run(courseId, randomUUID(), lessonId, Number(completed), new Date().toISOString());
    });
  }

  setCompleted(courseId, lessonId, completed) {
    if (completed) this.db.prepare('INSERT OR IGNORE INTO completed VALUES (?, ?)').run(courseId, lessonId);
    else this.db.prepare('DELETE FROM completed WHERE course_id = ? AND lesson_id = ?').run(courseId, lessonId);
  }

  savedLayout(courseId, lessonId, course = this.storedCourse(courseId)) {
    const row = this.db.prepare('SELECT body FROM layouts WHERE course_id = ? AND lesson_id = ?').get(courseId, lessonId);
    const ids = new Set(courseGroups(course).flatMap((group) => group.items.map((item) => item.id)));
    return row ? JSON.parse(row.body).filter((panel) => ids.has(panel.id)) : null;
  }

  setLayout(courseId, lessonId, layout) {
    if (layout === null) this.db.prepare('DELETE FROM layouts WHERE course_id = ? AND lesson_id = ?').run(courseId, lessonId);
    else this.db.prepare('INSERT INTO layouts VALUES (?, ?, ?) ON CONFLICT(course_id, lesson_id) DO UPDATE SET body=excluded.body').run(courseId, lessonId, JSON.stringify(layout));
  }

  saveLayout({ courseId, lessonId, layout }) {
    const course = this.storedCourse(courseId);
    if (!course.lessons.some((lesson) => lesson.id === lessonId)) throw new Error('No se encontró esa clase.');
    const ids = new Set(courseGroups(course).flatMap((group) => group.items.map((item) => item.id)));
    this.setLayout(courseId, lessonId, normalizeLayout(layout).filter((panel) => ids.has(panel.id)));
  }

  exportProgress(courseId) {
    const course = this.storedCourse(courseId);
    const completed = new Set(this.completed(courseId));
    const resourceTitles = new Map(courseGroups(course).flatMap((group) => group.items.map(({ id, title }) => [id, title])));
    const events = this.db.prepare('SELECT id, lesson_id AS lessonId, completed, at FROM events WHERE course_id = ? ORDER BY at, rowid').all(courseId);
    return { format: PROGRESS_FORMAT, version: 1, courseId, title: course.title, lessons: course.lessons.map((lesson) => ({
      id: lesson.id, title: lesson.title, completed: completed.has(lesson.id), layout: this.savedLayout(courseId, lesson.id, course)?.map((panel) => ({ ...panel, title: resourceTitles.get(panel.id) })) ?? null,
    })), events: events.map((event) => ({ ...event, completed: Boolean(event.completed) })) };
  }

  importProgress(input, expectedCourseId) {
    const progress = progressInput(input);
    if (expectedCourseId && expectedCourseId !== progress.courseId) throw new Error('El archivo de avance pertenece a otro curso.');
    const course = this.storedCourse(progress.courseId);
    const lessons = new Set(course.lessons.map((lesson) => lesson.id));
    const items = new Set(courseGroups(course).flatMap((group) => group.items.map((item) => item.id)));
    const skippedLessons = [];
    const skippedPanels = [];
    const applied = new Set();
    this.transaction(() => {
      for (const state of progress.lessons) {
        if (!lessons.has(state.id)) { skippedLessons.push(state.title); continue; }
        applied.add(state.id);
        this.setCompleted(course.id, state.id, state.completed);
        const layout = state.layout?.filter((panel) => {
          if (items.has(panel.id)) return true;
          skippedPanels.push({ lesson: state.title, resource: panel.title });
          return false;
        }) ?? null;
        this.setLayout(course.id, state.id, layout === null ? null : normalizeLayout(layout));
        this.db.prepare('DELETE FROM events WHERE course_id = ? AND lesson_id = ?').run(course.id, state.id);
      }
      const insert = this.db.prepare('INSERT INTO events VALUES (?, ?, ?, ?, ?)');
      for (const event of progress.events) {
        if (applied.has(event.lessonId)) insert.run(course.id, event.id, event.lessonId, Number(event.completed), event.at);
      }
    });
    return { courseId: course.id, restored: applied.size, skippedLessons, skippedPanels };
  }
}

module.exports = { CourseStore, textId };
