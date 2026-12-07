import { Archive, ArrowLeft, ArrowRight, BookOpen, Check, Download, FileJson, FolderOpen, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { CourseCards, nextLesson, percent } from './Dashboard.jsx';
import { subtopicProgress } from './SubtopicProgress.jsx';

export function CourseLibrary({ courses, onCourse, onNew, onImport }) {
  const active = courses.filter((course) => !course.suspended);
  const suspended = courses.filter((course) => course.suspended);
  return <main className="screen">
    <div className="page-heading"><div><h1>Cursos</h1><p>Organiza tu aprendizaje y retoma tus clases.</p></div><div className="button-row">
      <details className="panel-menu"><summary><Upload size={16} /> Importar</summary><div className="menu-body">
        <MenuAction Icon={FileJson} action={() => onImport('importJson')}>Importar JSON</MenuAction>
        <MenuAction Icon={Upload} action={() => onImport('importZip')}>Importar paquete ZIP</MenuAction>
      </div></details>
      <button className="primary-button" type="button" onClick={onNew}><Plus size={16} /> Nuevo curso</button>
    </div></div>
    <section><h2>En estudio</h2><CourseCards courses={active} onCourse={onCourse} empty="Crea o importa un curso para empezar." /></section>
    <section className="library-suspended"><h2>Suspendidos</h2><CourseCards courses={suspended} onCourse={onCourse} empty="Aquí aparecerán los cursos que decidas pausar." /></section>
  </main>;
}

export function MenuAction({ Icon, action, children, danger }) {
  return <button className={danger ? 'danger-link' : ''} type="button" onClick={(event) => {
    const details = event.currentTarget.closest('details');
    if (details) details.open = false;
    action();
  }}><Icon size={16} /> {children}</button>;
}

export function CourseView({ course, openLesson, onBack, onNewLesson, onEditLesson, onMark, onMenu }) {
  const next = nextLesson(course);
  return <main className="screen">
    <div className="page-heading detail-heading"><div>
      <button className="text-link" type="button" onClick={onBack}><ArrowLeft size={15} /> Mis cursos</button>
      <h1>{course.title}</h1>{course.description && <p>{course.description}</p>}
    </div><div className="button-row">
      {course.suspended && <span className="suspended-label">Suspendido</span>}
      <details className="panel-menu"><summary><MoreHorizontal size={18} /> Opciones del curso</summary><div className="menu-body course-menu">
        <MenuAction Icon={Pencil} action={() => onMenu('edit')}>Editar curso</MenuAction>
        <MenuAction Icon={BookOpen} action={() => onMenu('materials')}>Material general</MenuAction>
        <MenuAction Icon={FolderOpen} action={() => onMenu('openFolder')}>Abrir carpeta del curso</MenuAction>
        <MenuAction Icon={FileJson} action={() => onMenu('exportJson')}>Exportar curso JSON</MenuAction>
        <MenuAction Icon={Download} action={() => onMenu('exportZip')}>Exportar curso con archivos</MenuAction>
        <MenuAction Icon={Download} action={() => onMenu('exportProgress')}>Exportar avance</MenuAction>
        <MenuAction Icon={Upload} action={() => onMenu('importProgress')}>Restaurar avance</MenuAction>
        <MenuAction Icon={course.suspended ? RotateCcw : Archive} action={() => onMenu('suspend')}>{course.suspended ? 'Reactivar curso' : 'Suspender curso'}</MenuAction>
        <MenuAction Icon={Trash2} danger action={() => onMenu('remove')}>Eliminar curso</MenuAction>
      </div></details>
    </div></div>
    <div className="course-overview">
      <div className="course-card course-overview-progress"><div><strong>{percent(course)} % completado</strong><span>{course.completed.length} de {course.lessons.length} clases</span></div><div className="progress-track"><span style={{ width: `${percent(course)}%` }} /></div>
        {next && <button type="button" className="primary-button" onClick={() => openLesson(next.id)}>Continuar <ArrowRight size={16} /></button>}
      </div>
      <section className="lesson-path" aria-label="Ruta de clases">
        <div className="section-heading"><h2>Ruta de clases</h2><button className="secondary-button" type="button" onClick={onNewLesson}><Plus size={16} /> Agregar clase</button></div>
        {course.lessons.length === 0 && <p className="empty-state">Agrega una clase con un título y una descripción breve.</p>}
        <ol>{course.lessons.map((lesson, index) => {
          const completed = course.completed.includes(lesson.id);
          const progress = subtopicProgress(course, lesson);
          return <li className={completed ? 'path-completed' : ''} key={lesson.id}>
            <button type="button" className="path-node" aria-label={`${completed ? 'Desmarcar' : 'Completar'} ${lesson.title}`} aria-pressed={completed} onClick={() => onMark(lesson.id, !completed)}>{completed ? <Check size={19} /> : index + 1}</button>
            <div className="path-lesson">
              <button type="button" className="lesson-link" onClick={() => openLesson(lesson.id)}><strong>{lesson.title}</strong>{lesson.description && <span>{lesson.description}</span>}
                {progress.total > 0 && <small className="path-subtopic-progress">{progress.percent} % · {progress.count} de {progress.total} subtemas</small>}
              </button>
              <button type="button" className="icon-button" aria-label={`Editar clase ${lesson.title}`} onClick={() => onEditLesson(lesson)}><Pencil size={16} /></button>
              <button type="button" className="icon-button lesson-arrow" aria-label={`Abrir clase ${lesson.title}`} onClick={() => openLesson(lesson.id)}><ArrowRight size={19} /></button>
            </div>
          </li>;
        })}</ol>
      </section>
    </div>
  </main>;
}
