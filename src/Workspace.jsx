import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Check, ChevronDown, ChevronRight, FileText, Link,
  Layers, LayoutGrid, Maximize2, Minimize2, Minus, NotebookPen, PanelBottom, Plus, X,
} from 'lucide-react';
import { ResourcePanel } from './ResourcePanel.jsx';
import {
  addPanel, columnsForWidth, fitLayout, GAP, movePanel,
  resizePanel, ROW_HEIGHT, setPanelStatus, startingPanels,
} from './layout.js';
import { courseGroups, TYPES } from './course.js';
import { ResourceFinder } from './ResourceFinder.jsx';
import { SubtopicChecklist } from './SubtopicProgress.jsx';
import { useMotionDuration, usePanelMotion } from './panel-motion.js';

const panelIcons = { attachment: FileText, note: NotebookPen, card: Layers, link: Link };
const operations = { move: movePanel, resize: resizePanel };
const resizeAreas = {
  nw: 'la esquina superior izquierda', ne: 'la esquina superior derecha',
  sw: 'la esquina inferior izquierda', se: 'la esquina inferior derecha',
  n: 'el borde superior', s: 'el borde inferior', w: 'el borde izquierdo', e: 'el borde derecho',
};
const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function Workspace({ course, lesson, initialLayout, animations, onLayout, onNote, onOpen, onRelink, openLink, onBack, onContent, onMark, onEdit }) {
  const [savedLayout, setSavedLayout] = useState(() => initialLayout ?? startingPanels(lesson));
  const [drafts, setDrafts] = useState({});
  const [readingPages, setReadingPages] = useState({});
  const [width, setWidth] = useState(1040);
  const [preview, setPreview] = useState(null);
  const [interaction, setInteraction] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [finderOpen, setFinderOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const workspaceRef = useRef(null);
  const gridRef = useRef(null);
  const menuRef = useRef(null);
  const gesture = useRef(null);
  const finderDragged = useRef(false);
  const columns = columnsForWidth(width);
  const groups = useMemo(() => courseGroups(course), [course]);
  const resources = useMemo(() => new Map(groups.flatMap((group) => group.items.map((item) => [item.id, item]))), [groups]);
  const confirmed = useMemo(() => fitLayout(savedLayout.filter((panel) => resources.has(panel.id)), columns), [savedLayout, columns, resources]);
  const layout = preview ?? confirmed;
  const completed = course.completed.includes(lesson.id);
  usePanelMotion(gridRef, layout, interaction, animations);

  function applyLayout(next, message) {
    setSavedLayout(next);
    onLayout(next);
    if (message) setNotice(message);
  }

  const endGesture = useCallback((message = '') => {
    const current = gesture.current;
    if (!current) return;
    gesture.current = null;
    if (current.handle.hasPointerCapture(current.pointerId)) {
      current.handle.releasePointerCapture(current.pointerId);
    }
    setPreview(null);
    setInteraction(null);
    if (message) setNotice(message);
  }, []);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    let previousWidth = 0;
    const measure = () => {
      const nextWidth = grid.clientWidth;
      if (previousWidth === nextWidth || !nextWidth) return;
      previousWidth = nextWidth;
      endGesture();
      setWidth(nextWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [endGesture]);

  useEffect(() => {
    function cancelWithEscape(event) {
      if (event.key !== 'Escape' || !gesture.current) return;
      event.preventDefault();
      endGesture('Cambio de distribución cancelado.');
    }
    window.addEventListener('keydown', cancelWithEscape);
    return () => window.removeEventListener('keydown', cancelWithEscape);
  }, [endGesture]);

  function describeLayoutChange(id, type, before, after) {
    const title = resources.get(id).title;
    const minimized = after.filter((panel, index) => panel.status === 'minimized' && before[index].status === 'open');
    const change = type === 'move' ? `Panel de ${title.toLowerCase()} reubicado.` : `Tamaño de ${title.toLowerCase()} actualizado.`;
    return minimized.length
      ? `${change} En la barra inferior: ${minimized.map((panel) => resources.get(panel.id).title).join(', ')}.`
      : change;
  }

  function bindHandle(id, type, edge) {
    return {
      onPointerDown(event) {
        if (gesture.current || !event.isPrimary || event.button !== 0) return;
        const handle = event.currentTarget;
        handle.focus({ preventScroll: true });
        handle.setPointerCapture(event.pointerId);
        gesture.current = {
          id, type, handle, pointerId: event.pointerId,
          x: event.clientX, y: event.clientY, scrollY: workspaceRef.current.scrollTop,
          before: confirmed, next: confirmed, dx: 0, dy: 0,
        };
        setInteraction({ id, type });
      },
      onPointerMove(event) {
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId || current.handle !== event.currentTarget) return;
        const dx = Math.round((event.clientX - current.x) / ((width + GAP) / columns));
        const dy = Math.round((event.clientY - current.y + workspaceRef.current.scrollTop - current.scrollY) / (ROW_HEIGHT + GAP));
        if (current.dx === dx && current.dy === dy) return;
        current.dx = dx;
        current.dy = dy;
        current.next = operations[type](current.before, id, dx, dy, columns, edge);
        setPreview(current.next);
      },
      onPointerUp(event) {
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId || current.handle !== event.currentTarget) return;
        endGesture();
        if (current.next !== current.before) {
          applyLayout(current.next, describeLayoutChange(id, type, current.before, current.next));
        }
      },
      onPointerCancel(event) {
        if (gesture.current?.pointerId === event.pointerId) endGesture('Cambio de distribución cancelado.');
      },
      onLostPointerCapture(event) {
        if (gesture.current?.pointerId === event.pointerId) endGesture();
      },
      onKeyDown(event) {
        const step = steps[event.key];
        if (!step || gesture.current) return;
        event.preventDefault();
        const next = operations[type](confirmed, id, ...step, columns, edge);
        if (next !== confirmed) applyLayout(next, describeLayoutChange(id, type, confirmed, next));
      },
    };
  }

  function changeStatus(id, status) {
    if (gesture.current) return;
    if (finderOpen) setFinderOpen(false);
    const title = resources.get(id).title;
    const label = { open: 'abierto', closed: 'cerrado', minimized: 'minimizado' }[status];
    applyLayout(setPanelStatus(confirmed, id, status, columns), `Panel de ${title.toLowerCase()} ${label}.`);
    requestAnimationFrame(() => {
      const target = status === 'open'
        ? gridRef.current?.querySelector(`[data-panel="${CSS.escape(id)}"] .drag-handle`)
        : status === 'minimized'
          ? document.getElementById(`restore-${id}`)
          : menuRef.current;
      target?.focus({ preventScroll: status !== 'open' });
    });
  }

  function resetLayout() {
    setFinderOpen(false);
    endGesture();
    applyLayout(startingPanels(lesson), 'Distribución inicial recuperada.');
    menuRef.current?.focus();
  }

  function closeFinder() {
    endGesture();
    setFinderOpen(false);
    menuRef.current?.focus({ preventScroll: true });
  }

  function showResource(item) {
    if (gesture.current) return;
    const existing = confirmed.find((panel) => panel.id === item.id);
    if (existing?.status === 'minimized' || existing?.status === 'open') return;
    setFinderOpen(false);
    applyLayout(addPanel(confirmed, item.id, columns), `${item.title} abierto.`);
    requestAnimationFrame(() => gridRef.current?.querySelector(`[data-panel="${CSS.escape(item.id)}"] .drag-handle`)?.focus());
  }

  function finderDropPoint(event) {
    const grid = gridRef.current.getBoundingClientRect();
    const viewport = workspaceRef.current.getBoundingClientRect();
    if (event.clientX < grid.left || event.clientX >= grid.right || event.clientY < Math.max(grid.top, viewport.top)
      || event.clientY >= Math.min(grid.bottom, viewport.bottom)) return null;
    return {
      x: Math.floor((event.clientX - grid.left) / ((width + GAP) / columns)),
      y: Math.floor((event.clientY - grid.top) / (ROW_HEIGHT + GAP)),
    };
  }

  function bindFinderDrag(item) {
    return {
      onPointerDown(event) {
        if (gesture.current || !event.isPrimary || event.button !== 0) return;
        finderDragged.current = false;
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        const base = addPanel(confirmed, item.id, columns);
        gesture.current = { id: item.id, type: 'add', handle, pointerId: event.pointerId,
          x: event.clientX, y: event.clientY, before: confirmed, base,
          placement: base.find((panel) => panel.id === item.id), next: null, started: false };
      },
      onPointerMove(event) {
        const current = gesture.current;
        if (!current || current.handle !== event.currentTarget || current.pointerId !== event.pointerId) return;
        if (!current.started) {
          if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return;
          current.started = true;
          finderDragged.current = true;
          setInteraction({ id: item.id, type: 'add' });
        }
        const point = finderDropPoint(event);
        if (!point) {
          current.point = null;
          current.next = null;
          setPreview(null);
          return;
        }
        if (current.point?.x === point.x && current.point.y === point.y) return;
        current.point = point;
        current.next = movePanel(current.base, item.id, point.x - current.placement.x, point.y - current.placement.y, columns);
        setPreview(current.next);
      },
      onPointerUp(event) {
        const current = gesture.current;
        if (!current || current.handle !== event.currentTarget || current.pointerId !== event.pointerId) return;
        const dropped = current.started && current.next && finderDropPoint(event);
        endGesture();
        if (dropped) applyLayout(current.next, `${item.title} abierto.`);
      },
      onPointerCancel(event) {
        if (gesture.current?.pointerId === event.pointerId) endGesture();
      },
      onLostPointerCapture(event) {
        if (gesture.current?.pointerId === event.pointerId) endGesture();
      },
      onClick(event) {
        if (event.detail === 0 || !finderDragged.current) showResource(item);
      },
    };
  }

  function content(id) {
    const item = resources.get(id);
    return <ResourcePanel key={id} item={item} value={drafts[id]} onOpen={onOpen} onRelink={onRelink} openLink={openLink}
      readingPage={readingPages[id] ?? 1} onPageChange={(page) => setReadingPages((current) => ({ ...current, [id]: page }))}
      onNote={(itemId, body) => {
        setDrafts((current) => ({ ...current, [itemId]: body }));
        onNote(itemId, body);
      }} />;
  }

  const minimized = layout.filter((panel) => panel.status === 'minimized');
  const open = layout.filter((panel) => panel.status === 'open');

  return (
    <>
      <main className="workspace" ref={workspaceRef}>
        <div className="workspace-heading">
          <div>
            <div className="breadcrumb"><button className="text-link" type="button" onClick={onBack}><ArrowLeft size={14} /> {course.title}</button><ChevronRight size={14} /><span>Clase {course.lessons.findIndex((entry) => entry.id === lesson.id) + 1}</span></div>
            <h1>{lesson.title}</h1>
            {lesson.description && <p>{lesson.description}</p>}
          </div>
          <div className="workspace-actions">
            <button className="secondary-button" type="button" onClick={onContent}>Contenido</button>
            <button className={completed ? 'secondary-button' : 'primary-button'} type="button" onClick={() => onMark(!completed)}><Check size={15} /> {completed ? 'Marcar pendiente' : 'Completar clase'}</button>
            <button type="button" className="secondary-button" ref={menuRef} aria-expanded={finderOpen} aria-controls="resource-finder" onClick={() => finderOpen ? closeFinder() : setFinderOpen(true)}>
              <LayoutGrid size={17} /> Agregar panel <ChevronDown size={15} />
            </button>
          </div>
          {finderOpen && <ResourceFinder course={course} groups={groups} layout={confirmed} dragging={interaction?.type === 'add'} onClose={closeFinder}
            onReset={resetLayout} bindDrag={bindFinderDrag} />}
        </div>

        <SubtopicChecklist course={course} lesson={lesson} onMark={onMark} onEdit={onEdit} />

        <div className="workspace-tip" id="grid-help">
          Arrastra el título para mover un panel o su perímetro para cambiar el tamaño.
        </div>

        <section
          ref={gridRef}
          className="workspace-grid"
          aria-label="Cuadrícula de la clase"
          aria-describedby="grid-help"
          data-columns={columns}
          data-gesture={interaction?.type}
          style={{ '--columns': columns, '--row-height': `${ROW_HEIGHT}px`, '--gap': `${GAP}px` }}
        >
          {open.map((panel) => {
            const { id, x, y, w, h } = panel;
            const item = resources.get(id);
            if (!item) return null;
            const title = item.title;
            const provisional = interaction?.type === 'add' && interaction.id === id;
            return (
              <article
                key={id}
                className="study-panel"
                aria-label={title}
                data-panel={id}
                data-provisional={provisional || undefined}
                data-active={interaction?.id === id ? 'true' : undefined}
                style={{ gridColumn: `${x + 1} / span ${w}`, gridRow: `${y + 1} / span ${h}` }}
              >
                <PanelHeader item={item} move={provisional ? undefined : bindHandle(id, 'move')}>{!provisional && <>
                  <button type="button" className="icon-button" onClick={() => changeStatus(id, 'minimized')} title={`Minimizar ${title}`} aria-label={`Minimizar ${title}`}>
                    <Minus size={17} />
                  </button>
                  <button type="button" className="icon-button" onClick={() => setExpanded(id)} title={`Expandir ${title}`} aria-label={`Expandir ${title}`}>
                    <Maximize2 size={15} />
                  </button>
                  <button type="button" className="icon-button close-button" onClick={() => changeStatus(id, 'closed')} title={`Cerrar ${title}`} aria-label={`Cerrar ${title}`}>
                    <X size={17} />
                  </button>
                </>}</PanelHeader>
                <div className="panel-content">{provisional ? <div className="drop-message"><Plus size={21} /> Suelta para abrir</div> : content(id)}</div>
                {!provisional && Object.entries(resizeAreas).map(([edge, label]) => (
                  <button key={edge} type="button" className={`resize-handle resize-${edge}`} {...bindHandle(id, 'resize', edge)}
                    aria-label={`Redimensionar ${title} desde ${label}`} />
                ))}
              </article>
            );
          })}
          {open.length === 0 && (
            <div className="workspace-empty">
              <LayoutGrid size={27} />
              <p>La cuadrícula está vacía.</p>
              <button className="secondary-button" type="button" onClick={resetLayout}>Abrir paneles iniciales</button>
            </div>
          )}
        </section>
      </main>

      <footer className="dock" aria-label="Paneles minimizados">
        <div className="dock-inner">
          <div className="dock-title"><PanelBottom size={17} /> <span>Paneles minimizados</span></div>
          <div className="dock-items">
            {minimized.length === 0 && <span className="dock-empty">Ninguno</span>}
            {minimized.map(({ id }) => {
              const item = resources.get(id);
              if (!item) return null;
              const Icon = panelIcons[item.type] ?? FileText;
              return (
                <button key={id} type="button" className="dock-button" id={`restore-${id}`} onClick={() => changeStatus(id, 'open')} disabled={Boolean(interaction)} aria-label={`Recuperar ${item.title}`}>
                  <Icon size={15} /> {item.title}
                </button>
              );
            })}
          </div>
        </div>
      </footer>

      {expanded && resources.has(expanded) && <ExpandedPanel item={resources.get(expanded)} animations={animations} onClose={() => setExpanded(null)}>{content(expanded)}</ExpandedPanel>}
      <span className="visually-hidden" role="status">{notice}</span>
    </>
  );
}

