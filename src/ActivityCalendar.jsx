import { useLayoutEffect, useRef, useState } from 'react';
import { activityCalendar } from './activity-calendar.js';
import { Modal } from './Dialogs.jsx';

const dateLabel = new Intl.DateTimeFormat('es-CO', { dateStyle: 'full' });
const monthLabel = new Intl.DateTimeFormat('es-CO', { month: 'short' });
const timeLabel = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' });
const shortcuts = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

export function ActivityCalendar({ courses, events }) {
  const { days, months, weeks } = activityCalendar(events);
  const [selected, setSelected] = useState(null);
  const [focused, setFocused] = useState(days.length - 1);
  const scroller = useRef(null);
  const dayButtons = useRef([]);
  const day = days.find(({ key }) => key === selected);

  useLayoutEffect(() => {
    scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, []);

  function moveFocus(event, index) {
    let target;
    if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = days.length - 1;
    else if (Object.hasOwn(shortcuts, event.key)) target = index + shortcuts[event.key];
    else return;
    event.preventDefault();
    dayButtons.current[Math.max(0, Math.min(target, days.length - 1))]?.focus();
  }

  return <section className="activity-calendar" aria-labelledby="activity-title">
    <h2 id="activity-title">Actividad de estudio</h2>
    <div className="activity-scroll" ref={scroller}>
      <div className="activity-grid" style={{ '--activity-weeks': weeks }} role="group" aria-label="Actividad de los últimos 365 días">
        {months.map(({ key, column, date }) => <span className="activity-month" key={key} style={{ gridColumn: column + 2 }}>{monthLabel.format(date)}</span>)}
        {[[0, 'Lun'], [2, 'Mié'], [4, 'Vie']].map(([row, label]) => <span key={label} className="activity-weekday" style={{ gridRow: row + 2 }} aria-hidden="true">{label}</span>)}
        {days.map(({ key, date, row, column, level, records }, index) => {
          const label = `${dateLabel.format(date)}: ${records.length} ${records.length === 1 ? 'registro' : 'registros'}`;
          return <button type="button" className="activity-day" key={key} data-level={level} data-today={index === days.length - 1}
            style={{ gridColumn: column + 2, gridRow: row + 2 }} ref={(element) => { dayButtons.current[index] = element; }}
            title={label} aria-label={label} aria-haspopup="dialog" tabIndex={index === focused ? 0 : -1}
            onFocus={() => setFocused(index)} onKeyDown={(event) => moveFocus(event, index)} onClick={() => setSelected(key)} />;
        })}
      </div>
    </div>
    <div className="activity-legend" aria-label="Intensidad de menor a mayor actividad">
      <span>Menos</span>{[0, 1, 2, 3, 4].map((level) => <i key={level} data-level={level} aria-hidden="true" />)}<span>Más</span>
    </div>
    {day && <Modal title={dateLabel.format(day.date)} onClose={() => setSelected(null)}>
      {day.records.length ? <ul className="history-list">{day.records.map((event) => {
        const course = courses.find(({ id }) => id === event.courseId);
        const lesson = course?.lessons.find(({ id }) => id === event.lessonId);
        const state = event.subtopicId
          ? (event.completed ? 'Subtema completado' : 'Subtema pendiente')
          : (event.completed ? 'Clase completada' : 'Clase desmarcada');
        return <li key={`${event.courseId}:${event.id}`}><div>
          <strong>{event.subtopicId ? event.subtopicTitle ?? 'Subtema' : lesson?.title ?? 'Clase'}</strong>
          <span>{[course?.title, event.subtopicId && lesson?.title, state].filter(Boolean).join(' · ')}</span>
        </div><time dateTime={event.at}>{timeLabel.format(new Date(event.at))}</time></li>;
      })}</ul> : <p className="resource-message">No hay actividad registrada para este día.</p>}
    </Modal>}
  </section>;
}
