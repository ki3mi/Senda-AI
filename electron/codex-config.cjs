const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const serverId = 'education_study';
const begin = '# >>> Education MCP >>>';
const end = '# <<< Education MCP <<<';
const restart = 'Recarga Codex en ChatGPT para Windows. Después escribe «Comprueba la conexión con Espacio de estudio».';
const manual = 'Puedes copiar la configuración y agregarla desde el archivo config.toml de Codex.';
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const queryPackage = promisify(execFile);
let detection;
let configureQueue = Promise.resolve();

function codexConfigSnippet({ url, token }) {
  const match = typeof url === 'string' && /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/mcp$/u.exec(url);
  if (!match || Number(match[1]) > 65535
    || typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/u.test(token)) {
    throw new Error('La dirección o la credencial local de Education no es válida.');
  }
  return [begin, `[mcp_servers.${serverId}]`, `url = "${url}"`,
    `http_headers = { Authorization = "Bearer ${token}" }`, end].join('\n');
}

async function exists(filename) {
  try {
    await fs.access(filename);
    return true;
  } catch {
    return false;
  }
}

function detectCodex() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  if (detection?.expires > Date.now()) return detection.result;
  const result = (async () => {
    const windows = process.env.SystemRoot;
    const local = process.env.LOCALAPPDATA;
    if (local) {
      const packages = await fs.readdir(path.join(local, 'Packages')).catch(() => []);
      if (packages.some((name) => /^OpenAI\.Codex_/iu.test(name))
        || await exists(path.join(local, 'Microsoft', 'WindowsApps', 'codex.exe'))) return true;
    }
    if (windows) {
      try {
        const exe = path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        const { stdout } = await queryPackage(exe, ['-NoProfile', '-NonInteractive', '-Command',
          "if (Get-AppxPackage -Name 'OpenAI.Codex') { 'OpenAI.Codex' }"], { windowsHide: true, timeout: 3000 });
        if (stdout.trim() === 'OpenAI.Codex') return true;
      } catch {
        // Store package discovery may be restricted by the Windows environment.
      }
    }
    const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute);
    const matches = await Promise.all(dirs.flatMap((dir) => ['codex.exe', 'codex.cmd'].map((name) => exists(path.join(dir, name)))));
    return matches.some(Boolean);
  })();
  detection = { result, expires: Date.now() + 30_000 };
  return result;
}

function configPath(directory) {
  const override = process.env.CODEX_HOME;
  const native = override && path.isAbsolute(override) ? override : path.join(os.homedir(), '.codex');
  return path.join(directory ?? native, 'config.toml');
}

