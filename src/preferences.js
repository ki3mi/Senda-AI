export const speeds = { rapida: 120, normal: 190, suave: 300 };

export const defaultAnimations = Object.freeze({ enabled: true, panels: true, finder: true, speed: 'normal' });

export function animationSettings(value) {
  const incoming = value ?? {};
  const settings = Object.fromEntries(Object.entries(defaultAnimations).map(([key, fallback]) => [key, incoming[key] ?? fallback]));
  if (![settings.enabled, settings.panels, settings.finder].every((flag) => typeof flag === 'boolean') || !Object.hasOwn(speeds, settings.speed)) {
    throw new Error('Los ajustes de animación son inválidos.');
  }
  return settings;
}
