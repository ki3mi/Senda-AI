export async function request(action, payload) {
  if (!window.education) throw new Error('Abre Espacio de estudio en Electron para acceder a tus cursos locales.');
  const response = await window.education.request(action, payload);
  if (!response.ok) throw new Error(response.message);
  return response.data;
}

export const mediaUrl = (key) => `/media/${encodeURIComponent(key)}`;
