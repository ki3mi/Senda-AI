import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, BookOpenCheck, LayoutDashboard, Settings as SettingsIcon, X } from 'lucide-react';
import { request } from './api.js';
import { Dashboard } from './Dashboard.jsx';
import { CourseLibrary, CourseView } from './Courses.jsx';
import { ConfirmAction, ContentList, ItemForm, MetadataForm, Modal, PromptContent } from './Dialogs.jsx';
import { McpSettings } from './McpSettings.jsx';
import { Workspace } from './Workspace.jsx';
import { paletteId, palettes, speeds } from './preferences.js';

const navigation = [
  ['dashboard', 'Inicio', LayoutDashboard], ['courses', 'Cursos', BookOpen], ['settings', 'Ajustes', SettingsIcon],
];

export function App() {
  const [data, setData] = useState(null);
  const [view, setView] = useState({ page: 'dashboard' });
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const snapshotVersion = useRef(0);

  function inform(message, error = false) { setNotice({ message, error }); }

  const refreshSnapshot = useCallback(async () => {
    const version = ++snapshotVersion.current;
    const result = await request('snapshot');
    if (version === snapshotVersion.current) setData(result);
  }, []);

  useEffect(() => {
    let active = true;
    function refresh() {
      refreshSnapshot().catch((error) => { if (active) setNotice({ message: error.message, error: true }); });
    }
    const unsubscribe = window.education?.onChanged?.(refresh);
    refresh();
    return () => {
      active = false;
      snapshotVersion.current += 1;
      unsubscribe?.();
    };
  }, [refreshSnapshot]);

  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    const { theme, style, animations } = data.settings;
    root.dataset.theme = theme;
    root.dataset.palette = paletteId(style);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', { claro: 'light', oscuro: 'dark', automatico: 'light dark' }[theme]);
    root.dataset.panelMotion = animations.enabled && animations.panels ? 'on' : 'off';
    root.dataset.finderMotion = animations.enabled && animations.finder ? 'on' : 'off';
    root.style.setProperty('--motion-duration', `${speeds[animations.speed]}ms`);
  }, [data?.settings]);

  async function execute(action, payload, refresh = true) {
    try {
      const result = await request(action, payload);
      if (refresh && result !== null) await refreshSnapshot();
      return { ok: true, data: result };
    } catch (error) {
      inform(error.message, true);
      return { ok: false };
    }
  }

  function navigate(page, properties = {}) {
    setNotice(null);
    setView({ page, ...properties });
  }

  function showModal(value) { setNotice(null); setModal(value); }
  function closeModal() { setNotice(null); setModal(null); }
  function showCourse(courseId) { navigate('course', { courseId }); }
  function showLesson(courseId, lessonId) { navigate('lesson', { courseId, lessonId }); }
  function createCourse() { showModal({ kind: 'course' }); }
  function openLink(url) { return execute('openLink', { url }, false); }
  function openAsset(key) { return execute('openAsset', { key }, false); }

  async function importCourse(kind) {
    const result = await execute(kind);
    if (!result.ok || !result.data) return;
    const { courseId, existed, files } = result.data;
    closeModal();
    showCourse(courseId);
    inform(existed ? (files ? `Se vincularon ${files} archivos al curso existente.` : 'El curso ya está en tu biblioteca.') : 'Curso importado.');
  }

  async function restore(courseId) {
    const result = await execute('importProgress', { courseId });
    if (result.ok && result.data) showModal({ kind: 'restore-report', report: result.data });
  }

  async function exportFile(action, courseId) {
    const result = await execute(action, { courseId }, false);
    if (result.ok && result.data) inform(`Guardado en ${result.data}.`);
  }

  function editContent(courseId, lessonId = null) { showModal({ kind: 'content', courseId, lessonId }); }
  function attach(courseId, lessonId) { return execute('attach', { courseId, lessonId }); }
  function relink(courseId, itemId) { return execute('relink', { courseId, itemId }); }

  function saveNote(courseId, itemId, body) {
    setData((current) => {
      const update = (item) => item.id === itemId ? { ...item, body } : item;
      return { ...current, courses: current.courses.map((course) => course.id !== courseId ? course : {
        ...course, items: course.items.map(update), lessons: course.lessons.map((lesson) => ({ ...lesson, items: lesson.items.map(update) })),
      }) };
    });
    void execute('saveNote', { courseId, itemId, body }, false);
  }

  function courseMenu(action, course) {
    const courseId = course.id;
    if (action === 'edit') showModal({ kind: 'course', courseId });
    else if (action === 'materials') editContent(courseId);
    else if (action === 'openFolder') void execute('openCourseFolder', { courseId }, false);
    else if (action === 'suspend') void execute('suspendCourse', { courseId, suspended: !course.suspended });
    else if (action === 'remove') showModal({ kind: 'confirm', title: 'Eliminar curso', message: `Se eliminará «${course.title}» con sus clases, archivos y avance.`, label: 'Eliminar curso', action: 'removeCourse', payload: { courseId }, after: () => navigate('courses') });
    else if (action === 'importProgress') showModal({ kind: 'confirm', title: 'Restaurar avance', message: 'El archivo reemplazará el avance y los paneles de las clases compatibles de este curso. Al terminar verás qué se recuperó.', label: 'Seleccionar archivo de avance', danger: false, confirm: () => restore(courseId) });
    else void exportFile(action, courseId);
  }

  function renderDialog() {
    if (!modal || !data) return null;
    const course = data.courses.find((item) => item.id === modal.courseId);
    const lesson = course?.lessons.find((item) => item.id === modal.lessonId);
    let title;
    let contents;
    if (modal.kind === 'course') {
      title = course ? 'Editar curso' : 'Crear un curso';
      contents = <MetadataForm item={course} what="del curso" onSave={async (values) => {
        const result = await execute(course ? 'editCourse' : 'createCourse', { ...values, courseId: course?.id });
        if (!result.ok) return;
        closeModal();
        if (!course) showCourse(result.data);
      }}>
        {!course && <button className="secondary-button" type="button" onClick={() => showModal({ kind: 'prompt' })}>Usar prompt JSON</button>}
      </MetadataForm>;
    } else if (modal.kind === 'prompt') {
      title = 'Prompt para crear un curso';
      contents = <PromptContent onImport={() => importCourse('importJson')} onError={(message) => inform(message, true)} />;
    } else if (modal.kind === 'lesson' && course) {
      title = lesson ? 'Editar clase' : 'Agregar clase';
      contents = <MetadataForm item={lesson} what="de la clase" editSubtopics onSave={async (values) => {
        const result = await execute('saveLesson', { ...values, courseId: course.id, lessonId: lesson?.id });
        if (result.ok) closeModal();
      }} onDelete={lesson ? () => showModal({ kind: 'confirm', title: 'Eliminar clase', message: `Se eliminará «${lesson.title}» con sus elementos y avance.`, label: 'Eliminar clase', action: 'removeLesson', payload: { courseId: course.id, lessonId: lesson.id } }) : undefined} />;
    } else if (modal.kind === 'content' && course) {
      const context = { courseId: course.id, lessonId: lesson?.id ?? null };
      title = lesson ? `Contenido de ${lesson.title}` : 'Material general del curso';
      const items = lesson?.items ?? course.items;
      contents = <ContentList items={items} onAttach={() => attach(context.courseId, context.lessonId)} onOpen={openAsset}
        onRelink={(id) => relink(course.id, id)}
        onAdd={() => showModal({ kind: 'item', ...context })} onEdit={(item) => showModal({ kind: 'item', item, ...context })}
        onDelete={(item) => showModal({ kind: 'confirm', title: 'Eliminar elemento', message: `Se quitará «${item.title}» del curso.`, label: 'Eliminar elemento', action: 'removeItem', payload: { ...context, itemId: item.id }, after: () => editContent(context.courseId, context.lessonId) })} />;
    } else if (modal.kind === 'item' && course) {
      title = modal.item ? 'Editar elemento' : 'Agregar elemento';
      contents = <ItemForm item={modal.item} onAttach={async () => {
        const result = await attach(course.id, lesson?.id);
        if (result.ok && result.data) editContent(course.id, lesson?.id);
      }} onSave={async (item) => {
        const result = await execute('saveItem', { courseId: course.id, lessonId: lesson?.id, item });
        if (result.ok) editContent(course.id, lesson?.id);
      }} />;
    } else if (modal.kind === 'confirm') {
      title = modal.title;
      contents = <ConfirmAction message={modal.message} label={modal.label} danger={modal.danger} onClose={closeModal} onConfirm={modal.confirm ?? (async () => {
        const result = await execute(modal.action, modal.payload);
        if (!result.ok) return;
        closeModal();
        modal.after?.();
      })} />;
    } else if (modal.kind === 'restore-report') {
      title = 'Avance restaurado';
      const { restored, skippedLessons, skippedPanels, skippedSubtopics = [] } = modal.report;
      contents = <div className="edit-form"><p>Se recuperó el avance de {restored} {restored === 1 ? 'clase' : 'clases'}.</p>
        {(skippedLessons.length > 0 || skippedPanels.length > 0 || skippedSubtopics.length > 0) && <div className="restore-report"><h3>Elementos omitidos</h3><ul>
          {skippedLessons.map((name, index) => <li key={`lesson-${index}`}>Clase: {name}</li>)}
          {skippedPanels.map(({ lesson: owner, resource }, index) => <li key={`panel-${index}`}>Panel de {owner}: {resource}</li>)}
          {skippedSubtopics.map(({ lesson: owner, subtopic }, index) => <li key={`subtopic-${index}`}>Subtema de {owner}: {subtopic}</li>)}
        </ul></div>}
        <div className="form-actions"><button className="primary-button" type="button" onClick={closeModal}>Listo</button></div>
      </div>;
    }
    if (!title) return null;
    return <Modal title={title} key={modal.kind} onClose={closeModal} wide={modal.kind === 'content' || modal.kind === 'prompt'}>
      {notice && <div className={`inline-notice${notice.error ? ' error' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.message}</div>}
      {contents}
    </Modal>;
  }

  const course = data?.courses.find((item) => item.id === view.courseId);
  const lesson = course?.lessons.find((item) => item.id === view.lessonId);
  const activeNav = ['course', 'lesson'].includes(view.page) ? 'courses' : view.page;
  const mark = (courseId, lessonId, completed, subtopicId) => execute('mark', { courseId, lessonId, completed, subtopicId });
  let page;
  if (!data) page = <main className="screen"><p role="status">{notice ? 'El espacio de estudio no se pudo abrir.' : 'Cargando tus cursos…'}</p></main>;
  else if (view.page === 'dashboard') page = <Dashboard courses={data.courses} events={data.events} onLesson={showLesson} onNew={createCourse} />;
  else if (view.page === 'settings') page = <Preferences value={data.settings} courses={data.courses} onChange={(value) => execute('settings', value)} />;
  else if (view.page === 'course' && course) page = <CourseView course={course}
    onBack={() => navigate('courses')} openLesson={(id) => showLesson(course.id, id)} onMark={(id, done) => mark(course.id, id, done)}
    onNewLesson={() => showModal({ kind: 'lesson', courseId: course.id })} onEditLesson={(item) => showModal({ kind: 'lesson', courseId: course.id, lessonId: item.id })}
    onMenu={(action) => courseMenu(action, course)} />;
  else if (view.page === 'lesson' && course && lesson) page = <LessonView key={`${course.id}:${lesson.id}`} course={course} lesson={lesson}
    animations={data.settings.animations}
    onBack={() => showCourse(course.id)} onContent={() => editContent(course.id, lesson.id)} onMark={(done, subtopicId) => mark(course.id, lesson.id, done, subtopicId)}
    onEdit={() => showModal({ kind: 'lesson', courseId: course.id, lessonId: lesson.id })}
    onLayout={(layout) => execute('saveLayout', { courseId: course.id, lessonId: lesson.id, layout }, false)}
    onNote={(id, body) => saveNote(course.id, id, body)} openLink={openLink} onOpen={openAsset} onRelink={(id) => relink(course.id, id)} />;
  else page = <CourseLibrary courses={data.courses} onCourse={showCourse} onNew={createCourse} onImport={importCourse} />;

  return <div className="app-shell">
    <header className="app-header"><div className="app-header-inner">
      <button className="brand" type="button" onClick={() => navigate('dashboard')}><span className="brand-icon"><BookOpenCheck size={20} /></span><span>Espacio de estudio</span></button>
      <nav className="main-nav" aria-label="Navegación principal">{navigation.map(([target, label, Icon]) => <button key={target} type="button" aria-current={activeNav === target ? 'page' : undefined} onClick={() => navigate(target)}><Icon size={17} /> {label}</button>)}</nav>
    </div></header>
    <div className="app-main">{page}</div>
    {!modal && notice && <div className={`app-toast${notice.error ? ' error' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.message}<button type="button" className="icon-button" aria-label="Cerrar aviso" onClick={() => setNotice(null)}><X size={17} /></button></div>}
    {renderDialog()}
  </div>;
}

function LessonView(props) {
  const { course, lesson } = props;
  const [state, setState] = useState(null);
  useEffect(() => {
    let active = true;
    request('loadLayout', { courseId: course.id, lessonId: lesson.id }).then((layout) => {
      if (active) setState({ layout });
    }).catch((error) => { if (active) setState({ error: error.message }); });
    return () => { active = false; };
  }, [course.id, lesson.id]);
  if (!state || state.error) return <main className="screen"><p role={state?.error ? 'alert' : 'status'}>{state?.error ?? 'Abriendo la clase…'}</p></main>;
  return <Workspace {...props} initialLayout={state.layout} />;
}

function Preferences({ value, courses, onChange }) {
  const mcpSection = useRef(null);
  const motion = value.animations;
  const setAnimation = (key, setting) => onChange({ ...value, animations: { ...motion, [key]: setting } });
  function showMcp() {
    mcpSection.current?.scrollIntoView({ block: 'start' });
    mcpSection.current?.focus({ preventScroll: true });
  }
  return <main className="screen settings-screen"><div className="page-heading"><div><h1>Ajustes</h1></div><button type="button" className="text-link" onClick={showMcp}>Conectar MCP</button></div>
    <div className="settings-layout"><div>
    <section className="settings-card appearance-card"><h2>Apariencia</h2><p>Automático usa la preferencia de Windows.</p><div className="setting-choices" role="group" aria-label="Modo de color">
      {[['claro', 'Claro'], ['oscuro', 'Oscuro'], ['automatico', 'Automático']].map(([theme, title]) => <button key={theme} type="button" aria-pressed={value.theme === theme} onClick={() => onChange({ ...value, theme })}>{title}</button>)}
    </div>
    <h3>Paleta de colores</h3><div className="palette-list" role="group" aria-label="Paleta de colores">
      {palettes.map(({ id, name }) => <button key={id} type="button" aria-pressed={paletteId(value.style) === id} onClick={() => onChange({ ...value, style: id })}>
        <span className="palette-sample" data-palette={id} aria-hidden="true"><i /><i /><i /></span><span>{name}</span><span className="palette-selection" aria-hidden="true" />
      </button>)}
    </div></section>
    <section className="settings-card motion-settings"><h2>Animaciones</h2>
      <label className="setting-toggle"><input type="checkbox" checked={motion.enabled} onChange={(event) => setAnimation('enabled', event.target.checked)} /> Activar animaciones</label>
      <fieldset disabled={!motion.enabled}>
        <label className="setting-toggle"><input type="checkbox" checked={motion.panels} onChange={(event) => setAnimation('panels', event.target.checked)} /> Animar paneles y pantalla completa</label>
        <label className="setting-toggle"><input type="checkbox" checked={motion.finder} onChange={(event) => setAnimation('finder', event.target.checked)} /> Animar el buscador flotante</label>
        <label className="motion-speed">Velocidad<select aria-label="Velocidad" value={motion.speed} onChange={(event) => setAnimation('speed', event.target.value)}>
          <option value="rapida">Rápida</option><option value="normal">Normal</option><option value="suave">Suave</option>
        </select></label>
      </fieldset>
    </section>
    </div><div ref={mcpSection} tabIndex={-1} aria-label="Configuración MCP"><McpSettings courses={courses} /></div></div>
  </main>;
}
