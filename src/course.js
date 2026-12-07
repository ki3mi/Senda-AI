export const COURSE_FORMAT = 'education-course';
export const PROGRESS_FORMAT = 'education-progress';
export const TYPES = Object.freeze({
  note: 'Apunte', summary: 'Resumen', card: 'Tarjeta', concept: 'Concepto clave',
  activity: 'Actividad', evaluation: 'Evaluación', project: 'Proyecto',
  link: 'Enlace', attachment: 'Archivo', class: 'Descripción de clase',
});
export const TEXT_TYPES = Object.keys(TYPES).filter((type) => !['attachment', 'class'].includes(type));
export const exampleCourse = {
  title: 'Título del curso',
  lessons: [{ title: 'Primera clase', description: 'Descripción breve' }],
};
export const coursePrompt = `Diseña un curso autodidacta sobre [TEMA] para [NIVEL]. Devuelve únicamente JSON válido con esta estructura:\n\n${JSON.stringify(exampleCourse, null, 2)}\n\nIncluye el nombre del curso y una lista ordenada de clases. Cada clase debe tener su título y una descripción breve. Limítate a los campos del ejemplo.`;

export function courseOutline(course) {
  return { title: course.title, lessons: course.lessons.map(({ title, description }) => ({ title, description })) };
}

export function normalizeOutline(input) {
  const hasOnly = (value, fields) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field));
  if (!hasOnly(input, ['title', 'lessons']) || !Array.isArray(input.lessons)
    || !input.lessons.every((lesson) => hasOnly(lesson, ['title', 'description']) && typeof lesson.description === 'string')) {
    throw new Error('El JSON admite title y lessons. Cada clase debe tener title y description. Importa los contenidos del curso mediante ZIP.');
  }
  return normalizeCourse({ ...input, format: COURSE_FORMAT, version: 1 });
}

export function validId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id);
}

export function webUrl(url) {
  try {
    const parsed = new URL(url);
    if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* The validation message below also covers incomplete URLs. */ }
  throw new Error('El enlace debe ser una URL válida que empiece por http:// o https://.');
}

function string(value, label, required = false) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim())) throw new Error(`${label} debe ser texto${required ? ' y no puede estar vacío' : ''}.`);
  return required ? value.trim() : value;
}

function list(value, label, required = false) {
  if (value == null && !required) return [];
  if (!Array.isArray(value)) throw new Error(`${label} debe ser una lista.`);
  return value;
}

export function normalizeCourse(input, { metadata = false } = {}) {
  if (!input || typeof input !== 'object' || input.format !== COURSE_FORMAT || input.version !== 1) {
    throw new Error(`El archivo debe usar el formato ${COURSE_FORMAT}, versión 1.`);
  }
  const ids = new Set();
  function identifier(value) {
    const id = value ?? globalThis.crypto.randomUUID();
    if (!validId(id)) throw new Error('Hay un identificador de curso, clase, subtema o recurso inválido.');
    if (ids.has(id)) throw new Error(`El identificador ${id} aparece más de una vez.`);
    ids.add(id);
    return id;
  }

  function item(value) {
    if (!value || !Object.hasOwn(TYPES, value.type) || value.type === 'class') throw new Error('Hay un elemento con tipo desconocido.');
    const result = { id: identifier(value.id), type: value.type, title: string(value.title, 'El título del elemento', true) };
    if (!metadata) {
      result.body = string(value.body, 'El contenido');
      if (value.type === 'card') result.answer = string(value.answer, 'La respuesta');
      if (value.type === 'link' && value.url != null) result.url = webUrl(value.url);
    }
    if (value.type === 'attachment') {
      const name = string(value.file?.name, 'El nombre del archivo', true);
      if (/[\\/:\u0000-\u001f]/u.test(name) || name === '.' || name === '..' || name.length > 240) throw new Error('Hay un nombre de archivo inválido.');
      result.file = { name };
    }
    return result;
  }

  return {
    format: COURSE_FORMAT, version: 1, id: identifier(input.id), title: string(input.title, 'El nombre del curso', true),
    description: string(input.description, 'La descripción del curso'),
    lessons: list(input.lessons, 'Las clases', true).map((lesson) => {
      if (!lesson || typeof lesson !== 'object') throw new Error('Hay una clase inválida.');
      return {
        id: identifier(lesson.id), title: string(lesson.title, 'El título de la clase', true),
        description: string(lesson.description, 'La descripción de la clase'),
        subtopics: list(lesson.subtopics, 'Los subtemas de la clase').map((subtopic) => {
          if (!subtopic || typeof subtopic !== 'object') throw new Error('Hay un subtema inválido.');
          return { id: identifier(subtopic.id), title: string(subtopic.title, 'El título del subtema', true) };
        }),
        items: list(lesson.items, 'Los elementos de la clase').map(item),
      };
    }),
    items: list(input.items, 'Los elementos del curso').map(item),
  };
}

export const classCardsId = (lessonId) => `cards:${lessonId}`;

export function courseGroups(course) {
  return [
    { id: null, title: 'Material general', items: course.items },
    ...course.lessons.map((lesson) => {
      const cards = lesson.items.filter((item) => item.type === 'card');
      const items = lesson.items.filter((item) => item.type !== 'card');
      return { id: lesson.id, title: lesson.title, items: [
        { id: `class:${lesson.id}`, type: 'class', title: lesson.title, body: lesson.description }, ...items,
        ...(cards.length ? [{ id: classCardsId(lesson.id), type: 'card', title: `Tarjetas de ${lesson.title}`, cards }] : []),
      ] };
    }),
  ];
}

export function courseItems(course) {
  return [...course.items, ...course.lessons.flatMap((lesson) => lesson.items)];
}

export function lessonPercent(count, total, completed = false) {
  if (completed || (total > 0 && count === total)) return 100;
  return total ? Math.min(99, Math.round(100 * count / total)) : 0;
}

export function mediaType(filename) {
  const ext = filename.toLowerCase().split('.').at(-1);
  const types = {
    pdf: 'application/pdf', md: 'text/markdown', markdown: 'text/markdown', txt: 'text/plain',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac',
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', ogv: 'video/ogg',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  };
  return Object.hasOwn(types, ext) ? types[ext] : 'application/octet-stream';
}

export function officeKind(filename) {
  if (/\.docx?$/i.test(filename ?? '')) return 'word';
  if (/\.pptx?$/i.test(filename ?? '')) return 'powerpoint';
  return null;
}
