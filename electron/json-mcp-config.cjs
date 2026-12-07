const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { readJsonConfig, writeJsonConfig, patchJsonConfig } = require('./mcp-config-json.cjs');

const serverName = 'education_study';
const loopbackUrl = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/mcp$/u;
const credential = /^[A-Za-z0-9_-]{32,128}$/u;
const clientInfo = new Map([
  ['opencode', { name: 'OpenCode', reload: 'Reinicia OpenCode y ejecuta «opencode mcp list» para comprobar el servidor.' }],
  ['gemini', { name: 'Gemini CLI', reload: 'Reinicia Gemini CLI y ejecuta «gemini mcp list» para comprobar el servidor.' }],
]);
const commandCache = new Map();
let configQueue = Promise.resolve();

const isRecord = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const absoluteOr = (value, fallback) => value && path.isAbsolute(value) ? value : fallback;

function acceptableUrl(url) {
  const match = typeof url === 'string' && loopbackUrl.exec(url);
  return Boolean(match && Number(match[1]) <= 65535);
}

function getClient(client) {
  if (!clientInfo.has(client)) throw new Error('Cliente MCP no disponible.');
  return clientInfo.get(client);
}

async function fileExists(file) {
  try { await fs.access(file); return true; }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
}

function resolveDirectory(client, directory) {
  if (directory) return directory;
  if (client === 'gemini') return path.join(absoluteOr(process.env.GEMINI_CLI_HOME, os.homedir()), '.gemini');
  return path.join(absoluteOr(process.env.XDG_CONFIG_HOME, path.join(os.homedir(), '.config')), 'opencode');
}

function detectCommand(client) {
  const cached = commandCache.get(client);
  if (cached?.until > Date.now()) return cached.result;
  const result = (async () => {
    const locations = (process.env.PATH ?? '').split(path.delimiter).map((dir) => dir.replace(/^"|"$/gu, '')).filter(path.isAbsolute);
    const command = await Promise.all(locations.map(async (dir) => {
      const files = [path.join(dir, `${client}.exe`), path.join(dir, `${client}.cmd`)];
      return (await Promise.all(files.map((file) => fileExists(file).catch(() => false)))).some(Boolean) ? dir : null;
    }));
    const directory = command.find(Boolean);
    if (!directory || client !== 'opencode') return { detected: Boolean(directory) };
    for (const packageName of ['@opencode/cli', 'opencode-ai']) {
      try {
        const data = JSON.parse(await fs.readFile(path.join(directory, 'node_modules', packageName, 'package.json'), 'utf8'));
        if (/^\d+\./u.test(data.version)) return { detected: true, major: Number(data.version.split('.')[0]) };
      } catch { /* Native installations may not have npm metadata. */ }
    }
    return { detected: true };
  })();
  commandCache.set(client, { result, until: Date.now() + 30_000 });
  return result;
}

function mcpSection(data, major) {
  const mcp = data.mcp;
  if (mcp !== undefined && !isRecord(mcp)) throw new Error('El campo mcp debe ser un objeto.');
  // In OpenCode v1, an MCP server may itself be named "servers".
  if (isRecord(mcp?.servers) && !['local', 'remote'].includes(mcp.servers.type) && typeof mcp.servers.enabled !== 'boolean') return ['mcp', 'servers'];
  const legacy = Object.values(mcp ?? {}).some((value) => isRecord(value)
    && (['local', 'remote'].includes(value.type) || typeof value.enabled === 'boolean'));
  if (legacy || major === 1) return ['mcp'];
  if (mcp?.servers !== undefined) throw new Error('El campo mcp.servers debe ser un objeto.');
  return ['mcp', 'servers'];
}

function entryFor(client, section, { url, token }) {
  if (!acceptableUrl(url) || typeof token !== 'string' || !credential.test(token)) {
    throw new Error('La dirección o la credencial local de Espacio de estudio no es válida.');
  }
  const headers = { Authorization: `Bearer ${token}` };
  if (client === 'gemini') return { httpUrl: url, headers };
  return section.length === 1
    ? { type: 'remote', url, headers, oauth: false, enabled: true }
    : { type: 'remote', url, headers, oauth: false, protocol: 'legacy', codemode: false };
}

function isPreviousEntry(client, section, existing, desired) {
  if (!isRecord(existing)) return false;
  const field = client === 'gemini' ? 'httpUrl' : 'url';
  const header = existing.headers?.Authorization;
  return acceptableUrl(existing[field]) && typeof header === 'string' && header.startsWith('Bearer ')
    && credential.test(header.slice(7))
    && isDeepStrictEqual(existing, entryFor(client, section, { url: existing[field], token: header.slice(7) }))
    && !isDeepStrictEqual(existing, desired);
}

async function targetFile(client, directory) {
  if (client === 'gemini') return { filename: path.join(directory, 'settings.json') };
  const jsonc = path.join(directory, 'opencode.jsonc');
  const json = path.join(directory, 'opencode.json');
  return await fileExists(jsonc) ? { filename: jsonc, alternative: json } : { filename: json };
}

