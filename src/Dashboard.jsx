import { useState } from 'react';
import { Archive, ArrowRight, BookOpen, Bot, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react';

const compactDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const time = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' });
const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const shiftDay = (date, shift) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift);
const startOfWeek = (date) => shiftDay(date, -((date.getDay() + 6) % 7));
const completedCount = (course) => course.lessons.filter((lesson) => course.completed.includes(lesson.id)).length;
export const percent = (course) => course.lessons.length ? Math.round(completedCount(course) / course.lessons.length * 100) : 0;
export const nextLesson = (course) => course.lessons.find((lesson) => !course.completed.includes(lesson.id)) ?? course.lessons.at(-1);

export function Dashboard({ courses, events, onCourse, onLesson, onNew, onCourses }) {
  const active = courses.filter((course) => !course.suspended);
  const next = active.find((course) => nextLesson(course));
  const lesson = next && nextLesson(next);
  const total = active.reduce((count, course) => count + course.lessons.length, 0);
  const completed = active.reduce((count, course) => count + completedCount(course), 0);

  return <main className="screen">
    <section className="dashboard-hero">
      <div>
        <h1>Tu progreso</h1>
        {lesson ? <p>En <strong>{next.title}</strong>, puedes continuar con «{lesson.title}».</p> : <p>Crea un curso o importa un plan de estudio para empezar.</p>}
        <button className="primary-button hero-button" type="button" onClick={() => lesson ? onLesson(next.id, lesson.id) : onNew()}>
          {lesson ? 'Continuar clase' : 'Crear un curso'} <ArrowRight size={17} />
        </button>
      </div>
      <div className="hero-art" aria-hidden="true"><Bot size={95} strokeWidth={1.25} /></div>
    </section>
    <section className="dashboard-stats" aria-label="Avance actual">
      <Stat label="Cursos en estudio" value={active.length} Icon={BookOpen} />
      <Stat label="Clases completadas" value={`${completed} de ${total}`} Icon={CheckCircle2} />
      <Stat label="Cursos suspendidos" value={courses.length - active.length} Icon={Archive} />
    </section>
    <div className="dashboard-grid">
      <section className="current-courses">
        <div className="section-heading"><h2>En estudio</h2><button className="text-link" type="button" onClick={onCourses}>Ver cursos <ArrowRight size={15} /></button></div>
        <CourseCards courses={active} onCourse={onCourse} empty="Tus cursos activos aparecerán aquí." />
      </section>
      <History courses={courses} events={events} />
    </div>
    {courses.some((course) => course.suspended) && <section className="suspended-dashboard">
      <h2>Suspendidos</h2><CourseCards courses={courses.filter((course) => course.suspended)} onCourse={onCourse} />
    </section>}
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

function History({ courses, events }) {
  const [offset, setOffset] = useState(0);
  const start = shiftDay(startOfWeek(new Date()), offset * 7);
  const end = shiftDay(start, 7);
  const week = events.filter(({ at }) => new Date(at) >= start && new Date(at) < end);
  const days = dayNames.map((name, index) => {
    const from = shiftDay(start, index);
    const until = shiftDay(from, 1);
    const recorded = week.filter(({ at }) => new Date(at) >= from && new Date(at) < until);
    return { name, from, positive: recorded.filter((event) => event.completed).length, negative: recorded.filter((event) => !event.completed).length };
  });
  const highest = Math.max(1, ...days.flatMap(({ positive, negative }) => [positive, negative]));

  return <section className="history-card">
    <div className="section-heading"><h2><CalendarDays size={18} /> Historial semanal</h2><div className="history-controls">
      <button type="button" className="icon-button" aria-label="Semana anterior" onClick={() => setOffset(offset - 1)}><ChevronLeft size={19} /></button>
      <button type="button" className="icon-button" aria-label="Semana siguiente" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}><ChevronRight size={19} /></button>
    </div></div>
    <p className="history-date">{compactDate.format(start)} a {compactDate.format(shiftDay(end, -1))}</p>
    <div className="week-chart" role="group" aria-label="Marcas y desmarcas por día">
      {days.map(({ name, from, positive, negative }) => <div className="week-day" key={name} aria-label={`${longDate.format(from)}: ${positive} marcas y ${negative} desmarcas`} title={`${positive} marcas · ${negative} desmarcas`}>
        <div className="week-bars"><span style={{ '--fill': positive / highest }} /><span style={{ '--fill': negative / highest }} /></div><span>{name}</span>
      </div>)}
    </div>
    <div className="history-legend"><span>Completadas</span><span>Desmarcadas</span></div>
    {week.length ? <ul className="history-list">{week.map((event) => {
      const course = courses.find((course) => course.id === event.courseId);
      const lesson = course?.lessons.find((lesson) => lesson.id === event.lessonId);
      return <li key={`${event.courseId}:${event.id}`}><div><strong>{lesson?.title ?? 'Clase'}</strong><span>{course?.title} · {event.completed ? 'Completada' : 'Desmarcada'}</span></div><time dateTime={event.at}>{compactDate.format(new Date(event.at))} · {time.format(new Date(event.at))}</time></li>;
    })}</ul> : <p className="quiet">Todavía no hay actividad en esta semana.</p>}
  </section>;
}
