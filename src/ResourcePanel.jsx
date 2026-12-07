import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, FolderOpen, Paperclip, Pencil, BookOpen, RotateCw } from 'lucide-react';
import { mediaUrl } from './api.js';
import { PdfPanel } from './PdfPanel.jsx';
import { OfficeDocument } from './OfficeDocument.jsx';
import { officeKind } from './course.js';
import { MarkdownHelp } from './MarkdownHelp.jsx';

const MarkdownReader = lazy(() => import('./RichText.jsx'));

function RichText(props) {
  return <Suspense fallback={<p className="resource-message" role="status">Cargando el visor Markdown…</p>}><MarkdownReader {...props} /></Suspense>;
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

function CardDeck({ cards, openLink }) {
  const [order, setOrder] = useState(null);
  const [position, setPosition] = useState(0);
  const [revealed, setRevealed] = useState(null);
  const [finished, setFinished] = useState(false);
  const remaining = new Map(cards.map((card) => [card.id, card]));
  const ordered = [];
  for (const id of order ?? []) {
    if (!remaining.has(id)) continue;
    ordered.push(remaining.get(id));
    remaining.delete(id);
  }
  ordered.push(...remaining.values());
  const index = Math.min(position, ordered.length - 1);
  const card = ordered[index];
  const answer = revealed === card?.id;

  function goTo(next) {
    setRevealed(null);
    if (next === ordered.length) setFinished(true);
    else {
      setPosition(next);
      setFinished(false);
    }
  }

  function restart() {
    const ids = ordered.map(({ id }) => id);
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const other = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[other]] = [ids[other], ids[i]];
    }
    if (ids.length > 1 && ids.every((id, i) => id === ordered[i].id)) [ids[0], ids[1]] = [ids[1], ids[0]];
    setOrder(ids);
    goTo(0);
  }

  if (!card) return null;
  const flip = () => setRevealed(answer ? null : card.id);
  return <div className="review">
    <div className="review-controls">
      <span role="status">{finished ? 'Ronda completada' : `${index + 1} de ${ordered.length}`}</span>
      <div className="review-navigation" role="group" aria-label="Navegar por las tarjetas">
        <button type="button" className="icon-button" aria-label="Tarjeta anterior" disabled={!finished && index === 0} onClick={() => goTo(finished ? index : index - 1)}><ChevronLeft size={17} /></button>
        <button type="button" className="icon-button" aria-label={index === ordered.length - 1 ? 'Terminar ronda' : 'Tarjeta siguiente'} disabled={finished} onClick={() => goTo(index + 1)}><ChevronRight size={17} /></button>
      </div>
    </div>
    {finished ? <div className="review-finished">
      <button type="button" className="primary-button" onClick={restart}><RotateCw size={15} /> Reiniciar</button>
    </div> : <article key={card.id} className="review-card" data-answer={answer} onClick={(event) => {
      if (!event.target.closest('button, a, input, summary') && !window.getSelection()?.toString()) flip();
    }}>
        <header className="review-card-top"><span>{answer ? 'Respuesta' : 'Pregunta'}</span>
          <button type="button" className="icon-button" aria-label={answer ? 'Ver pregunta' : 'Ver respuesta'} onClick={flip}><RotateCw size={15} /></button>
        </header>
        <div aria-live="polite"><div key={answer ? 'answer' : 'question'} className="review-face">
          <RichText openLink={openLink}>{answer ? card.answer || 'Esta tarjeta está pendiente de respuesta.' : card.body || card.title}</RichText>
        </div></div>
    </article>}
  </div>;
}

export function ResourcePanel({ item, value, onNote, onOpen, onRelink, openLink, readingPage, onPageChange }) {
  const [editing, setEditing] = useState(false);
  if (item.type === 'note') {
    const note = value ?? item.body;
    return <div className="note-view">
      <div className="document-tools"><button className="secondary-button" type="button" onClick={() => setEditing(!editing)}>
        {editing ? <BookOpen size={14} /> : <Pencil size={14} />} {editing ? 'Ver Markdown' : 'Editar apunte'}
      </button></div>
      {editing ? <><div className="notes-content"><textarea aria-label={item.title} placeholder="Escribe tus apuntes en Markdown…" autoFocus spellCheck value={note} onChange={(event) => onNote(item.id, event.target.value)} /></div><MarkdownHelp /></>
        : <RichText openLink={openLink}>{note || 'Este apunte está vacío.'}</RichText>}
    </div>;
  }
  if (item.type === 'card') {
    return <CardDeck cards={item.cards ?? [item]} openLink={openLink} />;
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
