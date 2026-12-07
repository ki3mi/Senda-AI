const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { applyEdits, getNodeValue, modify, parseTree } = require('jsonc-parser');

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

async function readExisting(filename) {
  try {
    return await fs.readFile(filename);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function duplicateKeys(node) {
  if (node.type === 'object') {
    const keys = new Set();
    for (const { children: [key] } of node.children ?? []) {
      if (keys.has(key.value)) return true;
      keys.add(key.value);
    }
  }
  return node.children?.some(duplicateKeys) ?? false;
}

async function readJsonConfig(filename, { allowComments = true } = {}) {
  const destination = await fs.realpath(filename).catch((error) => {
    if (error.code === 'ENOENT') return filename;
    throw error;
  });
  const original = await readExisting(destination);
  try {
    const raw = original === null ? '{}' : decoder.decode(original);
    const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
    const source = raw.slice(bom.length);
    const errors = [];
    const tree = parseTree(source, errors, { allowTrailingComma: allowComments, disallowComments: !allowComments });
    if (errors.length || tree?.type !== 'object' || duplicateKeys(tree)) throw new Error('Formato de configuración inválido.');
    const data = allowComments ? getNodeValue(tree) : JSON.parse(source);
    return { filename: destination, original, source, tree, data, bom };
  } catch {
    throw Object.assign(new Error('El archivo de configuración debe contener un único objeto JSON válido sin claves repetidas.'), { code: 'INVALID_MCP_CONFIG' });
  }
}

function patchJsonConfig({ source, original, bom }, location, value) {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const indentation = /^([ \t]+)"/m.exec(source)?.[1];
  const formattingOptions = { insertSpaces: !indentation?.includes('\t'), tabSize: Math.min(8, indentation?.length ?? 2), eol };
  const updated = applyEdits(source, modify(source, location, value, { formattingOptions }));
  return bom + updated + (original === null ? eol : '');
}

async function writeJsonConfig(filename, original, updated) {
  const folder = path.dirname(filename);
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = path.join(folder, `.education-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, updated, { flag: 'wx', mode: 0o600, flush: true });
    const current = await readExisting(filename);
    if (original ? !current?.equals(original) : current !== null) {
      throw Object.assign(new Error('La configuración cambió. Vuelve a intentar para conservar esos cambios.'), { code: 'CHANGED_MCP_CONFIG' });
    }
    if (original) await fs.rename(temporary, filename);
    else await fs.link(temporary, filename);
  } finally {
    await fs.unlink(temporary).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

module.exports = { readJsonConfig, patchJsonConfig, writeJsonConfig };
