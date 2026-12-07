const { inspectCodexConfig, configureCodex, codexConfigSnippet } = require('./codex-config.cjs');
const { inspectJsonMcpConfig, configureJsonMcpConfig, jsonMcpConfigSnippet } = require('./json-mcp-config.cjs');
const { inspectClaudeMcpConfig, configureClaudeMcpConfig, claudeMcpConfigSnippet } = require('./claude-mcp-config.cjs');

const clients = {
  codex: { inspect: inspectCodexConfig, configure: configureCodex, snippet: codexConfigSnippet },
  opencode: {
    inspect: (options) => inspectJsonMcpConfig('opencode', options),
    configure: (options) => configureJsonMcpConfig('opencode', options),
    snippet: (options) => jsonMcpConfigSnippet('opencode', options),
  },
  'claude-code': {
    inspect: (options) => inspectClaudeMcpConfig('claude-code', options),
    configure: (options) => configureClaudeMcpConfig('claude-code', options),
    snippet: (options) => claudeMcpConfigSnippet('claude-code', options),
  },
  'claude-desktop': {
    inspect: (options) => inspectClaudeMcpConfig('claude-desktop', options),
    configure: (options) => configureClaudeMcpConfig('claude-desktop', options),
    snippet: (options) => claudeMcpConfigSnippet('claude-desktop', options),
  },
  gemini: {
    inspect: (options) => inspectJsonMcpConfig('gemini', options),
    configure: (options) => configureJsonMcpConfig('gemini', options),
    snippet: (options) => jsonMcpConfigSnippet('gemini', options),
  },
};

function mcpClient(id) {
  if (typeof id !== 'string' || !Object.hasOwn(clients, id)) throw new Error('Selecciona un cliente MCP compatible.');
  return clients[id];
}

async function clientStatuses(options, applied) {
  const entries = await Promise.all(Object.entries(clients).map(async ([id, client]) => {
    try {
      const { configured, detected, canConfigure, setupMessage, configPath } = applied?.id === id ? applied.state : await client.inspect(options);
      return [id, { configured, detected, canConfigure, setupMessage, configPath }];
    } catch {
      return [id, { configured: false, detected: false, canConfigure: false, setupMessage: 'No se pudo comprobar la configuración de este cliente. Puedes usar la configuración manual.' }];
    }
  }));
  return Object.fromEntries(entries);
}

module.exports = { mcpClient, clientStatuses };
