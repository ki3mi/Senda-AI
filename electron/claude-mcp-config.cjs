const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { patchJsonConfig, readJsonConfig, writeJsonConfig } = require('./mcp-config-json.cjs');

const serverId = 'education_study';
const desktopFilename = 'claude_desktop_config.json';
const bridgeSourcePath = path.join(__dirname, 'mcp-stdio.cjs');
const codeRestart = 'Abre otra sesión de Claude Code y ejecuta /mcp para comprobar el servidor education_study.';
const desktopRestart = 'Cierra Claude Desktop por completo y vuelve a abrirlo. Comprueba el servidor education_study en los conectores de este equipo.';
let pending = Promise.resolve();

function validConnection(url, token) {
  const match = typeof url === 'string' && /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/mcp$/u.exec(url);
  return Boolean(match && Number(match[1]) <= 65535 && typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/u.test(token));
}

function clientKind(client) {
  if (!['claude-code', 'claude-desktop'].includes(client)) throw new Error('El cliente de Claude no es compatible.');
  return client === 'claude-desktop' ? 'desktop' : 'code';
}

function makeEntry(kind, { url, token, profile, executable = process.execPath }) {
  if (!validConnection(url, token)) throw new Error('La dirección o credencial local de Espacio de estudio no es válida.');
  if (kind === 'code') return { type: 'http', url, headers: { Authorization: `Bearer ${token}` } };
  if (typeof profile !== 'string' || !path.isAbsolute(profile) || !path.isAbsolute(executable)) {
    throw new Error('La ubicación de Espacio de estudio no es válida para crear el puente de Claude Desktop.');
  }
  return {
    command: executable,
    args: [path.join(profile, 'mcp', 'claude-stdio.cjs')],
    env: { ELECTRON_RUN_AS_NODE: '1', EDUCATION_MCP_URL: url, EDUCATION_MCP_TOKEN: token },
  };
}

async function exists(filename) {
  return fs.stat(filename).then(() => true, () => false);
}

async function desktopLocation() {
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const legacy = path.join(roaming, 'Claude');
  const current = path.join(local, 'Claude-Data');
  const packages = path.join(local, 'Packages');
  const entries = await fs.readdir(packages, { withFileTypes: true }).catch(() => []);
  const installations = entries.filter((entry) => entry.isDirectory() && /^Claude(?:Desktop)?_/iu.test(entry.name));
  const virtual = await Promise.all(installations.map(async ({ name }) => {
    const directory = path.join(packages, name, 'LocalCache', 'Roaming', 'Claude');
    return { directory, exists: await exists(directory) };
  }));
  const active = virtual.filter((entry) => entry.exists);
  // Claude has moved this directory across Windows releases. Use the profile it has already initialized.
  if (await exists(current)) return { filename: path.join(current, desktopFilename), detected: true };
  if (active.length === 1) return { filename: path.join(active[0].directory, desktopFilename), detected: true };
  if (installations.length) return { filename: null, detected: true };
  return {
    filename: path.join(legacy, desktopFilename),
    detected: await exists(legacy) || await exists(path.join(local, 'Programs', 'Claude', 'Claude.exe')),
  };
}

async function clientLocation(kind, directory) {
  if (directory) return { filename: path.join(directory, kind === 'desktop' ? desktopFilename : '.claude.json'), detected: false };
  if (kind === 'desktop') return desktopLocation();
  const home = os.homedir();
  const override = process.env.CLAUDE_CONFIG_DIR;
  if (override && !path.isAbsolute(override)) return { filename: null, detected: false };
  const filename = path.join(override || home, '.claude.json');
  const paths = (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute);
  const commands = paths.flatMap((folder) => ['claude.exe', 'claude.cmd'].map((name) => path.join(folder, name)));
  const detected = await Promise.all([filename, path.join(home, '.local', 'bin', 'claude.exe'), ...commands].map(exists));
  return { filename, detected: detected.some(Boolean) };
}

function staleManagedEntry(kind, previous, current) {
  if (!previous || typeof previous !== 'object' || Array.isArray(previous)) return false;
  if (kind === 'code') {
    return Object.keys(previous).length === 3 && previous.type === 'http' && Object.keys(previous.headers ?? {}).length === 1
      && typeof previous.headers.Authorization === 'string' && previous.headers.Authorization.startsWith('Bearer ')
      && validConnection(previous.url, previous.headers.Authorization.slice(7));
  }
  return Object.keys(previous).length === 3 && typeof previous.command === 'string'
    && path.basename(previous.command).toLowerCase() === path.basename(current.command).toLowerCase()
    && isDeepStrictEqual(previous.args, current.args) && Object.keys(previous.env ?? {}).length === 3
    && previous.env.ELECTRON_RUN_AS_NODE === '1' && validConnection(previous.env.EDUCATION_MCP_URL, previous.env.EDUCATION_MCP_TOKEN);
}

