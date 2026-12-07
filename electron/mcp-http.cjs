const http = require('node:http');
const { timingSafeEqual } = require('node:crypto');

const loopback = '127.0.0.1';
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const maxBodyBytes = 2 * 1024 * 1024;
const tooLarge = Symbol('request too large');

function send(res, status, payload) {
  if (res.destroyed) return;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (payload) res.setHeader('Content-Type', 'application/json');
  res.writeHead(status).end(payload ? JSON.stringify(payload) : undefined);
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

async function readMessage(req) {
  const chunks = [];
  let size = 0;
  // Leave the socket open long enough to send a 413 on oversized requests.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) return tooLarge;
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}

function createMcpHttp({ token, tools, instructions, onRequest }) {
  const authorization = Buffer.from(`Bearer ${token}`);
  const server = http.createServer({ requestTimeout: 15_000, headersTimeout: 10_000, keepAliveTimeout: 1_000 }, async (req, res) => {
    if (req.url !== '/mcp') return send(res, 404);
    const host = `${loopback}:${server.address()?.port}`;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) return send(res, 403);
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== authorization.length || !timingSafeEqual(supplied, authorization)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return send(res, 401);
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return send(res, 405);
    }
    const version = req.headers['mcp-protocol-version'];
    if (version && !versions.includes(version)) return send(res, 400, rpcError(null, -32600, 'Versión MCP no compatible.'));
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return send(res, 415);
    if (Number(req.headers['content-length']) > maxBodyBytes) {
      res.setHeader('Connection', 'close');
      return send(res, 413);
    }

    let message;
    try { message = await readMessage(req); }
    catch { return send(res, 400, rpcError(null, -32700, 'JSON inválido.')); }
    if (message === tooLarge) {
      res.setHeader('Connection', 'close');
      return send(res, 413);
    }
    const id = message?.id;
    const hasId = id !== undefined;
    if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string'
      || (hasId && typeof id !== 'string' && !Number.isInteger(id))) return send(res, 400, rpcError(null, -32600, 'Solicitud inválida.'));
    if (!hasId) return send(res, 202);
    const reply = (result) => send(res, 200, { jsonrpc: '2.0', id, result });

    switch (message.method) {
      case 'initialize': {
        const requested = message.params?.protocolVersion;
        if (typeof requested !== 'string') return send(res, 200, rpcError(id, -32602, 'Falta la versión MCP del cliente.'));
        return reply({
          protocolVersion: versions.includes(requested) ? requested : versions[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'education', title: 'Espacio de estudio', version: '1.0.0' },
          instructions,
        });
      }
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: [...tools.values()].map(({ run, ...tool }) => tool) });
      case 'tools/call': {
        const tool = tools.get(message.params?.name);
        if (!tool) return send(res, 200, rpcError(id, -32602, 'Herramienta desconocida.'));
        try {
          const result = tool.run(message.params.arguments ?? {});
          onRequest();
          return reply({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result });
        } catch (error) {
          const text = error instanceof Error && !error.code ? error.message : 'No se pudo completar la acción en Espacio de estudio.';
          return reply({ content: [{ type: 'text', text }], isError: true });
        }
      }
      default: return send(res, 200, rpcError(id, -32601, 'Método no disponible.'));
    }
  });
  return server;
}

module.exports = { createMcpHttp, loopback };
