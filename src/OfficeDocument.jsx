import { useEffect, useState } from 'react';
import { FolderOpen, RotateCcw } from 'lucide-react';
import { request } from './api.js';
import { officeKind } from './course.js';
import { PdfPanel } from './PdfPanel.jsx';

export function OfficeDocument({ item, onOpen, compact = false, readingPage, onPageChange }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    request('previewOffice', { key: item.assetKey }).then((preview) => {
      if (active) setResult(preview);
    }).catch((error) => {
      if (active) setResult({ error: error.message });
    });
    return () => { active = false; };
  }, [item.assetKey, attempt]);

  if (result?.url) return <PdfPanel key={result.url} url={result.url} title={item.title} onOpen={onOpen} compact={compact}
    slide={officeKind(item.file.name) === 'powerpoint'} readingPage={readingPage} onPageChange={onPageChange} />;

  return <div className="document-view" data-office-status={result?.error ? 'error' : 'loading'}>
    {!compact && <div className="document-tools"><button className="secondary-button" type="button" onClick={onOpen}><FolderOpen size={14} /> Abrir archivo</button></div>}
    {result?.error ? <div className="office-preview-notice"><p role="alert">{result.error}</p>
      {!compact && <button className="secondary-button" type="button" onClick={() => { setResult(null); setAttempt((value) => value + 1); }}><RotateCcw size={14} /> Reintentar</button>}
    </div> : <p className="resource-message" role="status">Preparando la vista de lectura…</p>}
  </div>;
}
