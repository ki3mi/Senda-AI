import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Cable, Clipboard, Play, Square } from 'lucide-react';
import { request } from './api.js';
import { Modal } from './Dialogs.jsx';
import mcpGuide from '../docs/mcp.md?raw';

const GuideReader = lazy(() => import('./RichText.jsx'));
const clients = {
  codex: 'Codex',
  opencode: 'OpenCode',
  'claude-code': 'Claude Code',
  'claude-desktop': 'Claude Desktop',
  gemini: 'Gemini CLI',
};

export function McpSettings({ courses }) {
  const titleId = useId();
  const [client, setClient] = useState('codex');
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideError, setGuideError] = useState('');
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const pending = useRef(false);
  const requestVersion = useRef(0);

  useEffect(() => {
    let active = true;
    let timer;
    async function refresh() {
      if (!pending.current) {
        const version = ++requestVersion.current;
        try {
          const next = await request('mcpStatus');
          if (active && version === requestVersion.current) setStatus(next);
        } catch (failure) {
          if (active && version === requestVersion.current) setError(failure.message);
        }
      }
      if (active) timer = window.setTimeout(refresh, 2000);
    }
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  async function apply(action, payload) {
    if (pending.current) return;
    pending.current = true;
    requestVersion.current += 1;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      setStatus(await request(action, payload));
      if (action === 'mcpCopyClientConfig') setFeedback(`Configuración de ${clients[payload.client]} copiada. Combínala con tus ajustes y vuelve a abrir el cliente.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const clientStatus = status?.clients?.[client] ?? (client === 'codex' ? status : null);

  function changeClient(event) {
    setClient(event.target.value);
    setFeedback('');
    setError('');
  }

  function openGuide() {
    setGuideError('');
    setGuideOpen(true);
  }

  async function openGuideLink(url) {
    try { await request('openLink', { url }); }
    catch (failure) { setGuideError(failure.message); }
  }

  return <section className="settings-card mcp-settings" aria-labelledby={titleId}>
    <div className="mcp-heading">
      <h2 id={titleId}><Cable size={20} aria-hidden="true" /> MCP</h2>
      <button type="button" className="text-link" onClick={openGuide}><BookOpen size={15} aria-hidden="true" /> Guía MCP</button>
    </div>
    <p>Conecta un cliente de IA para estudiar con los cursos que habilites.</p>
    {!status && !error && <p role="status">Consultando el estado del servidor…</p>}
    {error && <p className="inline-notice error" role="alert">{error}</p>}
    {feedback && <p className="inline-notice" role="status">{feedback}</p>}
    {status && <>
      <div className="mcp-setting-group">
        <h3>Servidor local</h3>
        <div className="mcp-status" role="status">
          <span className="mcp-status-chip" data-active={status.running}><i aria-hidden="true" />{status.running ? 'Servidor activo' : 'Servidor detenido'}</span>
          {status.running && <span className="mcp-status-chip" data-active={status.connected}><i aria-hidden="true" />{status.connected ? 'Consulta recibida' : 'En espera de una consulta'}</span>}
        </div>
        <div className="button-row">
          <button type="button" className={status.running ? 'secondary-button' : 'primary-button'} disabled={busy}
            onClick={() => apply(status.running ? 'mcpStop' : 'mcpStart')}>
            {status.running ? <Square size={15} /> : <Play size={15} />}{status.running ? 'Detener servidor' : 'Iniciar servidor'}
          </button>
        </div>
      </div>
      <div className="mcp-setting-group">
        <label className="mcp-client-picker">Cliente de IA
          <select value={client} disabled={busy} onChange={changeClient}>
            {Object.entries(clients).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <div className="mcp-client-actions">
          <button type="button" className="secondary-button" disabled={busy || !status.running || !clientStatus || clientStatus.canConfigure === false}
            onClick={() => apply('mcpConfigureClient', { client })}><Cable size={16} /> Configurar {clients[client]}</button>
          {clientStatus && <span className="mcp-status-chip" data-active={clientStatus.configured} role="status">
            <i aria-hidden="true" />{clientStatus.configured ? 'Configurado' : 'Sin configurar'}
          </span>}
        </div>
        {clientStatus?.setupMessage && <p className="mcp-setup-message">{clientStatus.setupMessage}</p>}
        {status.running && clientStatus && <details className="mcp-manual" key={client}>
          <summary>Configuración manual</summary>
          {clientStatus.configPath && <p className="mcp-config-path"><code>{clientStatus.configPath}</code></p>}
          <p>Agrega la entrada MCP a la configuración existente del cliente. La copia incluye la credencial local.</p>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => apply('mcpCopyClientConfig', { client })}><Clipboard size={15} /> Copiar configuración</button>
        </details>}
      </div>
      <fieldset className="mcp-setting-group" disabled={busy}>
        <legend>Cursos habilitados</legend>
        <p>Los clientes conectados pueden consultar y registrar avance en los cursos seleccionados.</p>
        {!courses.length && <p>Crea o importa un curso para habilitarlo aquí.</p>}
        {courses.length > 0 && <div className="mcp-course-choices">{courses.map((course) => <label className="setting-toggle mcp-course-choice" key={course.id}>
          <input type="checkbox" checked={(status.enabledCourseIds ?? []).includes(course.id)}
            onChange={(event) => apply('mcpSetAccess', { courseId: course.id, enabled: event.target.checked })} />
          <span>{course.title}{course.suspended && <small>Suspendido</small>}</span>
        </label>)}</div>}
      </fieldset>
      <fieldset className="mcp-setting-group" disabled={busy}>
        <legend>Permiso adicional</legend>
        <label className="setting-toggle"><input type="checkbox" role="switch" checked={status.elevated}
          onChange={(event) => apply('mcpSetElevated', { enabled: event.target.checked })} /> Permitir creación y edición desde MCP</label>
        <p>Permite crear cursos, agregar o editar clases y guardar subtemas y materiales. El permiso sigue activo hasta que lo desactives.</p>
      </fieldset>
    </>}
    {guideOpen && <Modal title="Guía MCP" onClose={() => setGuideOpen(false)} wide>
      {guideError && <p className="inline-notice error" role="alert">{guideError}</p>}
      <Suspense fallback={<p role="status">Abriendo la guía…</p>}><GuideReader openLink={openGuideLink}>{mcpGuide}</GuideReader></Suspense>
    </Modal>}
  </section>;
}
