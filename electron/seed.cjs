const courseId = 'robotica-desde-cero';

const units = [
  ['que-es-un-robot', '¿Qué es un robot?', 'Identifica el objetivo de un robot y distingue sensores, control y actuadores.',
    'Un robot combina un objetivo, información del entorno y acciones. Un controlador decide qué hacer con la información que recibe.',
    'Describe un robot aspirador en tres columnas: qué detecta, qué decide y qué hace.',
    '¿Qué hace el actuador?', 'Convierte una orden de control en una acción física, como girar una rueda.'],
  ['mecanica', 'Mecánica y movimiento', 'Explora chasis, ruedas, ejes, rozamiento y estabilidad.',
    'El chasis sostiene las piezas. El reparto del peso y el contacto de las ruedas con el suelo afectan a la estabilidad y la tracción.',
    'Dibuja un chasis con dos ruedas motrices y un apoyo libre. Señala dónde pondrías la batería y por qué.',
    '¿Por qué colocar la batería abajo?', 'Una posición baja reduce la altura del centro de masa y suele mejorar la estabilidad.'],
  ['electricidad', 'Electricidad básica', 'Reconoce voltaje, corriente, resistencia y circuitos de baja tensión.',
    'Un circuito necesita un camino cerrado. La polaridad importa en componentes como los LED. Puedes empezar con una simulación de baja tensión.',
    'Simula una pila, un LED y una resistencia en serie. Abre el circuito y observa qué ocurre.',
    '¿Para qué sirve la resistencia en serie con un LED?', 'Limita la corriente que pasa por el LED.'],
  ['sensores', 'Sensores y entradas', 'Lee una medición, interpreta su unidad y compara con un umbral.',
    'Un sensor convierte una condición física en una señal. Las mediciones varían, por lo que conviene observar varios valores y sus unidades.',
    'Anota diez distancias ficticias y predice cuáles activarían una alerta con un umbral de 20 cm.',
    '¿Qué es un umbral?', 'Un valor de referencia que separa dos respuestas del controlador.'],
  ['actuadores', 'Actuadores y salidas', 'Distingue un motor de corriente continua, un servomotor y un LED.',
    'Los motores producen movimiento; los servomotores suelen aceptar una posición objetivo. El controlador envía una señal y el circuito de potencia alimenta el actuador.',
    'Elige un actuador para girar una rueda y otro para orientar una cámara. Explica cada elección.',
    '¿Qué diferencia una señal de control de la alimentación?', 'La señal ordena la acción y la alimentación proporciona la energía para realizarla.'],
  ['programacion', 'Programar decisiones', 'Escribe en pseudocódigo el ciclo medir, decidir y actuar.',
    'Un ciclo de control repite una lectura, evalúa condiciones y actualiza las salidas. Definir el estado inicial facilita probar cada comportamiento.',
    'Escribe una regla que avance solo si la distancia es mayor que 20 cm. También cubre qué hará el robot ante una lectura inválida.',
    '¿Qué debe hacer el programa en cada ciclo?', 'Leer entradas, decidir la respuesta y actualizar las salidas.'],
  ['pruebas', 'Probar y depurar', 'Diseña casos de prueba y registra el resultado esperado y el real.',
    'Probar el límite y sus valores vecinos ayuda a detectar errores de comparación. Cambia una sola cosa a la vez para identificar la causa de un fallo.',
    'Prepara casos con 19, 20 y 21 cm. Anota qué esperas, qué obtienes y qué corregirías.',
    '¿Por qué probar justo en el umbral?', 'El comportamiento en el límite depende de si la comparación incluye el valor exacto.'],
  ['proyecto', 'Proyecto: esquivar obstáculos', 'Integra el diseño, la lógica y las pruebas en una simulación de un robot móvil sencillo.',
    'El proyecto integra un actor, una entrada de distancia, dos salidas de movimiento y una regla para detenerse o girar ante un obstáculo.',
    'Entrega un diagrama de bloques, el pseudocódigo, tres casos de prueba y un registro breve de las mejoras que hiciste.',
    '¿Cómo sabes que el proyecto funciona?', 'Los casos de prueba muestran que el robot responde como se espera ante distancias válidas y errores de lectura.'],
];

function entry(id, type, title, body, extra) {
  return { id, type, title, body, ...extra };
}

const seedCourse = {
  format: 'education-course', version: 1, id: courseId,
  title: 'Robótica desde cero',
  description: 'Aprende a describir, programar y probar un robot móvil en ocho clases. Empieza con papel y simulación y termina con un proyecto que evita obstáculos.',
  items: [entry('proyecto-integrador', 'project', 'Robot móvil en simulación', 'Diseña un robot que avance y se detenga o gire al detectar un obstáculo. Usa un diagrama, pseudocódigo y un registro de pruebas.'),
    entry('materiales', 'concept', 'Materiales para empezar', 'Un cuaderno y una simulación son suficientes. Si luego trabajas con componentes, usa circuitos educativos de baja tensión.')],
  lessons: units.map(([id, title, description, summary, work, question, answer]) => ({
    id, title, description,
    items: [
      entry(`${id}-apuntes`, 'note', 'Mis apuntes', id === 'que-es-un-robot' ? 'Entrada → decisión → salida.\n\nEjemplo: detectar un obstáculo, decidir girar y mover las ruedas.' : ''),
      entry(`${id}-resumen`, 'summary', 'Resumen de la clase', summary),
      entry(`${id}-practica`, 'activity', 'Practica', work),
      entry(`${id}-tarjeta`, 'card', question, question, { answer }),
    ],
  })),
};

seedCourse.lessons[0].items.push(
  entry('mapa-robot', 'attachment', 'Mapa de un robot', 'Lectura inicial', { file: { name: 'Mapa de un robot.pdf' } }),
  entry('glosario-robotica', 'attachment', 'Glosario de robótica', 'Definiciones de consulta', { file: { name: 'Glosario.md' } }),
  entry('lista-observacion', 'attachment', 'Lista de observación', 'Guía para la primera actividad', { file: { name: 'Observación.txt' } }),
  entry('evaluacion-inicio', 'evaluation', 'Comprueba lo aprendido', 'Clasifica una cámara, un microcontrolador y un motor. Después explica por qué un sensor por sí solo no completa el ciclo de control.'),
);

const seedFiles = {
  'mapa-robot': 'mapa-robot.pdf',
  'glosario-robotica': 'glosario.md',
  'lista-observacion': 'observacion.txt',
};

module.exports = { seedCourse, seedFiles };
