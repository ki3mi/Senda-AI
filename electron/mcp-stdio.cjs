const { createInterface } = require('node:readline');

const url = process.env.EDUCATION_MCP_URL;
const token = process.env.EDUCATION_MCP_TOKEN;
const address = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/mcp$/u.exec(url ?? '');

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function failure(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function relay() {
  let protocolVersion;
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    let request;
    try { request = JSON.parse(line); }
    catch { failure(null, -32700, 'JSON inválido.'); continue; }
    if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      failure(null, -32600, 'Solicitud MCP inválida.');
      continue;
    }
    const id = request.id;
    if (id !== undefined && typeof id !== 'string' && !Number.isInteger(id)) {
      failure(null, -32600, 'Identificador MCP inválido.');
      continue;
    }
    if (Buffer.byteLength(line) > 2 * 1024 * 1024) {
      if (id !== undefined) failure(id, -32600, 'La solicitud supera el tamaño que acepta Espacio de estudio.');
      continue;
    }

    try {
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` };
      if (protocolVersion && request.method !== 'initialize') headers['MCP-Protocol-Version'] = protocolVersion;
      const response = await fetch(url, { method: 'POST', headers, body: line, redirect: 'error', signal: AbortSignal.timeout(15_000) });
      if (id === undefined) continue;
      if (!response.ok) {
        const message = response.status === 401 ? 'Vuelve a configurar Claude Desktop en Ajustes → MCP.'
          : `Espacio de estudio rechazó la solicitud (HTTP ${response.status}).`;
        failure(id, -32000, message);
        continue;
      }
      const reply = await response.json();
      if (request.method === 'initialize') protocolVersion = reply.result?.protocolVersion;
      send(reply);
    } catch {
      if (id !== undefined) failure(id, -32000, 'No se pudo conectar con Espacio de estudio. Comprueba que el servidor MCP esté activo.');
    }
  }
}

if (!address || Number(address[1]) > 65535 || !/^[A-Za-z0-9_-]{32,128}$/u.test(token ?? '')) {
  process.stderr.write('La configuración local de Espacio de estudio no es válida.\n');
  process.exitCode = 1;
} else {
  relay().catch(() => {
    process.stderr.write('No se pudo iniciar el puente MCP de Espacio de estudio.\n');
    process.exitCode = 1;
  });
}
