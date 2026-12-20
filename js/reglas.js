/* =========================================================
   FLOW WT '27 · Reglas de clasificación
   ---------------------------------------------------------
   Los mismos cortes sirven para mostrar la lectura de cada
   dato y para calcular el estado (ON/OFF) y el nivel.
   Fuentes: Surfline (tamaño), SurferToday (periodo),
   Beaufort/AEMET (viento), Rip Curl (neopreno).
   ========================================================= */

const REGLAS = {
  // Altura de ola (m). Por debajo de 0,5 m el día es OFF.
  TAMANO: {
    cortes: [0.5, 1, 1.8],
    lecturas: ['Tobillos', 'Rodilla a cintura', 'Pecho a cabeza', 'Por encima de la cabeza'],
    puntos: [null, 1, 2, 3]
  },
  // Periodo del mar de fondo (s)
  PERIODO: {
    cortes: [8, 10, 13],
    lecturas: ['Mar desordenado', 'Buen mar', 'Olas con fuerza', 'Mar de fondo de calidad'],
    puntos: [0, 1, 2, 3]
  },
  // Temperatura del agua (°C)
  AGUA: {
    cortes: [14, 18, 24],
    lecturas: ['Neopreno 4/3 + escarpines', 'Neopreno 3/2', 'Shorty 2 mm', 'Lycra']
  },
  // Viento (km/h)
  VIENTO: {
    limpio: 12,      // por debajo: agua limpia
    deMarSuma: 12,   // de mar a partir de aquí: +1 punto de dificultad
    deMarOff: 29,    // de mar a partir de aquí: OFF (mar revuelto)
    offTotal: 39     // cualquier dirección a partir de aquí: OFF
  },
  // Nivel según la suma de puntos (1 a 7)
  NIVELES: [
    { max: 3, nombre: 'NORMAL' },
    { max: 5, nombre: 'HARD' },
    { max: 7, nombre: 'EXPERT' }
  ],
  HORAS_LUZ: [6, 20],   // horas locales que cuentan para el veredicto
  HORAS_ON_MIN: 3,      // un día es ON con al menos 3 horas ON
  ALTURA_PERSONA: 1.8   // para llenar el icono de TAMAÑO
};

/* Devuelve la posición del valor dentro de los cortes (0, 1, 2 o 3) */
function clasificar(valor, regla) {
  if (valor === null || valor === undefined || isNaN(valor)) return null;
  let i = 0;
  while (i < regla.cortes.length && valor >= regla.cortes[i]) i++;
  return i;
}

/* Tipo de viento según el ángulo entre la dirección de la que viene
   el viento y la orientación de la playa (hacia el mar).
   0–45° de mar · 45–135° cruzado · 135–180° terral */
function tipoViento(direccion, orientacion) {
  if (direccion === null || direccion === undefined) return null;
  const dif = Math.abs((((direccion - orientacion) % 360) + 540) % 360 - 180);
  if (dif <= 45) return 'De mar';
  if (dif < 135) return 'Cruzado';
  return 'Terral';
}

function nivelDe(puntos) {
  return REGLAS.NIVELES.find(n => puntos <= n.max).nombre;
}

/* Evalúa una hora concreta: ¿se puede surfear y a qué nivel? */
function evaluarHora(h, orientacion) {
  const iT = clasificar(h.ola, REGLAS.TAMANO);
  if (iT === null) return null;

  const tipo = tipoViento(h.dirViento, orientacion);
  const v = REGLAS.VIENTO;
  let off = iT === 0;
  if (h.velViento !== null) {
    if (h.velViento >= v.offTotal) off = true;
    if (tipo === 'De mar' && h.velViento >= v.deMarOff) off = true;
  }
  if (off) return { on: false };

  const iP = clasificar(h.periodo, REGLAS.PERIODO);
  const puntos =
    REGLAS.TAMANO.puntos[iT] +
    (iP === null ? 0 : REGLAS.PERIODO.puntos[iP]) +
    (tipo === 'De mar' && h.velViento >= v.deMarSuma ? 1 : 0);

  return { on: true, puntos: puntos, nivel: nivelDe(puntos) };
}

/* Lectura del viento: tipo + matiz según la fuerza */
function lecturaViento(vel, tipo) {
  if (!tipo) return '—';
  const v = REGLAS.VIENTO;
  if (vel >= v.offTotal) return tipo + ' · fuerte';
  if (tipo === 'De mar' && vel >= v.deMarOff) return 'De mar · revuelto';
  if (vel < v.limpio) return tipo + ' · limpio';
  return tipo;
}
