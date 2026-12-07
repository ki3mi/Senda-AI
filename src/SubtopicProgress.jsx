import { ChevronDown, ListChecks, Pencil } from 'lucide-react';
import { lessonPercent } from './course.js';

export function subtopicProgress(course, lesson) {
  const subtopics = lesson.subtopics ?? [];
  const checked = new Set(course.completedSubtopics?.[lesson.id] ?? []);
  const count = subtopics.filter((topic) => checked.has(topic.id)).length;
  const total = subtopics.length;
  const percent = lessonPercent(count, total, course.completed.includes(lesson.id));
  return { subtopics, checked, count, total, percent };
}

export function SubtopicChecklist({ course, lesson, onEdit, onMark }) {
  const { subtopics, checked, count, total, percent } = subtopicProgress(course, lesson);
  return <details className="subtopic-progress">
    <summary>
      <ListChecks size={18} aria-hidden="true" /><strong>Subtemas</strong>
      {total > 0 && <span className="subtopic-progress-value" aria-live="polite">{count} de {total} · {percent} %</span>}
      <ChevronDown className="subtopic-chevron" size={16} aria-hidden="true" />
    </summary>
    <div className="subtopic-checklist">
      {total > 0 ? <>
        <div className="progress-track" role="progressbar" aria-label="Avance de la clase" aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
        <ul>{subtopics.map((topic) => <li key={topic.id}>
          <label className="setting-toggle"><input type="checkbox" checked={checked.has(topic.id)} onChange={(event) => onMark(event.target.checked, topic.id)} />{topic.title}</label>
        </li>)}</ul>
      </> : <p className="quiet">Agrega subtemas para registrar avance parcial en esta clase.</p>}
      <button className="text-link" type="button" onClick={onEdit}><Pencil size={15} /> Editar subtemas</button>
    </div>
  </details>;
}
