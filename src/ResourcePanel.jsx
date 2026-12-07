import { useEffect, useState } from 'react';
import { ArrowUpRight, FolderOpen, Paperclip, Pencil, BookOpen } from 'lucide-react';
import Markdown from 'react-markdown';
import { mediaUrl } from './api.js';
import { PdfPanel } from './PdfPanel.jsx';
import { OfficeDocument } from './OfficeDocument.jsx';
import { officeKind } from './course.js';

export function RichText({ children, openLink }) {
  return <div className="resource-text markdown"><Markdown skipHtml components={{
    a({ href, children: label }) {
      return openLink && /^https?:\/\//i.test(href ?? '')
        ? <button type="button" className="text-link" onClick={() => openLink(href)}>{label}</button>
        : <span>{label}</span>;
    },
    img: ({ alt }) => alt ? <span>{alt}</span> : null,
  }}>{children}</Markdown></div>;
}

function TextFile({ url, markdown, openLink }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal }).then((response) => {
      if (!response.ok) throw new Error('No se pudo leer el archivo de texto.');
      return response.text();
    }).then((text) => setResult({ text })).catch((error) => {
      if (!abort.signal.aborted) setResult({ error: error.message });
    });
    return () => abort.abort();
  }, [url]);
  if (!result) return <p className="resource-message" role="status">Cargando el archivo…</p>;
  if (result.error) return <p className="resource-message" role="alert">{result.error}</p>;
  return markdown ? <RichText openLink={openLink}>{result.text}</RichText> : <pre className="plain-file">{result.text}</pre>;
}

export function ResourcePanel({ item, value, onNote, onOpen, onRelink, openLink, readingPage, onPageChange }) {
  const [answer, setAnswer] = useState(false);
  const [editing, setEditing] = useState(false);
  if (item.type === 'note') {
    const note = value ?? item.body;
    return <div className="note-view">
      <div className="document-tools"><button className="secondary-button" type="button" onClick={() => setEditing(!editing)}>
        {editing ? <BookOpen size={14} /> : <Pencil size={14} />} {editing ? 'Ver Markdown' : 'Editar apunte'}
      </button></div>
      {editing ? <div className="notes-content"><textarea aria-label={item.title} placeholder="Escribe tus apuntes en Markdown…" autoFocus spellCheck value={note} onChange={(event) => onNote(item.id, event.target.value)} /></div>
        : <RichText openLink={openLink}>{note || 'Este apunte está vacío.'}</RichText>}
    </div>;
  }
  if (item.type === 'card') {
    return <div className="review">
      <div className="review-card" aria-live="polite"><span>{answer ? 'Respuesta' : 'Pregunta'}</span><RichText openLink={openLink}>{answer ? item.answer : item.body || item.title}</RichText></div>
      <div className="review-controls"><button className="secondary-button" type="button" onClick={() => setAnswer(!answer)}>{answer ? 'Ver pregunta' : 'Ver respuesta'}</button></div>
    </div>;
  }
  if (item.type === 'link') {
    return <div className="resource-block">
      {item.body && <RichText openLink={openLink}>{item.body}</RichText>}
      {item.url ? <button className="secondary-button" type="button" onClick={() => openLink(item.url)}><ArrowUpRight size={15} /> Abrir enlace</button> : <p className="resource-message">Agrega la dirección del enlace desde Contenido.</p>}
      <p className="resource-message">{item.url}</p>
    </div>;
  }
  if (item.type !== 'attachment') return <RichText openLink={openLink}>{item.body || 'Agrega una descripción breve desde Contenido.'}</RichText>;
  if (!item.available) return <div className="resource-block"><p>{item.file.name} está pendiente de vincular.</p><button className="secondary-button" type="button" onClick={() => onRelink(item.id)}><Paperclip size={15} /> Vincular archivo</button></div>;

  const url = mediaUrl(item.assetKey);
  const open = () => onOpen(item.assetKey);
  if (item.mime === 'application/pdf') return <PdfPanel key={item.file.name} url={url} title={item.title} onOpen={open} readingPage={readingPage} onPageChange={onPageChange} />;
  if (officeKind(item.file.name)) return <OfficeDocument key={item.file.name} item={item} onOpen={open} readingPage={readingPage} onPageChange={onPageChange} />;

  return <div className="document-view">
    <div className="document-tools"><button className="secondary-button" type="button" onClick={open}><FolderOpen size={14} /> Abrir archivo</button></div>
    {item.mime === 'text/markdown' || item.mime === 'text/plain'
      ? <TextFile key={item.file.name} url={url} markdown={item.mime === 'text/markdown'} openLink={openLink} />
      : item.mime.startsWith('audio/') ? <audio className="media-element" controls src={url} preload="metadata" />
      : item.mime.startsWith('video/') ? <video className="media-element" controls src={url} preload="metadata" />
      : item.mime.startsWith('image/') ? <img className="media-element" src={url} alt={item.title} />
      : <p className="resource-message">Usa Abrir archivo para consultar {item.file.name} en Windows.</p>}
  </div>;
}
