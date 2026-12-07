const fs = require('node:fs');
const files = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const yauzl = require('yauzl');
const { ZipFile } = require('yazl');
const { courseItems, normalizeCourse, validId } = require('../src/course.js');
const { textId } = require('./store.cjs');

const JSON_LIMIT = 32 * 1024 * 1024;

function parseJson(text) {
  try { return JSON.parse(text.replace(/^\uFEFF/u, '')); }
  catch { throw new Error('El archivo no contiene JSON válido. Revisa su formato y vuelve a intentarlo.'); }
}

async function readJson(filename) {
  if ((await files.stat(filename)).size > JSON_LIMIT) throw new Error('El archivo JSON supera los 32 MB.');
  return parseJson(await files.readFile(filename, 'utf8'));
}

async function atomicWrite(filename, write) {
  const temporary = path.join(path.dirname(filename), `.estudio-${randomUUID()}.tmp`);
  try {
    await write(temporary);
    await files.rename(temporary, filename);
  } finally {
    await files.rm(temporary, { force: true });
  }
}

async function writeJson(filename, data) {
  const json = JSON.stringify(data, null, 2);
  if (Buffer.byteLength(json) > JSON_LIMIT) throw new Error('El archivo JSON supera los 32 MB.');
  await atomicWrite(filename, (temporary) => files.writeFile(temporary, `${json}\n`, { encoding: 'utf8', flag: 'wx' }));
}

async function writePackage(filename, course, attachments) {
  const json = Buffer.from(JSON.stringify(normalizeCourse(course, { metadata: true }), null, 2), 'utf8');
  if (json.byteLength > JSON_LIMIT) throw new Error('La información del curso supera los 32 MB.');
  await atomicWrite(filename, async (temporary) => {
    const zip = new ZipFile();
    zip.on('error', (error) => zip.outputStream.destroy(error));
    const written = pipeline(zip.outputStream, fs.createWriteStream(temporary, { flags: 'wx' }));
    zip.addBuffer(json, 'estructura.json');
    for (const attachment of attachments) {
      const entry = attachment.kind === 'text' ? `contenidos/${attachment.id}.md` : `archivos/${attachment.id}${path.extname(attachment.path)}`;
      zip.addFile(attachment.path, entry, { compress: false });
    }
    zip.end();
    await written;
  });
}

async function openPackage(store, filename) {
  const staging = await files.mkdtemp(path.join(store.root, 'import-'));
  let zip;
  const attachments = new Map();
  let course;
  let metadata = false;
  try {
    zip = await yauzl.openPromise(filename, { strictFileNames: true, validateEntrySizes: true });
    for await (const entry of zip.eachEntry()) {
      if (['curso.json', 'estructura.json'].includes(entry.fileName)) {
        if (course || entry.uncompressedSize > JSON_LIMIT) throw new Error('La descripción del curso en el paquete es inválida.');
        const stream = await zip.openReadStreamPromise(entry);
        const bytes = [];
        for await (const chunk of stream) bytes.push(chunk);
        metadata = entry.fileName === 'estructura.json';
        course = normalizeCourse(parseJson(Buffer.concat(bytes).toString('utf8')), { metadata });
      } else {
        const attachment = /^archivos\/([\w-]+)(?:\.[a-z\d]{1,12})?$/iu.exec(entry.fileName)?.[1];
        const text = /^contenidos\/([^/]+)\.md$/u.exec(entry.fileName)?.[1];
        const id = text ?? attachment;
        const key = text ? textId(id) : id;
        if (!validId(id) || attachments.has(key)) throw new Error('El paquete contiene una entrada inesperada o duplicada.');
        const output = path.join(staging, randomUUID());
        attachments.set(key, output);
        await pipeline(await zip.openReadStreamPromise(entry), fs.createWriteStream(output, { flags: 'wx' }));
      }
    }
    if (!course) throw new Error('El paquete no contiene la estructura del curso.');
    const items = new Map(courseItems(course).map((item) => [item.id, item]));
    for (const key of attachments.keys()) {
      const isText = key.endsWith(':markdown');
      const item = items.get(isText ? key.slice(0, -':markdown'.length) : key);
      if (!item || (isText ? !metadata : item.type !== 'attachment')) throw new Error('El paquete contiene un archivo que no pertenece al curso.');
    }
    return store.importCourse(course, attachments, { metadata });
  } finally {
    zip?.close();
    for (const filename of attachments.values()) await files.rm(filename, { force: true }).catch(() => {});
    await files.rmdir(staging).catch(() => {});
  }
}

module.exports = { readJson, writeJson, writePackage, openPackage };
