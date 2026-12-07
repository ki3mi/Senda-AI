import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import config from '../electron/codex-config.cjs';

const url = 'http://127.0.0.1:38504/mcp';
const token = 'local_fixture_capability_education_study';

async function fixture(t, source) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'education-codex-test-'));
  const filename = path.join(directory, 'config.toml');
  t.after(async () => {
    await fs.rm(filename, { force: true });
    await fs.rmdir(directory);
  });
  if (source !== undefined) await fs.writeFile(filename, source);
  return { filename, options: { directory, url, token } };
}

test('configures the native Codex entry without changing existing integrations', async (t) => {
  const original = '\uFEFFmodel = "example"\r\n\r\n[mcp_servers.other]\r\ncommand = "npx"';
  const { filename, options } = await fixture(t, original);
  assert.equal((await config.inspectCodexConfig(options)).configured, false);
  const status = await config.configureCodex(options);
  assert.equal(status.configured, true);
  assert.doesNotMatch(JSON.stringify(status), new RegExp(token));
  assert.equal((await config.inspectCodexConfig(options)).configured, true);
  const expected = `${original}\r\n${config.codexConfigSnippet(options).replaceAll('\n', '\r\n')}\r\n`;
  assert.equal(await fs.readFile(filename, 'utf8'), expected);
  assert.equal((await config.configureCodex(options)).configured, true);
  assert.equal(await fs.readFile(filename, 'utf8'), expected);

  const another = '[mcp_servers.later]\r\ncommand = "tool"\r\n';
  await fs.appendFile(filename, another);
  const updated = { ...options, url: 'http://127.0.0.1:38505/mcp' };
  assert.equal((await config.configureCodex(updated)).configured, true);
  assert.equal(await fs.readFile(filename, 'utf8'), `${expected.replace(url, updated.url)}${another}`);
});

test('first configuration is safe to repeat concurrently and ignores TOML multiline strings', async (t) => {
  const { filename, options } = await fixture(t);
  const concurrent = await Promise.all([config.configureCodex(options), config.configureCodex(options)]);
  assert.deepEqual(concurrent.map(({ configured }) => configured), [true, true]);
  const managed = config.codexConfigSnippet(options);
  assert.equal(await fs.readFile(filename, 'utf8'), `${managed}\n`);

  const original = `developer_instructions = '''\n${managed}\n'''\n`;
  await fs.writeFile(filename, original);
  assert.equal((await config.configureCodex(options)).configured, true);
  assert.equal(await fs.readFile(filename, 'utf8'), `${original}${managed}\n`);
});

test('preserves manually configured entries and provides a fallback', async (t) => {
  const original = '["mcp_servers"."education\\u005fstudy"]\nurl = "http://127.0.0.1:12345/mcp"\n';
  const { filename, options } = await fixture(t, original);
  const status = await config.configureCodex(options);
  assert.equal(status.configured, false);
  assert.equal(status.canConfigure, false);
  assert.match(status.setupMessage, /manual/u);
  assert.equal(await fs.readFile(filename, 'utf8'), original);
  assert.throws(() => config.codexConfigSnippet({ ...options, url: 'http://192.168.0.2:1024/mcp' }));
  assert.throws(() => config.codexConfigSnippet({ ...options, url: 'http://127.0.0.1:70000/mcp' }));
  assert.throws(() => config.codexConfigSnippet({ ...options, token: '"\n[unexpected]' }));
});