function PanelHeader({ item, move, children }) {
  const Icon = panelIcons[item.type] ?? FileText;
  const color = { attachment: 'pdf', note: 'notes', card: 'cards' }[item.type] ?? 'pdf';
  const subtitle = item.file?.name && item.file.name !== item.title ? item.file.name : TYPES[item.type];
  return (
    <header className="panel-header">
      <div className={`panel-icon panel-icon-${color}`}><Icon size={17} /></div>
      <div className="panel-heading"><h2 title={item.title}>{item.title}</h2><p>{subtitle}</p></div>
      {move && <button type="button" className="drag-handle" aria-label={`Mover ${item.title}`} {...move} />}
      <div className="panel-actions">{children}</div>
    </header>
  );
}

function ExpandedPanel({ item, animations, onClose, children }) {
  const dialogRef = useRef(null);
  const closing = useRef(false);
  const effects = useRef(null);
  const duration = useMotionDuration(animations);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => { effects.current?.cancel(); dialog.close(); };
  }, []);

  function close() {
    if (closing.current) return;
    if (!duration) { onClose(); return; }
    closing.current = true;
    effects.current = dialogRef.current.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.985)' }], { duration, easing: 'ease-in', fill: 'forwards' });
    effects.current.finished.then(onClose, () => {});
  }

  return (
    <dialog ref={dialogRef} className="expanded-panel" aria-label={`${item.title} en pantalla completa`}
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <PanelHeader item={item}>
        <button type="button" className="icon-button" onClick={close} title="Salir de pantalla completa" aria-label="Salir de pantalla completa">
          <Minimize2 size={19} />
        </button>
      </PanelHeader>
      <div className="panel-content">{children}</div>
    </dialog>
  );
}
