import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import jsonc from 'jsonc-parser';
import config from '../electron/json-mcp-config.cjs';

const url = 'http://127.0.0.1:48504/mcp';
const token = 'local_fixture_capability_education_study';

async function fixture(t, files = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'education-json-mcp-test-'));
  t.after(async () => {
    for (const name of ['opencode.json', 'opencode.jsonc', 'settings.json']) await fs.rm(path.join(directory, name), { force: true });
    await fs.rmdir(directory);
  });
  for (const [name, value] of Object.entries(files)) await fs.writeFile(path.join(directory, name), value);
  const read = (name) => fs.readFile(path.join(directory, name), 'utf8');
  return { options: { directory, url, token }, read };
}

const parse = (text) => jsonc.parse(text.replace(/^\uFEFF/u, ''));

test('OpenCode V2 uses Streamable HTTP with legacy MCP handshake and keeps other JSONC entries', async (t) => {
  const source = '\uFEFF{\r\n  // Conserva este modelo\r\n  "model": "example",\r\n  "mcp": { "servers": { "other": { "type": "remote", "url": "https://example.org/mcp" } } }\r\n}\r\n';
  const name = 'opencode.jsonc';
  const { options, read } = await fixture(t, { [name]: source });
  assert.equal((await config.inspectJsonMcpConfig('opencode', options)).configured, false);
  const status = await config.configureJsonMcpConfig('opencode', options);
  assert.equal(status.configured, true);
  assert.doesNotMatch(JSON.stringify(status), new RegExp(token));
  assert.equal((await config.inspectJsonMcpConfig('opencode', options)).configured, true);
  const written = await read(name);
  assert.ok(written.startsWith('\uFEFF'));
  assert.match(written, /\/\/ Conserva este modelo\r\n/u);
  assert.equal(parse(written).mcp.servers.other.url, 'https://example.org/mcp');
  assert.deepEqual(parse(written).mcp.servers.education_study, {
    type: 'remote', url, headers: { Authorization: `Bearer ${token}` }, oauth: false, protocol: 'legacy', codemode: false,
  });
  await config.configureJsonMcpConfig('opencode', options);
  assert.equal(await read(name), written);
});

test('OpenCode V1 keeps flat MCP settings, including a different server named servers', async (t) => {
  const name = 'opencode.json';
  const { options, read } = await fixture(t, { [name]: '{"mcp":{"servers":{"type":"local","command":["test"]}}}' });
  assert.equal((await config.configureJsonMcpConfig('opencode', options)).configured, true);
  const settings = parse(await read(name));
  assert.equal(settings.mcp.servers.type, 'local');
  assert.equal(settings.mcp.education_study.enabled, true);
  assert.equal(settings.mcp.education_study.protocol, undefined);
  const snippet = parse(await config.jsonMcpConfigSnippet('opencode', options));
  assert.deepEqual(snippet.mcp.education_study, settings.mcp.education_study);
});

test('Gemini CLI uses httpUrl and an authorization header, without accepting tools as trusted', async (t) => {
  const { options, read } = await fixture(t, { 'settings.json': '{"general":{"preferredEditor":"example"}}\n' });
  const runs = await Promise.all([config.configureJsonMcpConfig('gemini', options), config.configureJsonMcpConfig('gemini', options)]);
  assert.ok(runs.every(({ configured }) => configured));
  const settings = JSON.parse(await read('settings.json'));
  assert.equal(settings.general.preferredEditor, 'example');
  assert.deepEqual(settings.mcpServers.education_study, { httpUrl: url, headers: { Authorization: `Bearer ${token}` } });
  const next = { ...options, url: 'http://127.0.0.1:48505/mcp', token: 'new_local_fixture_capability_education_study' };
  assert.equal((await config.configureJsonMcpConfig('gemini', next)).configured, true);
  assert.deepEqual(JSON.parse(await read('settings.json')).mcpServers.education_study,
    { httpUrl: next.url, headers: { Authorization: `Bearer ${next.token}` } });
});

test('configuration conflicts and invalid files are untouched and the clipboard fragment validates credentials', async (t) => {
  const manual = '{"mcpServers":{"education_study":{"httpUrl":"https://example.org/mcp"}}}';
  const invalid = '{"mcp":{"servers":{"one":{},"one":{}}}}';
  const { options, read } = await fixture(t, { 'settings.json': manual, 'opencode.json': invalid });
  for (const client of ['gemini', 'opencode']) {
    const status = await config.configureJsonMcpConfig(client, options);
    assert.equal(status.configured, false);
    assert.equal(status.canConfigure, false);
    assert.match(status.setupMessage, /manualmente/u);
  }
  assert.equal(await read('settings.json'), manual);
  assert.equal(await read('opencode.json'), invalid);
  await assert.rejects(config.jsonMcpConfigSnippet('gemini', { ...options, url: 'http://192.168.0.4:48504/mcp' }), /credencial/u);
  await assert.rejects(config.jsonMcpConfigSnippet('opencode', { ...options, token: 'short' }), /credencial/u);
});