async function readConfig(filename) {
  try {
    return await fs.readFile(filename);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// A TOML multiline string can contain section headers and comments as literal text.
// Only lines starting outside strings may identify our configuration block.
function structuralLines(source) {
  const lines = [];
  let multiline = '';
  let offset = 0;
  for (const raw of source.match(/[^\n]*\n|[^\n]+$/gu) ?? []) {
    const line = raw.replace(/\r?\n$/u, '');
    if (!multiline) lines.push({ value: line.replace(/^\uFEFF/u, ''), offset, length: raw.length });
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (multiline) {
        if (multiline === '"""' && char === '\\') i += 1;
        else if (line.startsWith(multiline, i)) {
          i += 2;
          while (line[i + 1] === multiline[0]) i += 1;
          multiline = '';
        }
      } else if (char === '#') {
        break;
      } else if (char === '"' || char === "'") {
        if (line.startsWith(char.repeat(3), i)) {
          multiline = char.repeat(3);
          i += 2;
        } else {
          for (i += 1; i < line.length && line[i] !== char; i += 1) {
            if (char === '"' && line[i] === '\\') i += 1;
          }
        }
      }
    }
    offset += raw.length;
  }
  return { lines, multiline };
}

function planEdit(source, snippet) {
  const { lines, multiline } = structuralLines(source);
  const starts = lines.filter(({ value }) => value.trim() === begin);
  const ends = lines.filter(({ value }) => value.trim() === end);
  const start = starts[0];
  const finish = ends[0];
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const entry = snippet.replaceAll('\n', newline);
  const managedShape = /^# >>> Education MCP >>>\r?\n\[mcp_servers\.education_study\]\r?\nurl = "http:\/\/127\.0\.0\.1:[0-9]+\/mcp"\r?\nhttp_headers = \{ Authorization = "Bearer [A-Za-z0-9_-]{32,128}" \}\r?\n# <<< Education MCP <<<$/u;
  const owned = starts.length === 1 && ends.length === 1 && start.offset < finish.offset;
  let replaceFrom = source.length;
  let replaceTo = source.length;
  let existing = '';
  if (owned) {
    replaceFrom = start.offset + Number(source[start.offset] === '\uFEFF');
    replaceTo = finish.offset + finish.value.length;
    existing = source.slice(replaceFrom, replaceTo);
  }
  const outside = lines.filter(({ offset }) => !owned || offset < start.offset || offset > finish.offset);
  const collision = outside.some(({ value }) => {
    if (/^\s*#/u.test(value)) return false;
    const keys = value.split('=', 1)[0].replace(/\\u([\da-f]{4})|\\U00([\da-f]{6})/giu,
      (_, short, long) => String.fromCharCode(Number.parseInt(short ?? long, 16)));
    return /\beducation_study\b/u.test(keys) || /^\s*["']?mcp_servers["']?\s*=/u.test(value);
  });
  const following = owned && outside.find(({ offset, value }) => offset > finish.offset && !/^\s*(#|$)/u.test(value));
  if (multiline || collision || (following && !/^\s*\[/u.test(following.value))
    || (owned ? !managedShape.test(existing) : starts.length || ends.length)) {
    return { conflict: true };
  }
  if (existing === entry) return { configured: true };
  const separator = source && source !== '\uFEFF' && !source.endsWith('\n') ? newline : '';
  const updated = owned ? source.slice(0, replaceFrom) + entry + source.slice(replaceTo)
    : source + separator + entry + newline;
  return { updated };
}

async function saveConfig(filename, previous, content) {
  const folder = path.dirname(filename);
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = path.join(folder, `.education-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, content, { flag: 'wx', mode: 0o600, flush: true });
    const current = await readConfig(filename);
    if (previous ? !current?.equals(previous) : current !== null) {
      throw new Error('La configuración de Codex cambió. Vuelve a intentar para conservar esos cambios.');
    }
    if (previous) await fs.rename(temporary, filename);
    else await fs.link(temporary, filename);
  } finally {
    await fs.unlink(temporary).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

async function checkConfig({ url, token, directory }, write) {
  const filename = configPath(directory);
  const supported = Boolean(directory) || process.platform === 'win32';
  const detected = directory ? false : await detectCodex();
  const status = { configured: false, detected, canConfigure: supported, configPath: filename };
  if (!supported) return { ...status, setupMessage: 'El asistente de Codex está disponible en Windows.' };
  if (!url || !token) return { ...status, setupMessage: 'Inicia el servidor para preparar el acceso a Codex.' };
  const snippet = codexConfigSnippet({ url, token });
  try {
    // Resolve a deliberately linked config file instead of replacing the link itself.
    const destination = await fs.realpath(filename).catch((error) => {
      if (error.code === 'ENOENT') return filename;
      throw error;
    });
    const current = await readConfig(destination);
    const edit = planEdit(current ? decoder.decode(current) : '', snippet);
    if (edit.conflict) return { ...status, canConfigure: false,
      setupMessage: `La configuración existente de Codex requiere un ajuste manual. ${manual}` };
    if (edit.configured) return { ...status, configured: true, setupMessage: restart };
    if (!write) return { ...status, setupMessage: detected ? 'Codex está disponible para configurar.'
      : `Codex no se detectó automáticamente. Puedes preparar la configuración para su próxima apertura. ${manual}` };
    await saveConfig(destination, current, edit.updated);
    return { ...status, configured: true, setupMessage: restart };
  } catch (error) {
    if (error.message?.startsWith('La configuración de Codex cambió.')) {
      return { ...status, setupMessage: error.message };
    }
    return { ...status, setupMessage: `Education no pudo ${write ? 'guardar' : 'leer'} la configuración de Codex. ${manual}` };
  }
}

function inspectCodexConfig(options) {
  return checkConfig(options, false);
}

function configureCodex(options) {
  const configured = configureQueue.then(() => checkConfig(options, true));
  configureQueue = configured.catch(() => {});
  return configured;
}

module.exports = { inspectCodexConfig, configureCodex, codexConfigSnippet };
