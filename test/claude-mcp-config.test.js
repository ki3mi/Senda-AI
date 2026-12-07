import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import electron from 'electron';
import claude from '../electron/claude-mcp-config.cjs';
import http from '../electron/mcp-http.cjs';

const { configureClaudeMcpConfig, inspectClaudeMcpConfig, claudeMcpConfigSnippet } = claude;
const token = 'education-test-credentials-long-enough';
const url = 'http://127.0.0.1:38718/mcp';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'education-claude-'));
  t.after(async () => {
    const resolved = await fs.realpath(root);
    const temp = await fs.realpath(os.tmpdir());
    if (!path.basename(resolved).startsWith('education-claude-') || path.relative(temp, path.dirname(resolved))) {
      throw new Error('Ubicación temporal no válida.');
    }
    await fs.rm(resolved, { recursive: true, force: true });
  });
  return { url, token, directory: path.join(root, 'client'), profile: path.join(root, 'study'), executable: electron };
}

test('Claude Code registra HTTP autenticado sin cambiar el estado global existente', async (t) => {
  const options = await fixture(t);
  const filename = path.join(options.directory, '.claude.json');
  await fs.mkdir(path.dirname(filename));
  await fs.writeFile(filename, '\uFEFF{\r\n  "theme": "dark",\r\n  "mcpServers": {"other": {"command": "some.exe"}}\r\n}\r\n');
  const missing = await inspectClaudeMcpConfig('claude-code', options);
  assert.equal(missing.configured, false);
  const installed = await configureClaudeMcpConfig('claude-code', options);
  assert.equal(installed.configured, true);
  assert.equal(JSON.stringify(installed).includes(token), false);
  const first = await fs.readFile(filename, 'utf8');
  assert.ok(first.startsWith('\uFEFF'));
  assert.ok(first.includes('\r\n  "theme": "dark",\r\n'));
  const config = JSON.parse(first.slice(1));
  assert.deepEqual(config.mcpServers, { other: { command: 'some.exe' }, education_study: { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } });
  assert.equal((await configureClaudeMcpConfig('claude-code', options)).configured, true);
  assert.equal(await fs.readFile(filename, 'utf8'), first);
  const updatedUrl = 'http://127.0.0.1:38719/mcp';
  assert.equal((await configureClaudeMcpConfig('claude-code', { ...options, url: updatedUrl })).configured, true);
  assert.equal(JSON.parse((await fs.readFile(filename, 'utf8')).slice(1)).mcpServers.education_study.url, updatedUrl);
});

test('Claude conserva entradas personalizadas y archivos JSON dañados', async (t) => {
  const options = await fixture(t);
  const filename = path.join(options.directory, 'claude_desktop_config.json');
  await fs.mkdir(path.dirname(filename));
  for (const content of ['{"mcpServers":{"education_study":{"command":"personal.exe"}}}', '{"mcpServers":{},"mcpServers":{}}', '{"mcpServers":{']) {
    await fs.writeFile(filename, content);
    const status = await configureClaudeMcpConfig('claude-desktop', options);
    assert.equal(status.configured, false);
    assert.equal(status.canConfigure, false);
    assert.equal(await fs.readFile(filename, 'utf8'), content);
  }
  await assert.rejects(claudeMcpConfigSnippet('claude-desktop', { ...options, url: 'https://example.com/mcp' }));
  const manual = JSON.parse(await claudeMcpConfigSnippet('claude-desktop', options));
  const bridge = manual.mcpServers.education_study;
  assert.equal(bridge.command, electron);
  assert.ok(path.isAbsolute(bridge.args[0]));
  assert.equal(bridge.env.EDUCATION_MCP_URL, url);
  await fs.access(bridge.args[0]);
});

test('Claude Desktop usa Electron sin ventana para ejecutar el puente stdio', { timeout: 15_000 }, async (t) => {
  const options = await fixture(t);
  let calls = 0;
  const tools = new Map([['diagnostico', { name: 'diagnostico', run: () => ({ conectado: true }) }]]);
  const server = http.createMcpHttp({ token, tools, instructions: '', onRequest: () => { calls += 1; } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const configured = { ...options, url: `http://127.0.0.1:${server.address().port}/mcp` };
  const status = await configureClaudeMcpConfig('claude-desktop', configured);
  assert.equal(status.configured, true, status.setupMessage);
  const configuration = JSON.parse(await fs.readFile(status.configPath, 'utf8'));
  const { command, args, env } = configuration.mcpServers.education_study;
  const child = spawn(command, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const lines = createInterface({ input: child.stdout });
  const output = lines[Symbol.asyncIterator]();
  t.after(() => lines.close());

  async function send(method, params, id) {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    if (id !== undefined) {
      const line = await output.next();
      assert.equal(line.done, false, `El puente debe devolver una respuesta para ${method}.`);
      return JSON.parse(line.value);
    }
  }

  const init = await send('initialize', { protocolVersion: '2025-11-25' }, 1);
  assert.equal(init.result.protocolVersion, '2025-11-25');
  await send('notifications/initialized');
  assert.equal((await send('tools/list', {}, 2)).result.tools[0].name, 'diagnostico');
  assert.deepEqual((await send('tools/call', { name: 'diagnostico' }, 3)).result.structuredContent, { conectado: true });
  assert.equal(calls, 1);
  child.stdin.end();
  assert.equal((await once(child, 'exit'))[0], 0);
});
