import { Archive, ArrowRight, BookOpen, Bot, CheckCircle2 } from 'lucide-react';
import { ActivityCalendar } from './ActivityCalendar.jsx';
const completedCount = (course) => course.lessons.filter((lesson) => course.completed.includes(lesson.id)).length;
export const percent = (course) => course.lessons.length ? Math.round(completedCount(course) / course.lessons.length * 100) : 0;
export const nextLesson = (course) => course.lessons.find((lesson) => !course.completed.includes(lesson.id)) ?? course.lessons.at(-1);

export function Dashboard({ courses, events, onLesson, onNew }) {
  const active = courses.filter((course) => !course.suspended);
  const next = active.find((course) => nextLesson(course));
  const lesson = next && nextLesson(next);
  const total = active.reduce((count, course) => count + course.lessons.length, 0);
  const completed = active.reduce((count, course) => count + completedCount(course), 0);

  return <main className="screen dashboard-screen">
    <header className="page-heading"><h1>Tu progreso</h1></header>
    <div className="dashboard-study">
        <section className="study-resume" aria-labelledby="resume-title">
          <h2 id="resume-title">{lesson ? lesson.title : 'Empieza tu primer curso'}</h2>
          <p>{lesson ? next.title : 'Crea un curso o importa un plan de estudio para empezar.'}</p>
          {lesson && <div className="resume-progress">
            <div className="resume-progress-label"><span>Avance del curso</span><strong>{percent(next)} %</strong></div>
            {next.lessons.length <= 24 ? <ol className="lesson-segments" aria-label="Avance por clase">
              {next.lessons.map((entry) => {
                const done = next.completed.includes(entry.id);
                return <li key={entry.id} data-completed={done} data-current={entry.id === lesson.id} title={`${entry.title} · ${done ? 'Completada' : 'Pendiente'}`}>
                  <span className="visually-hidden">{entry.title}, {done ? 'completada' : 'pendiente'}</span>
                </li>;
              })}
            </ol> : <div className="progress-track" aria-hidden="true"><span style={{ width: `${percent(next)}%` }} /></div>}
          </div>}
          <button className="primary-button" type="button" onClick={() => lesson ? onLesson(next.id, lesson.id) : onNew()}>
            {lesson ? 'Continuar clase' : 'Crear un curso'} <ArrowRight size={16} />
          </button>
        </section>
        <section className="dashboard-stats" aria-label="Avance actual">
          <Stat label="Cursos en estudio" value={active.length} Icon={BookOpen} />
          <Stat label="Clases completadas" value={`${completed} de ${total}`} Icon={CheckCircle2} />
          <Stat label="Cursos suspendidos" value={courses.length - active.length} Icon={Archive} />
        </section>
    </div>
    <ActivityCalendar courses={courses} events={events} />
  </main>;
}

function Stat({ label, value, Icon }) {
  return <div className="stat-card"><span className="stat-icon"><Icon size={19} /></span><div><span>{label}</span><strong>{value}</strong></div></div>;
}

export function CourseCards({ courses, onCourse, empty }) {
  if (!courses.length) return <p className="empty-state">{empty}</p>;
  return <div className="course-cards">
    {courses.map((course) => <article className="course-card" key={course.id}>
      <div className="course-card-heading"><div className="course-icon">{course.id === 'robotica-desde-cero' ? <Bot size={22} /> : <BookOpen size={21} />}</div>
        <div><h3>{course.title}</h3><span>{course.lessons.length} {course.lessons.length === 1 ? 'clase' : 'clases'}</span></div>
      </div>
      {course.description && <p>{course.description}</p>}
      <div className="course-progress"><div className="progress-track"><span style={{ width: `${percent(course)}%` }} /></div><strong>{percent(course)} %</strong></div>
      <div className="course-card-footer"><span>{completedCount(course)} de {course.lessons.length} completadas</span><button className="secondary-button" type="button" onClick={() => onCourse(course.id)} aria-label={`Abrir curso ${course.title}`}>Abrir <ArrowRight size={15} /></button></div>
    </article>)}
  </div>;
}
