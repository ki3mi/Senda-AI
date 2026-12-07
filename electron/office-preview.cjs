const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pathToFileURL } = require('node:url');
const { officeKind } = require('../src/course.js');

const exec = promisify(execFile);
const options = { windowsHide: true, timeout: 45000, maxBuffer: 256 * 1024 };

async function isPdf(filename) {
  let handle;
  try {
    handle = await fs.open(filename, 'r');
    const header = Buffer.alloc(5);
    await handle.read(header, 0, header.length, 0);
    return header.toString('ascii') === '%PDF-';
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  } finally { await handle?.close(); }
}

async function microsoftOffice(source, output, kind) {
  const script = await fs.readFile(path.join(__dirname, 'office-export.ps1'), 'utf8');
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await exec(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-Command', script], {
    ...options,
    env: { ...process.env, EDUCATION_PREVIEW_SOURCE: source, EDUCATION_PREVIEW_DESTINATION: output, EDUCATION_PREVIEW_KIND: kind },
  });
}

async function libreOffice(source, work, kind) {
  const roots = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  const candidates = [...new Set(roots)].map((root) => path.join(root, 'LibreOffice', 'program', 'soffice.com'));
  for (const executable of candidates) {
    try { await fs.access(executable); } catch { continue; }
    const profile = path.join(work, 'profile');
    const filter = kind === 'word' ? 'writer_pdf_Export' : 'impress_pdf_Export';
    await exec(executable, [`-env:UserInstallation=${pathToFileURL(profile).href}`, '--headless', '--convert-to', `pdf:${filter}`, '--outdir', work, source], options);
    return path.join(work, `${path.parse(source).name}.pdf`);
  }
  return null;
}

async function convertDocument(source, work, kind) {
  const output = path.join(work, 'office.pdf');
  let nativeError;
  try {
    await microsoftOffice(source, output, kind);
    if (await isPdf(output)) return output;
  } catch (error) { nativeError = error; }
  const alternative = await libreOffice(source, work, kind);
  if (alternative && await isPdf(alternative)) return alternative;
  if (nativeError?.killed || nativeError?.code === 'ETIMEDOUT') throw nativeError;
  throw new Error('No se pudo generar la vista de lectura. Comprueba que Word, PowerPoint o LibreOffice de escritorio pueda abrir el archivo.');
}

class OfficePreview {
  constructor(directory, convert = convertDocument) {
    this.directory = directory;
    this.convert = convert;
    this.pending = new Map();
    this.queue = Promise.resolve();
  }

  file(key) {
    if (!/^[a-f0-9]{64}$/.test(key)) return null;
    return { path: path.join(this.directory, `${key}.pdf`), mime: 'application/pdf' };
  }

  async prepare(asset) {
    if (!asset) throw new Error('El archivo guardado no está disponible.');
    const kind = officeKind(asset.name);
    if (!kind) throw new Error('La vista de Office admite archivos DOC, DOCX, PPT y PPTX.');
    const stat = await fs.stat(asset.path);
    const key = createHash('sha256').update(`${asset.path}\n${stat.size}\n${stat.mtimeMs}`).digest('hex');
    const target = this.file(key).path;
    if (await isPdf(target)) return { url: `/office-preview/${key}` };

    if (!this.pending.has(key)) {
      const job = this.queue.then(async () => {
        await fs.mkdir(this.directory, { recursive: true });
        const root = await fs.realpath(this.directory);
        const work = await fs.mkdtemp(path.join(root, 'render-'));
        try {
          const result = await this.convert(asset.path, work, kind);
          if (!await isPdf(result)) throw new Error('El motor de Office no devolvió una vista PDF válida.');
          await fs.rename(result, target);
        } catch (error) {
          if (error.killed || error.code === 'ETIMEDOUT') throw new Error('El motor de Office tardó demasiado. Puedes reintentar o abrir el archivo en Windows.');
          throw new Error('No se pudo generar la vista de lectura. Comprueba que Word, PowerPoint o LibreOffice de escritorio pueda abrir el archivo.');
        } finally {
          const resolved = await fs.realpath(work).catch(() => null);
          if (resolved && path.dirname(resolved) === root && path.basename(resolved).startsWith('render-')) {
            await fs.rm(resolved, { recursive: true, force: true }).catch(() => {});
          }
        }
      });
      this.pending.set(key, job);
      this.queue = job.catch(() => {});
      job.then(() => this.pending.delete(key), () => this.pending.delete(key));
    }
    await this.pending.get(key);
    return { url: `/office-preview/${key}` };
  }
}

module.exports = { OfficePreview };
