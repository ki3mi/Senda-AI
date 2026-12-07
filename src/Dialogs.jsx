import { useEffect, useId, useRef, useState } from 'react';
import { Check, Clipboard, FolderOpen, Paperclip, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { coursePrompt, TEXT_TYPES, TYPES } from './course.js';
import { MarkdownHelp } from './MarkdownHelp.jsx';

export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog className={`modal${wide ? ' modal-wide' : ''}`} ref={ref} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="modal-header"><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" aria-label="Cerrar diálogo" onClick={onClose}><X size={20} /></button></header>
    <div className="modal-content">{children}</div>
  </dialog>;
}

export function MetadataForm({ item, what, onSave, onDelete, children, editSubtopics = false }) {
  const [busy, setBusy] = useState(false);
  const [draftSubtopics, setDraftSubtopics] = useState(null);
  const nextKey = useRef(0);
  const subtopics = draftSubtopics ?? (item?.subtopics ?? []).map((topic) => ({ ...topic, key: topic.id }));
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    const values = { title: data.get('title'), description: data.get('description') };
    if (editSubtopics && draftSubtopics) values.subtopics = draftSubtopics.map(({ id, title }) => ({ id, title: title.trim() }));
    try { await onSave(values); }
    finally { setBusy(false); }
  }
  return <form className="edit-form" onSubmit={submit}>
    <label>Nombre {what}<input autoFocus name="title" required defaultValue={item?.title ?? ''} placeholder={what === 'del curso' ? 'Ej. Robótica desde cero' : 'Ej. Sensores y entradas'} /></label>
    <label>Descripción<textarea name="description" rows={4} defaultValue={item?.description ?? ''} placeholder="Describe brevemente qué se aprenderá." /></label>
    {editSubtopics && <fieldset className="subtopic-editor" disabled={busy}>
      <legend>Subtemas</legend>
      <p>Todos tienen el mismo peso. La clase se completa al terminar el último.</p>
      {subtopics.map((topic, index) => <div className="subtopic-editor-row" key={topic.key}>
        <label>Subtema {index + 1}<input required autoFocus={topic.autoFocus} value={topic.title}
          onChange={(event) => setDraftSubtopics(subtopics.map((entry) => entry.key === topic.key ? { ...entry, title: event.target.value } : entry))} /></label>
        <button className="icon-button close-button" type="button" aria-label={`Quitar subtema ${topic.title || index + 1}`}
          onClick={() => setDraftSubtopics(subtopics.filter((entry) => entry.key !== topic.key))}><Trash2 size={16} /></button>
      </div>)}
      <button className="secondary-button" type="button" onClick={() => {
        nextKey.current += 1;
        setDraftSubtopics([...subtopics, { key: `new-${nextKey.current}`, title: '', autoFocus: true }]);
      }}><Plus size={16} /> Agregar subtema</button>
    </fieldset>}
    <div className="form-actions">
      {onDelete && <button className="danger-button" type="button" onClick={onDelete}><Trash2 size={16} /> Eliminar clase</button>}
      {children}<button className="primary-button" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
    </div>
  </form>;
}

export function ItemForm({ item, onSave, onAttach }) {
  const [type, setType] = useState(item?.type ?? 'note');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try { await onSave({ id: item?.id, type, title: data.get('title'), body: data.get('body'), answer: data.get('answer'), url: data.get('url') }); }
    finally { setBusy(false); }
  }
  return <form className="edit-form" onSubmit={submit}>
    {!item && <label>Tipo<select value={type} onChange={(event) => setType(event.target.value)}>{TEXT_TYPES.map((key) => <option key={key} value={key}>{TYPES[key]}</option>)}</select></label>}
    <label>Título<input autoFocus name="title" required defaultValue={item?.title ?? ''} /></label>
    {type === 'link' && <label>URL<input name="url" required type="url" placeholder="https://" defaultValue={item?.url ?? ''} /></label>}
    <label>{type === 'card' ? 'Pregunta en Markdown' : 'Contenido en Markdown'}<textarea name="body" rows={5} defaultValue={item?.body ?? ''} /></label>
    {type === 'card' && <label>Respuesta en Markdown<textarea name="answer" rows={3} defaultValue={item?.answer ?? ''} /></label>}
    <MarkdownHelp />
    <div className="form-actions">
      {!item && onAttach && <button className="secondary-button" type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await onAttach(); } finally { setBusy(false); }
      }}><Paperclip size={16} /> Seleccionar archivo</button>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar elemento'}</button>
    </div>
  </form>;
}

export function ContentList({ items, onAdd, onAttach, onEdit, onDelete, onRelink, onOpen, onPrompt }) {
  return <>
    <div className="content-toolbar"><button className="primary-button" type="button" onClick={onAdd}><Plus size={16} /> Agregar elemento</button>
      <button className="secondary-button" type="button" onClick={onAttach}><Paperclip size={16} /> Adjuntar archivo</button>
      {onPrompt && <button className="secondary-button" type="button" onClick={onPrompt}><Clipboard size={16} /> Prompt de curso</button>}
    </div>
    {items.length ? <ul className="content-list">{items.map((item) => <li key={item.id}>
      <div><strong>{item.title}</strong><span>{TYPES[item.type]}{item.file?.name ? ` · ${item.file.name}` : ''}</span></div>
      <div className="button-row">
        {item.type === 'attachment' && (item.available
          ? <button className="icon-button" title="Abrir archivo" aria-label={`Abrir ${item.title}`} type="button" onClick={() => onOpen(item.assetKey)}><FolderOpen size={16} /></button>
          : <button className="secondary-button" type="button" onClick={() => onRelink(item.id)}><Paperclip size={14} /> Vincular</button>)}
        <button className="icon-button" title="Editar elemento" aria-label={`Editar ${item.title}`} type="button" onClick={() => onEdit(item)}><Pencil size={16} /></button>
        <button className="icon-button close-button" title="Eliminar elemento" aria-label={`Eliminar ${item.title}`} type="button" onClick={() => onDelete(item)}><Trash2 size={16} /></button>
      </div>
    </li>)}</ul> : <p className="empty-state">Agrega un apunte, una actividad, una tarjeta u otro material.</p>}
  </>;
}

export function PromptContent({ onImport, onError }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(coursePrompt); setCopied(true); }
    catch { onError('Selecciona el texto del prompt y cópialo con Ctrl+C.'); }
  }
  return <div className="edit-form"><p>Guarda la respuesta como JSON para crear el curso y sus clases. Usa un paquete ZIP para importar contenidos.</p>
    <textarea aria-label="Prompt de curso" value={coursePrompt} readOnly rows={12} spellCheck={false} />
    <div className="form-actions"><button className="secondary-button" type="button" onClick={copy}>{copied ? <Check size={16} /> : <Clipboard size={16} />}{copied ? 'Copiado' : 'Copiar prompt'}</button>
      <button className="primary-button" type="button" onClick={onImport}><Upload size={16} /> Importar JSON</button></div>
  </div>;
}

export function ConfirmAction({ message, label, onConfirm, onClose, danger = true }) {
  const [busy, setBusy] = useState(false);
  return <div className="edit-form"><p>{message}</p><div className="form-actions">
    <button className="secondary-button" type="button" onClick={onClose}>Cancelar</button>
    <button className={danger ? 'danger-button' : 'primary-button'} type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      try { await onConfirm(); } finally { setBusy(false); }
    }}>{label}</button>
  </div></div>;
}
