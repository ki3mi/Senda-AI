import { useEffect, useRef, useState } from 'react';
import { FileText, Plus, RotateCcw, Search, X } from 'lucide-react';
import { mediaUrl } from './api.js';
import { officeKind, TYPES } from './course.js';
import { OfficeDocument } from './OfficeDocument.jsx';
import { PdfPanel } from './PdfPanel.jsx';
import { resultSections, searchResources, searchScope } from './resource-search.js';

export function ResourceFinder({ course, groups, layout, dragging, onClose, onReset, bindDrag }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [scope, setScope] = useState('all');
  const [hovered, setHovered] = useState(null);
  const [previewId, setPreviewId] = useState(null);
  const input = useRef(null);
  const results = searchResources(groups, { query, type, scope });
  const matches = results.flatMap((section) => section.items);
  const preview = dragging ? undefined : matches.find(({ item }) => item.id === previewId);

  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (!hovered || dragging) return;
    const timer = setTimeout(() => setPreviewId(hovered), 170);
    return () => clearTimeout(timer);
  }, [hovered, dragging]);

  return <section id="resource-finder" className="resource-finder" aria-label="Buscador del curso" role="dialog"
    data-drag-hidden={dragging ? 'true' : undefined}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && !dragging) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }}>
    <header className="finder-header">
      <div><h2>Agregar panel</h2><p>{course.title}</p></div>
      <button type="button" className="icon-button" aria-label="Cerrar buscador" onClick={onClose}><X size={19} /></button>
    </header>
    <div className="finder-controls">
      <label className="finder-query"><Search size={17} /><input ref={input} type="search" aria-label="Buscar en el curso" placeholder="Busca una clase, un resumen, un archivo…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="finder-filters">
        <label>Tipo<select aria-label="Tipo" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="all">Todos</option>{Object.entries(resultSections).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
        <label>Origen<select aria-label="Origen" value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="all">Todo el curso</option>{groups.map((group) => <option key={searchScope(group)} value={searchScope(group)}>{group.title}</option>)}
        </select></label>
      </div>
    </div>
    <div className="finder-body">
      <div className="finder-results" aria-label="Resultados" onPointerLeave={() => setHovered(null)}>
        {results.length ? results.map((section) => <section key={section.type} className="finder-section">
          <h3>{section.title}</h3>
          <ul>{section.items.map(({ item, source }) => {
            const status = layout.find((panel) => panel.id === item.id)?.status;
            const actionable = status !== 'open' && status !== 'minimized';
            return <li className="finder-result" key={item.id} onPointerEnter={() => setHovered(item.id)} onFocus={() => setHovered(item.id)} data-previewed={preview?.item.id === item.id || undefined}>
              <button type="button" className="finder-result-open" disabled={!actionable} {...(actionable ? bindDrag(item) : {})}>
                <Plus size={14} /><span><strong>{item.title}</strong><small>{item.cards ? `${item.cards.length} ${item.cards.length === 1 ? 'tarjeta' : 'tarjetas'}` : source}{status === 'minimized' ? ' · En la barra inferior' : status === 'open' ? ' · Abierto' : ''}</small></span>
              </button>
            </li>;
          })}</ul>
        </section>) : <p className="finder-empty">No hay resultados para esta búsqueda.</p>}
      </div>
      <section className="finder-preview" aria-label="Vista previa" aria-live="polite">
        {preview ? <ResourcePreview key={preview.item.id} {...preview} /> : <div className="finder-preview-empty"><FileText size={22} /><p>Señala o enfoca un resultado para ver su contenido.</p></div>}
      </section>
    </div>
    <footer className="finder-footer"><span>{matches.length} {matches.length === 1 ? 'resultado' : 'resultados'}</span>
      <button type="button" className="text-link" onClick={onReset}><RotateCcw size={14} /> Restablecer distribución</button>
    </footer>
  </section>;
}

function ResourcePreview({ item, source }) {
  const file = item.file;
  const url = item.available ? mediaUrl(item.assetKey) : null;
  const inText = item.mime === 'text/plain' || item.mime === 'text/markdown';
  return <>
    <div className="finder-preview-header"><span>{TYPES[item.type]} · {source}</span><h3>{item.title}</h3>{file && file.name !== item.title && <p>{file.name}</p>}</div>
    {item.cards && <ol className="finder-preview-copy">{item.cards.map(({ id, title }) => <li key={id}>{title}</li>)}</ol>}
    {item.body && <p className="finder-preview-copy">{item.body}</p>}
    {item.answer && <p className="finder-preview-copy"><strong>Respuesta:</strong> {item.answer}</p>}
    {item.url && <p className="finder-preview-copy">{item.url}</p>}
    {file && !url && <p className="finder-preview-copy">Archivo pendiente de vincular.</p>}
    {url && item.mime === 'application/pdf' && <PdfPanel url={url} title={item.title} compact />}
    {url && officeKind(file.name) && <OfficeDocument item={item} compact />}
    {url && inText && <TextSnippet url={url} />}
    {url && item.mime.startsWith('image/') && <img className="finder-preview-image" src={url} alt={item.title} />}
    {url && item.mime.startsWith('video/') && <video className="finder-preview-image" src={url} muted preload="metadata" aria-label={item.title} />}
    {url && item.mime.startsWith('audio/') && <audio className="finder-preview-audio" src={url} controls preload="none" aria-label={item.title} />}
  </>;
}

function TextSnippet({ url }) {
  const [text, setText] = useState(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { headers: { Range: 'bytes=0-4095' }, signal: abort.signal }).then((response) => {
      if (!response.ok) throw new Error('Vista previa no disponible.');
      return response.text();
    }).then((content) => { if (!abort.signal.aborted) setText(content); }).catch(() => {
      if (!abort.signal.aborted) setText('Vista previa no disponible.');
    });
    return () => abort.abort();
  }, [url]);
  return <p className="finder-preview-copy">{text === null ? 'Cargando el extracto…' : text || 'El archivo está vacío.'}</p>;
}