async function needsBridge(entry, write) {
  const filename = entry.args[0];
  const source = await fs.readFile(bridgeSourcePath);
  const current = await fs.readFile(filename).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (current?.equals(source)) return false;
  if (!write) return true;

  const directory = path.dirname(filename);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.claude-stdio-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, source, { flag: 'wx', mode: 0o600, flush: true });
    await fs.rename(temporary, filename);
  } finally {
    await fs.unlink(temporary).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  return false;
}

async function checkConfig(client, options, write) {
  const kind = clientKind(client);
  const desktop = kind === 'desktop';
  const label = desktop ? 'Claude Desktop' : 'Claude Code';
  const restart = desktop ? desktopRestart : codeRestart;
  const supported = Boolean(options.directory) || process.platform === 'win32';
  const { filename, detected } = supported ? await clientLocation(kind, options.directory) : { filename: null, detected: false };
  const status = { configured: false, detected, canConfigure: supported, configPath: filename };
  if (!supported) return { ...status, setupMessage: `La configuración de ${label} está disponible en Windows.` };
  if (!filename) {
    return { ...status, canConfigure: false, setupMessage: desktop
      ? 'No se pudo identificar el perfil activo de Claude Desktop. Ábrelo una vez y copia la configuración si necesitas agregarla manualmente.'
      : 'CLAUDE_CONFIG_DIR debe ser una ruta absoluta. Puedes copiar la configuración para agregarla manualmente.' };
  }
  if (!options.url || !options.token) return { ...status, setupMessage: 'Inicia el servidor para preparar la conexión.' };

  try {
    const entry = makeEntry(kind, options);
    const config = await readJsonConfig(filename, { allowComments: false });
    const { data } = config;
    const servers = data.mcpServers;
    if (Object.hasOwn(data, 'mcpServers') && (!servers || typeof servers !== 'object' || Array.isArray(servers))) {
      return { ...status, canConfigure: false, setupMessage: `Revisa la sección mcpServers de ${label} antes de agregar Espacio de estudio.` };
    }
    const hasEntry = servers && Object.hasOwn(servers, serverId);
    const previous = hasEntry ? servers[serverId] : undefined;
    const identical = isDeepStrictEqual(previous, entry);
    if (hasEntry && !identical && !staleManagedEntry(kind, previous, entry)) {
      return { ...status, canConfigure: false, setupMessage: `Ya existe una entrada personalizada education_study en ${label}. Revísala en su archivo de configuración.` };
    }
    const bridgeMissing = desktop && await needsBridge(entry, write);
    if (identical && !bridgeMissing) return { ...status, configured: true, setupMessage: restart };
    if (!write) return { ...status, setupMessage: desktop ? 'Cierra Claude Desktop por completo antes de guardar la configuración.' : `Prepara la conexión para tu próxima sesión de ${label}.` };
    if (!identical) {
      await writeJsonConfig(config.filename, config.original, patchJsonConfig(config, ['mcpServers', serverId], entry));
    }
    return { ...status, configured: true, setupMessage: restart };
  } catch (error) {
    const invalid = error.code === 'INVALID_MCP_CONFIG';
    const message = error.code === 'CHANGED_MCP_CONFIG' ? error.message
      : invalid ? `Revisa el JSON de ${label} o copia la configuración manual.`
        : `No se pudo ${write ? 'guardar' : 'leer'} la configuración de ${label}. Puedes copiar la configuración manual.`;
    return { ...status, canConfigure: !invalid, setupMessage: message };
  }
}

function inspectClaudeMcpConfig(client, options) {
  return checkConfig(client, options, false);
}

function configureClaudeMcpConfig(client, options) {
  const result = pending.then(() => checkConfig(client, options, true));
  pending = result.catch(() => {});
  return result;
}

async function claudeMcpConfigSnippet(client, options) {
  const kind = clientKind(client);
  const entry = makeEntry(kind, options);
  if (kind === 'desktop') await needsBridge(entry, true);
  return JSON.stringify({ mcpServers: { [serverId]: entry } }, null, 2);
}

module.exports = { inspectClaudeMcpConfig, configureClaudeMcpConfig, claudeMcpConfigSnippet };
