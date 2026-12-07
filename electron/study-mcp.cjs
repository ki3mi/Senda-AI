const { randomBytes } = require('node:crypto');
const { createMcpHttp, loopback } = require('./mcp-http.cjs');
const { createStudyTools, instructions } = require('./study-tools.cjs');
const { mcpClient, clientStatuses } = require('./mcp-clients.cjs');

const preferenceKey = 'mcp';
const mcpUrl = (port) => port ? `http://${loopback}:${port}/mcp` : null;

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, loopback, () => {
      server.removeListener('error', reject);
      resolve(server.address().port);
    });
  });
}

class StudyMcp {
  constructor(store, onChange) {
    this.store = store;
    this.server = null;
    this.lastConnection = null;
    this.lifecycle = Promise.resolve();
    this.disposed = false;
    this.tools = createStudyTools({ store, permissions: () => this.permissions(), onChange });
  }

  preferences() { return this.store.preference(preferenceKey) ?? {}; }

  permissions() {
    const { enabledCourseIds = [], elevated = false } = this.preferences();
    return { enabledCourseIds, elevated };
  }

  updatePreferences(changes) {
    this.store.setPreference(preferenceKey, { ...this.preferences(), ...changes });
  }

  connectionSettings() {
    const { port, token } = this.preferences();
    return { url: mcpUrl(port), token, profile: this.store.root, executable: process.execPath };
  }

  async status(applied) {
    const options = this.connectionSettings();
    const clients = await clientStatuses(options, applied);
    const { configured, detected, canConfigure, setupMessage } = clients.codex;
    const port = this.server?.address()?.port ?? null;
    return {
      ...this.permissions(), running: Boolean(port), port, url: options.url, configured, detected, canConfigure, setupMessage, clients,
      connected: Boolean(port && this.lastConnection), lastConnection: this.lastConnection,
    };
  }

  enqueue(action) {
    const result = this.lifecycle.then(action);
    this.lifecycle = result.catch(() => {});
    return result;
  }

  makeServer(token) {
    return createMcpHttp({ token, tools: this.tools, instructions, onRequest: () => { this.lastConnection = new Date().toISOString(); } });
  }

  start() {
    return this.enqueue(async () => {
      if (this.server || this.disposed) return this.status();
      const preferences = this.preferences();
      let token = preferences.token ?? randomBytes(32).toString('base64url');
      let server = this.makeServer(token);
      let port;
      try {
        port = await listen(server, preferences.port ?? 0);
      } catch (error) {
        if (error.code !== 'EADDRINUSE') throw error;
        token = randomBytes(32).toString('base64url');
        server = this.makeServer(token);
        port = await listen(server, 0);
      }
      try {
        if (this.disposed) throw new Error('Espacio de estudio se está cerrando.');
        this.updatePreferences({ token, port });
      } catch (error) {
        server.close();
        server.closeAllConnections();
        throw error;
      }
      this.server = server;
      this.lastConnection = null;
      return this.status();
    });
  }

  closeServer() {
    const server = this.server;
    this.server = null;
    this.lastConnection = null;
    if (!server) return Promise.resolve();
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    return closed;
  }

  stop() {
    return this.enqueue(async () => {
      await this.closeServer();
      return this.status();
    });
  }

  dispose() {
    this.disposed = true;
    void this.closeServer();
  }

  configure(id = 'codex') {
    return this.enqueue(async () => {
      if (!this.server) throw new Error('Inicia el servidor antes de configurar el cliente.');
      const state = await mcpClient(id).configure(this.connectionSettings());
      return this.status({ id, state });
    });
  }

  copyConfig(clipboard, id = 'codex') {
    return this.enqueue(async () => {
      if (!this.server) throw new Error('Inicia el servidor antes de copiar la configuración.');
      clipboard.writeText(await mcpClient(id).snippet(this.connectionSettings()));
      return this.status();
    });
  }

  setAccess({ courseId, enabled }) {
    if (typeof enabled !== 'boolean' || typeof courseId !== 'string') throw new Error('Acceso al curso inválido.');
    this.store.storedCourse(courseId);
    const selected = new Set(this.permissions().enabledCourseIds);
    if (enabled) selected.add(courseId);
    else selected.delete(courseId);
    this.updatePreferences({ enabledCourseIds: [...selected] });
    return this.status();
  }

  setElevated({ enabled }) {
    if (typeof enabled !== 'boolean') throw new Error('Permiso de contenido inválido.');
    this.updatePreferences({ elevated: enabled });
    return this.status();
  }
}

module.exports = { StudyMcp };
