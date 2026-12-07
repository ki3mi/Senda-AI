import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FolderOpen } from 'lucide-react';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export function PdfPanel({ url, title, onOpen, compact = false, slide = false, readingPage, onPageChange }) {
  const canvasRef = useRef(null);
  const [document, setDocument] = useState(null);
  const [localPage, setLocalPage] = useState(1);
  const [status, setStatus] = useState('loading');
  const requestedPage = readingPage ?? localPage;
  const pageNumber = Math.min(requestedPage, document?.numPages ?? requestedPage);

  useEffect(() => {
    let active = true;
    let request;
    import('pdfjs-dist').then(({ getDocument, GlobalWorkerOptions }) => {
      if (!active) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      request = getDocument({ url, useWasm: false, isEvalSupported: false, useSystemFonts: true });
      return request.promise.then((pdf) => { if (active) setDocument(pdf); });
    }).catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      request?.destroy().catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    if (!document) return;
    let active = true;
    let rendering;
    const canvas = canvasRef.current;
    document.getPage(pageNumber).then((page) => {
      if (!active) return;
      const viewport = page.getViewport({ scale: compact ? .8 : Math.min(Math.max(window.devicePixelRatio, 1.5), 2) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      rendering = page.render({ canvas, viewport });
      return rendering.promise.then(() => { if (active) setStatus('ready'); });
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; rendering?.cancel(); };
  }, [document, pageNumber, compact]);

  function navigate(offset) {
    setStatus('loading');
    canvasRef.current?.closest('.panel-content')?.scrollTo({ top: 0 });
    (onPageChange ?? setLocalPage)(pageNumber + offset);
  }

  return (
    <div className="document-view" data-pdf-status={status}>
      {!compact && <div className="document-tools">
        <button className="secondary-button" type="button" onClick={onOpen}><FolderOpen size={14} /> Abrir archivo</button>
        {document && <div className="page-controls">
          <button type="button" className="icon-button" aria-label={slide ? 'Diapositiva anterior' : 'Página anterior'} disabled={pageNumber <= 1} onClick={() => navigate(-1)}><ChevronLeft size={16} /></button>
          <span>{pageNumber} de {document.numPages}</span>
          <button type="button" className="icon-button" aria-label={slide ? 'Diapositiva siguiente' : 'Página siguiente'} disabled={pageNumber >= document.numPages} onClick={() => navigate(1)}><ChevronRight size={16} /></button>
        </div>}
      </div>}
      <div className="pdf-view">
        {status === 'loading' && <p className="pdf-message" role="status">Cargando el documento…</p>}
        {status === 'error' && <p className="pdf-message" role="alert">No se pudo mostrar el PDF. Puedes abrir el archivo en Windows.</p>}
        <canvas ref={canvasRef} hidden={status !== 'ready'} role="img" aria-label={`${title}, ${slide ? 'diapositiva' : 'página'} ${pageNumber}`} />
      </div>
    </div>
  );
}
