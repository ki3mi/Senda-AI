const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, net, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pathToFileURL } = require('node:url');
const { CourseStore } = require('./store.cjs');
const { readJson, writeJson, writePackage, openPackage } = require('./transfer.cjs');
const { courseOutline, webUrl } = require('../src/course.js');
const { OfficePreview } = require('./office-preview.cjs');
const { StudyMcp } = require('./study-mcp.cjs');

const scheme = 'education';
const origin = `${scheme}://app`;
const entry = `${origin}/index.html`;
const documents = new Set(['.pdf', '.docx', '.doc', '.ppt', '.pptx', '.xls', '.xlsx', '.odt', '.odp', '.ods', '.rtf', '.epub']);
const jsonFilter = [{ name: 'JSON', extensions: ['json'] }];
const zipFilter = [{ name: 'Paquete de curso', extensions: ['zip'] }];
const fileFilter = [{ name: 'Archivos de estudio', extensions: ['pdf', 'md', 'markdown', 'txt', 'mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'mp4', 'webm', 'mov', 'm4v', 'ogv', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'ods', 'rtf', 'epub'] }, { name: 'Todos los archivos', extensions: ['*'] }];

protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function mediaResponse(asset, request) {
  if (!asset) return new Response(null, { status: 404 });
  const { size } = fs.statSync(asset.path);
  const headers = new Headers({ 'Content-Type': asset.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  let start = 0;
  let end = size - 1;
  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(Number(match[2]), end);
    } else if (match?.[2]) {
      start = Math.max(0, size - Number(match[2]));
    }
    if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || start < 0 || start > end) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const body = request.method === 'HEAD' || size === 0 ? null : Readable.toWeb(fs.createReadStream(asset.path, { start, end }));
  return new Response(body, { status: range ? 206 : 200, headers });
}

function registerProtocol(store, officePreview, dist) {
  protocol.handle(scheme, async (request) => {
    const { host, pathname } = new URL(request.url);
    if (host !== 'app' || !['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 404 });
    try {
      if (pathname.startsWith('/media/')) return mediaResponse(store.asset(pathname.slice(7)), request);
      if (pathname.startsWith('/office-preview/')) return mediaResponse(officePreview.file(pathname.slice(16)), request);

      const file = path.resolve(dist, `.${decodeURIComponent(pathname)}`);
      const relative = path.relative(dist, file);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return new Response(null, { status: 404 });
      const response = await net.fetch(pathToFileURL(file).href);
      if (relative !== 'index.html') return response;
      const headers = new Headers(response.headers);
      headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' blob:; object-src 'none'; base-uri 'none'");
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

function safeFilename(title) {
  return title.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, ' ').trim().replace(/[. ]+$/u, '').slice(0, 90) || 'Curso';
}

function registerActions(store, officePreview, window, mcp) {
  const pick = async (title, filters, multiple = false) => {
    const result = await dialog.showOpenDialog(window, { title, filters, properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'] });
    return result.canceled ? [] : result.filePaths;
  };
  const save = async (title, defaultPath, filters) => {
    const result = await dialog.showSaveDialog(window, { title, defaultPath, filters });
    return result.canceled ? null : result.filePath;
  };

  const actions = {
    snapshot: () => store.snapshot(),
    createCourse: (payload) => store.createCourse(payload),
    editCourse: (payload) => store.editCourse(payload),
    suspendCourse: (payload) => store.suspendCourse(payload),
    removeCourse: (payload) => store.removeCourse(payload),
    saveLesson: (payload) => store.saveLesson(payload),
    removeLesson: (payload) => store.removeLesson(payload),
    saveItem: (payload) => store.saveItem(payload),
    removeItem: (payload) => store.removeItem(payload),
    saveNote: (payload) => store.saveNote(payload),
    mark: (payload) => store.mark(payload),
    mcpStatus: () => mcp.status(),
    mcpStart: () => mcp.start(),
    mcpStop: () => mcp.stop(),
    mcpConfigureCodex: () => mcp.configure(),
    mcpCopyCodexConfig: () => mcp.copyConfig(clipboard),
    mcpConfigureClient: ({ client } = {}) => mcp.configure(client ?? ''),
    mcpCopyClientConfig: ({ client } = {}) => mcp.copyConfig(clipboard, client ?? ''),
    mcpSetAccess: (payload) => mcp.setAccess(payload),
    mcpSetElevated: (payload) => mcp.setElevated(payload),
    loadLayout: ({ courseId, lessonId }) => store.savedLayout(courseId, lessonId),
    saveLayout: (payload) => store.saveLayout(payload),
    settings: (payload) => store.settings(payload),
    previewOffice: ({ key }) => officePreview.prepare(store.asset(key)),
    async openCourseFolder({ courseId }) {
      const error = await shell.openPath(store.openCourseFolder(courseId));
      if (error) throw new Error('Windows no pudo abrir la carpeta del curso.');
      return true;
    },
    async attach(payload) {
      const paths = await pick('Adjuntar archivos al curso', fileFilter, true);
      if (!paths.length) return null;
      store.attach(payload, paths);
      return paths.length;
    },
    async relink(payload) {
      const [filename] = await pick('Seleccionar una copia del archivo', fileFilter);
      if (!filename) return null;
      store.relink(payload, filename);
      return true;
    },
    async openAsset({ key }) {
      const asset = store.asset(key);
      if (!asset) throw new Error('El archivo guardado no está disponible.');
      if (asset.mime === 'application/octet-stream' && !documents.has(path.extname(asset.name).toLowerCase())) throw new Error('Este tipo de archivo no se puede abrir desde la aplicación.');
      const error = await shell.openPath(asset.path);
      if (error) throw new Error('Windows no pudo abrir el archivo con una aplicación predeterminada.');
      return true;
    },
    async openLink({ url }) { await shell.openExternal(webUrl(url)); return true; },
    async importJson() {
      const [filename] = await pick('Importar un curso JSON', jsonFilter);
      return filename ? store.importOutline(await readJson(filename)) : null;
    },
    async exportJson({ courseId }) {
      const course = store.getCourse(courseId);
      const filename = await save('Exportar curso JSON', `${safeFilename(course.title)}.json`, jsonFilter);
      if (!filename) return null;
      await writeJson(filename, courseOutline(course));
      return path.basename(filename);
    },
    async importZip() {
      const [filename] = await pick('Importar curso con sus archivos', zipFilter);
      return filename ? openPackage(store, filename) : null;
    },
    async exportZip({ courseId }) {
      const course = store.getCourse(courseId);
      const filename = await save('Exportar curso con archivos', `${safeFilename(course.title)}.zip`, zipFilter);
      if (!filename) return null;
      await writePackage(filename, course, store.archiveFiles(course));
      return path.basename(filename);
    },
    async exportProgress({ courseId }) {
      const progress = store.exportProgress(courseId);
      const filename = await save('Exportar avance', `${safeFilename(progress.title)} - avance.json`, jsonFilter);
      if (!filename) return null;
      await writeJson(filename, progress);
      return path.basename(filename);
    },
    async importProgress({ courseId } = {}) {
      const [filename] = await pick('Restaurar avance desde un archivo', jsonFilter);
      return filename ? store.importProgress(await readJson(filename), courseId) : null;
    },
  };

  ipcMain.handle('education:request', async (event, action, payload) => {
    if (event.senderFrame?.url !== entry || !Object.hasOwn(actions, action)) return { ok: false, message: 'Acción no disponible.' };
    try {
      return { ok: true, data: await actions[action](payload) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'No se pudo completar la acción.' };
    }
  });
}

let window;
let store;
let mcp;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { window.restore(); window.focus(); } });
  app.whenReady().then(() => {
    const dist = path.join(app.getAppPath(), 'dist');
    const profile = app.getPath('userData');
    store = new CourseStore(profile, path.join(dist, 'seed'));
    const officePreview = new OfficePreview(path.join(profile, 'vistas-office'));
    registerProtocol(store, officePreview, dist);
    Menu.setApplicationMenu(null);
    window = new BrowserWindow({
      title: 'Espacio de estudio', width: 1320, height: 880, minWidth: 390, minHeight: 490, backgroundColor: '#f6f7f3',
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => { if (url !== entry) event.preventDefault(); });
    mcp = new StudyMcp(store, () => {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('education:changed');
    });
    registerActions(store, officePreview, window, mcp);
    return window.loadURL(entry);
  }).catch((error) => {
    dialog.showErrorBox('No se pudo iniciar Espacio de estudio', error.message);
    app.quit();
  });
}

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  mcp?.dispose();
  store?.close();
});
