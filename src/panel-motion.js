import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { speeds } from './preferences.js';

const reducedMotion = '(prefers-reduced-motion: reduce)';
const easing = 'cubic-bezier(.2,.75,.25,1)';

export function useMotionDuration(preferences, group = 'panels') {
  const [reduced, setReduced] = useState(() => window.matchMedia(reducedMotion).matches);
  useEffect(() => {
    const media = window.matchMedia(reducedMotion);
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return !reduced && preferences?.enabled && preferences[group] ? speeds[preferences.speed] : 0;
}

export function usePanelMotion(gridRef, layout, interaction, preferences) {
  const previous = useRef(new Map());
  const running = useRef(new Map());
  const duration = useMotionDuration(preferences);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    const old = previous.current;
    const updated = new Map([...grid.querySelectorAll('[data-panel]')].map((element) => [element.dataset.panel, {
      element, x: element.offsetLeft, y: element.offsetTop, w: element.offsetWidth, h: element.offsetHeight,
    }]));
    previous.current = updated;

    function clear(id) {
      const record = running.current.get(id);
      if (!record) return;
      running.current.delete(id);
      record.animation.cancel();
      record.decoration?.remove();
    }

    function play(id, element, frames, time = duration, decoration) {
      const animation = element.animate(frames, { duration: time, easing });
      running.current.set(id, { animation, decoration });
      animation.finished.catch(() => {}).finally(() => {
        decoration?.remove();
        if (running.current.get(id)?.animation === animation) running.current.delete(id);
      });
    }

    if (!duration) {
      for (const id of running.current.keys()) clear(id);
      return;
    }

    const origin = grid.getBoundingClientRect();
    for (const [id, position] of updated) {
      const last = old.get(id);
      if (id === interaction?.id || position.element.dataset.provisional) { clear(id); continue; }
      if (!last) {
        clear(id);
        play(id, position.element, [{ opacity: .45, transform: 'translateY(7px) scale(.99)' }, { opacity: 1, transform: 'none' }]);
      } else if (last.x !== position.x || last.y !== position.y) {
        clear(id);
        play(id, position.element, [{ transform: `translate(${last.x - position.x}px,${last.y - position.y}px)` }, { transform: 'none' }], interaction ? Math.min(duration, 105) : duration);
      }
    }

    for (const [id, position] of old) {
      if (updated.has(id) || position.element.dataset.provisional) continue;
      clear(id);
      const minimized = layout.find((panel) => panel.id === id)?.status === 'minimized';
      const dock = minimized ? document.getElementById(`restore-${id}`)?.getBoundingClientRect() : null;
      const left = origin.left + position.x;
      const top = origin.top + position.y;
      const outline = document.createElement('div');
      outline.className = 'panel-motion-outline';
      outline.setAttribute('aria-hidden', 'true');
      Object.assign(outline.style, { left: `${left}px`, top: `${top}px`, width: `${position.w}px`, height: `${position.h}px` });
      document.body.append(outline);
      const finish = dock ? `translate(${dock.left - left}px,${dock.top - top}px) scale(${dock.width / position.w},${dock.height / position.h})` : 'scale(.96)';
      play(id, outline, [{ opacity: .85, transform: 'none' }, { opacity: 0, transform: finish }], duration, outline);
    }
  }, [duration, gridRef, interaction, layout]);

  useEffect(() => () => {
    for (const { animation, decoration } of running.current.values()) {
      animation.cancel();
      decoration?.remove();
    }
    running.current.clear();
  }, []);
}
