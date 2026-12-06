import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretar } from '../src/parser.js';

const AHORA = new Date(2026, 11, 6, 10, 0); // domingo 6-dic-2026
const casos = [
  ['examen para este viernes a las 10:30 de inglés 2', { tipo: 'examen', materia: 'Inglés 2', fecha: '2026-12-11', hora: '10:30' }],
  ['tarea de control 2 para el día 15', { tipo: 'tarea', materia: 'Control 2', fecha: '2026-12-15', hora: null }],
  ['examen de ingles 2 el viernes a las 3 de la tarde', { materia: 'Ingles 2', fecha: '2026-12-11', hora: '15:00' }],
  ['segundo parcial de sistemas de computación el 18 de diciembre a las 8', { tipo: 'examen', titulo: 'Segundo parcial de Sistemas de Computación', fecha: '2026-12-18', hora: '08:00' }],
  ['laboratorio 2 de control II mañana a las 14:00', { tipo: 'laboratorio', titulo: 'Laboratorio 2 de Control II', fecha: '2026-12-07', hora: '14:00' }],
  ['exposición de biocombustibles el martes de la próxima semana a las 9 y media', { tipo: 'exposicion', fecha: '2026-12-08', hora: '09:30' }],
  ['tarea de base de datos para el 20/12 sobre normalización', { materia: 'Base de Datos', fecha: '2026-12-20', notas: 'sobre normalización' }],
  ['reunión con el ingeniero pasado mañana al mediodía', { tipo: 'evento', fecha: '2026-12-08', hora: '12:00' }],
  ['proyecto de grado en 2 semanas', { tipo: 'proyecto', materia: 'Grado', fecha: '2026-12-20' }],
  ['examen final de control 2 el 5 de enero 7pm importante', { fecha: '2027-01-05', hora: '19:00', importante: true, titulo: 'Examen final de Control 2' }],
  ['comprar pan hoy', { tipo: 'recordatorio', titulo: 'Comprar pan', fecha: '2026-12-06' }],
  ['tarea de control 2 para el lunes', { fecha: '2026-12-07' }],
  ['práctica 3 de electrónica industrial el domingo', { titulo: 'Práctica 3 de Electrónica Industrial', fecha: '2026-12-13' }],
  ['examen de inglés 2 este domingo a las 16', { fecha: '2026-12-06', hora: '16:00' }],
];
for (const [frase, esperado] of casos) {
  test(frase, () => {
    const r = interpretar(frase, AHORA);
    for (const [k, v] of Object.entries(esperado)) assert.equal(r[k], v, `${k} en "${frase}" → ${JSON.stringify(r)}`);
  });
}
