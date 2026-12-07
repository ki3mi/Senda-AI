import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import officeModule from '../electron/office-preview.cjs';

const { OfficePreview } = officeModule;

test('comparte una sola vista válida y deja de reutilizarla al cambiar el archivo', async (t) => {
  const parent = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(parent, 'education-office-test-'));
  t.after(async () => {
    const resolved = await fs.realpath(directory);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('education-office-test-')) throw new Error('Directorio inesperado.');
    await fs.rm(resolved, { recursive: true, force: true });
  });
  const asset = { path: path.join(directory, 'vista.docx'), name: 'vista.docx' };
  let conversions = 0;
  const office = new OfficePreview(path.join(directory, 'cache'), async (source, work, kind) => {
    assert.equal(source, asset.path);
    assert.equal(kind, 'word');
    conversions += 1;
    const output = path.join(work, 'office.pdf');
    await fs.writeFile(output, '%PDF-1.7\n');
    return output;
  });
  await fs.writeFile(asset.path, 'Versión 1');
  const previews = await Promise.all([office.prepare(asset), office.prepare(asset)]);
  assert.equal(conversions, 1);
  assert.equal(previews[0].url, previews[1].url);
  assert.equal((await office.prepare(asset)).url, previews[0].url);
  await fs.appendFile(asset.path, ' corregida');
  assert.notEqual((await office.prepare(asset)).url, previews[0].url);
  assert.equal(conversions, 2);
  assert.equal(office.file('../vista'), null);
  await assert.rejects(office.prepare({ ...asset, name: 'vista.zip' }), /admite archivos/u);
});