function sectionFor(client, config, major) {
  if (client === 'gemini') {
    if (config.data.mcpServers !== undefined && !isRecord(config.data.mcpServers)) throw new Error('El campo mcpServers debe ser un objeto.');
    return ['mcpServers'];
  }
  return mcpSection(config.data, major);
}

function findEntry(data, section) {
  const value = section.reduce((parent, key) => parent?.[key], data)?.[serverName];
  // JSONC objects have no prototype. Normalize the two object levels of our entry.
  return isRecord(value) ? { ...value, ...(isRecord(value.headers) ? { headers: { ...value.headers } } : {}) } : value;
}

async function readClientConfig(client, directory, major) {
  const { filename, alternative } = await targetFile(client, directory);
  let config = await readJsonConfig(filename);
  let section = sectionFor(client, config, major);
  let existing = findEntry(config.data, section);
  if (alternative && await fileExists(alternative)) {
    const other = await readJsonConfig(alternative);
    const otherSection = sectionFor(client, other, major);
    const otherEntry = findEntry(other.data, otherSection);
    if (otherEntry !== undefined) {
      if (existing !== undefined) return { config, section, existing, duplicate: true };
      config = other;
      section = otherSection;
      existing = otherEntry;
    } else if (section.length !== otherSection.length && Object.keys(config.data.mcp ?? {}).length === 0) {
      section = otherSection;
    }
  }
  return { config, section, existing, duplicate: false };
}

async function jsonMcpConfigSnippet(client, options) {
  getClient(client);
  const detection = options.directory ? {} : await detectCommand(client);
  let section = client === 'gemini' ? ['mcpServers'] : mcpSection({}, detection.major);
  try {
    const current = await readClientConfig(client, resolveDirectory(client, options.directory), detection.major);
    section = current.section;
  } catch { /* The fragment is still available when the user's file needs manual repair. */ }
  const value = entryFor(client, section, options);
  return JSON.stringify([...section, serverName].reduceRight((child, key) => ({ [key]: child }), value), null, 2);
}

async function checkConfig(client, options, write) {
  const info = getClient(client);
  const directory = resolveDirectory(client, options.directory);
  const supported = Boolean(options.directory) || process.platform === 'win32';
  const command = supported && !options.directory ? await detectCommand(client) : { detected: false };
  const status = { configured: false, detected: command.detected, canConfigure: supported,
    configPath: path.join(directory, client === 'gemini' ? 'settings.json' : 'opencode.json') };
  if (!supported) return { ...status, setupMessage: `El asistente de ${info.name} está disponible en Windows.` };
  const manual = `Puedes copiar el fragmento e integrarlo manualmente en la configuración de ${info.name}.`;
  try {
    const { config, section, existing, duplicate } = await readClientConfig(client, directory, command.major);
    status.configPath = config.filename;
    if (duplicate) return { ...status, canConfigure: false,
      setupMessage: `La entrada ${serverName} figura en opencode.json y opencode.jsonc. ${manual}` };
    if (!options.url || !options.token) return { ...status, setupMessage: 'Inicia el servidor para preparar la conexión.' };
    const desired = entryFor(client, section, options);
    if (isDeepStrictEqual(existing, desired)) return { ...status, configured: true, setupMessage: info.reload };
    if (existing !== undefined && !isPreviousEntry(client, section, existing, desired)) {
      return { ...status, canConfigure: false, setupMessage: `Ya existe una entrada ${serverName} con ajustes diferentes. ${manual}` };
    }
    if (!write) return { ...status, setupMessage: status.detected ? `${info.name} está disponible para configurar.`
      : `No se detectó ${info.name} en PATH. Puedes preparar la configuración para su próxima apertura.` };
    const entryPath = [...section, serverName];
    let updated;
    if (existing === undefined) updated = patchJsonConfig(config, entryPath, desired);
    else {
      const urlField = client === 'gemini' ? 'httpUrl' : 'url';
      updated = patchJsonConfig(config, [...entryPath, urlField], desired[urlField]);
      updated = patchJsonConfig({ ...config, source: updated.replace(/^\uFEFF/u, '') }, [...entryPath, 'headers', 'Authorization'], desired.headers.Authorization);
    }
    await writeJsonConfig(config.filename, config.original, updated);
    return { ...status, configured: true, setupMessage: info.reload };
  } catch (error) {
    if (error.code === 'CHANGED_MCP_CONFIG') return { ...status, setupMessage: 'La configuración cambió. Vuelve a intentar para conservar esos cambios.' };
    return { ...status, canConfigure: false, setupMessage: `No se pudo ${write ? 'guardar' : 'leer'} la configuración de ${info.name}. ${manual}` };
  }
}

function inspectJsonMcpConfig(client, options) {
  return checkConfig(client, options, false);
}

function configureJsonMcpConfig(client, options) {
  const result = configQueue.then(() => checkConfig(client, options, true));
  configQueue = result.catch(() => {});
  return result;
}

module.exports = { inspectJsonMcpConfig, configureJsonMcpConfig, jsonMcpConfigSnippet };
