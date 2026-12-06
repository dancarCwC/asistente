// Intérprete de frases en español → tarea estructurada.
// Ej: "examen para este viernes a las 10:30 de inglés 2"
//   → { tipo:'examen', materia:'Inglés 2', fecha:'2026-12-11', hora:'10:30', ... }
// Sin dependencias; se ejecuta igual en Windows (WebView2) y en Android.

const DIAS = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MESES = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};
const NUM = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7,
  ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};
const NUM_RE = '\\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce';

// Tipo de tarea → patrón (sobre texto sin tildes, en minúsculas)
const TIPOS = [
  ['examen', 'examen(?:es)?|parcial|final|quiz|prueba|evaluacion|defensa'],
  ['laboratorio', 'laboratorio|lab|informe'],
  ['exposicion', 'exposicion|presentacion|expo|seminario'],
  ['proyecto', 'proyecto|entrega|avance'],
  ['tarea', 'tarea|deber|practica|ejercicios|taller|trabajo|investigacion|resumen'],
  ['evento', 'reunion|cita|clase|consulta|auxiliatura|evento'],
];

const RELLENO = new Set([
  'recuerdame', 'recordar', 'recuerda', 'recordatorio', 'anota', 'anotar', 'agenda', 'agendar',
  'tengo', 'tenemos', 'hay', 'un', 'una', 'el', 'la', 'los', 'las', 'mi', 'para', 'de', 'del',
  'a', 'al', 'que', 'y', 'e', 'dia', 'por', 'en', 'hasta', 'entregar', 'presentar', 'rendir', 'dar',
  'hacer', 'entrega', 'importante', 'urgente', 'materia',
]);
const MINUS_TITULO = new Set(['de', 'del', 'y', 'e', 'la', 'el', 'en', 'a', 'para', 'con', 'los', 'las']);

const MASK = '\u0001';

const quitarTildes = (s) =>
  s.split('').map((c) => (c.normalize('NFD')[0] || c).toLowerCase().charAt(0) || c).join('');

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sumarDias = (base, n) => {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + n);
  return d;
};
const fechaValida = (y, m, d) => {
  const f = new Date(y, m - 1, d);
  return f.getFullYear() === y && f.getMonth() === m - 1 && f.getDate() === d ? f : null;
};
const aNum = (t) => (t == null ? null : /^\d+$/.test(t) ? parseInt(t, 10) : NUM[t] ?? null);

const tituloCaso = (s) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => {
      const n = quitarTildes(w);
      if (i > 0 && MINUS_TITULO.has(n)) return w.toLowerCase();
      if (/^[ivx]+$/i.test(w) && w.length <= 4 && i > 0) return w.toUpperCase(); // Control II
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');

export function interpretar(textoOriginal, ahora = new Date()) {
  const original = String(textoOriginal || '').slice(0, 500);
  let w = quitarTildes(original); // misma longitud que `original`
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const out = { tipo: 'recordatorio', materia: '', titulo: '', fecha: null, hora: null, notas: '', importante: false };

  // Consume la primera coincidencia de `re` y la enmascara para que no se reutilice.
  const tomar = (re) => {
    const m = re.exec(w);
    if (!m) return null;
    w = w.slice(0, m.index) + MASK.repeat(m[0].length) + w.slice(m.index + m[0].length);
    return m;
  };

  if (tomar(/\b(importante|urgente)\b/)) out.importante = true;

  // ---------- HORA ----------
  let h = null, min = 0, periodo = null, ampm = null;
  let m = tomar(new RegExp(
    `\\b(?:a\\s+)?las?\\s+(${NUM_RE})(?:\\s*(?::|\\.|h)\\s*(\\d{2}))?(?:\\s+y\\s+(media|cuarto|\\d{1,2}))?` +
    `(?:\\s*(am|pm|a\\.\\s?m\\.?|p\\.\\s?m\\.?|hrs?\\b|horas))?` +
    `(?:\\s+(?:de|en|por)\\s+la\\s+(manana|tarde|noche|madrugada))?`));
  if (m) {
    h = aNum(m[1]);
    if (m[2]) min = parseInt(m[2], 10);
    else if (m[3]) min = m[3] === 'media' ? 30 : m[3] === 'cuarto' ? 15 : parseInt(m[3], 10);
    ampm = m[4] ? m[4][0] : null;
    periodo = m[5] || null;
  } else if ((m = tomar(/\b(\d{1,2})\s*(?::|h)\s*(\d{2})\s*(am|pm|a\.\s?m\.?|p\.\s?m\.?)?/))) {
    h = +m[1]; min = +m[2]; ampm = m[3] ? m[3][0] : 'x';
  } else if ((m = tomar(/\b(\d{1,2})\s*(am|pm|a\.\s?m\.?|p\.\s?m\.?)(?![a-z])/))) {
    h = +m[1]; ampm = m[2][0];
  } else if (tomar(/\b(?:al?\s+)?mediodia\b/)) {
    h = 12; ampm = 'x';
  } else if (tomar(/\b(?:a\s+la\s+)?medianoche\b/)) {
    h = 23; min = 59; ampm = 'x';
  }
  if (h != null && h <= 24 && min < 60) {
    if (ampm === 'p' && h < 12) h += 12;
    else if (ampm === 'a' && h === 12) h = 0;
    else if (!ampm && (periodo === 'tarde' || periodo === 'noche') && h < 12) h += 12;
    else if (!ampm && !periodo && h >= 1 && h <= 6) h += 12; // "a las 3" → 15:00 (horario universitario)
    if (h === 24) h = 0;
    out.hora = `${pad(h)}:${pad(min)}`;
  }
  // Franja sin hora exacta: solo se descarta del texto
  tomar(/\b(?:en|por|de)\s+la\s+(?:manana|tarde|noche)\b/);

  // ---------- FECHA ----------
  let fecha = null;
  const P = '(?:\\bpara\\s+)?';
  if (tomar(new RegExp(`${P}\\bpasado\\s+manana\\b`))) fecha = sumarDias(hoy, 2);
  else if (tomar(new RegExp(`${P}\\bmanana\\b`))) fecha = sumarDias(hoy, 1);
  else if (tomar(new RegExp(`${P}\\b(?:hoy|esta\\s+noche|esta\\s+tarde)\\b`))) fecha = hoy;

  if (!fecha && (m = tomar(new RegExp(`\\b(?:en|dentro\\s+de)\\s+(\\d+|${NUM_RE})\\s+(dias?|semanas?)\\b`)))) {
    const n = aNum(m[1]);
    if (n != null) fecha = sumarDias(hoy, m[2].startsWith('semana') ? n * 7 : n);
  }

  // "15 de diciembre (de 2026)"
  if (!fecha && (m = tomar(new RegExp(
    `${P}(?:\\b(?:el\\s+)?(?:dia\\s+)?)?(?:(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\\s+)?` +
    `\\b(\\d{1,2})\\s+de\\s+(${Object.keys(MESES).join('|')})(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?\\b`)))) {
    fecha = resolverDiaMes(+m[1], MESES[m[2]], m[3] ? +m[3] : null, hoy);
  }
  // "15/12", "15-12-2026"
  if (!fecha && (m = tomar(new RegExp(`${P}(?:\\b(?:el\\s+)?(?:dia\\s+)?)?\\b(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?\\b`)))) {
    let y = m[3] ? +m[3] : null;
    if (y != null && y < 100) y += 2000;
    fecha = resolverDiaMes(+m[1], +m[2], y, hoy);
  }
  // "este viernes", "el próximo lunes", "el martes de la próxima semana"
  if (!fecha && (m = tomar(new RegExp(
    `${P}\\b(?:(este|esta|el|la|proximo|proxima|siguiente)\\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)` +
    `(?:\\s+(que\\s+viene|proximo|siguiente|de\\s+la\\s+(?:proxima\\s+semana|semana\\s+que\\s+viene)))?\\b`)))) {
    const objetivo = DIAS[m[2]];
    const pref = m[1] || '';
    const suf = m[3] || '';
    let diff = (objetivo - hoy.getDay() + 7) % 7;
    if (suf.startsWith('de la')) {
      // día dentro de la semana siguiente (lunes a domingo)
      const lunesProx = sumarDias(hoy, ((1 - hoy.getDay() + 7) % 7) || 7);
      diff = Math.round((sumarDias(lunesProx, (objetivo + 6) % 7) - hoy) / 864e5);
    } else if (diff === 0 && !(pref === 'este' || pref === 'esta')) diff = 7;
    fecha = sumarDias(hoy, diff);
  }
  if (!fecha && tomar(new RegExp(`${P}\\b(?:la\\s+)?(?:proxima\\s+semana|semana\\s+que\\s+viene)\\b`))) fecha = sumarDias(hoy, 7);
  // "el 15", "para el día 20"
  if (!fecha && (m = tomar(new RegExp(`${P}\\b(?:el\\s+dia|el|dia)\\s+(\\d{1,2})\\b`)))) {
    const d = +m[1];
    let f = fechaValida(hoy.getFullYear(), hoy.getMonth() + 1, d);
    if (f && f < hoy) f = fechaValida(hoy.getFullYear() + (hoy.getMonth() === 11 ? 1 : 0), ((hoy.getMonth() + 1) % 12) + 1, d);
    fecha = f;
  }
  if (fecha) out.fecha = iso(fecha);

  // ---------- TIPO ----------
  let etiqueta = '';
  for (const [tipo, pat] of TIPOS) {
    const re = new RegExp(
      `\\b(?:(primer|primero|primera|segundo|segunda|tercer|tercero|tercera|cuarto|cuarta|ultimo|ultima)\\s+)?(?:${pat})` +
      `(?:\\s+(final|parcial|grupal|individual|n?\\d{1,2}))?\\b`);
    const mm = re.exec(w);
    if (mm) {
      etiqueta = original.substr(mm.index, mm[0].length);
      w = w.slice(0, mm.index) + MASK.repeat(mm[0].length) + w.slice(mm.index + mm[0].length);
      out.tipo = tipo;
      break;
    }
  }

  // ---------- MATERIA / TÍTULO ----------
  let resto = '';
  for (let i = 0; i < original.length; i++) resto += w[i] === MASK ? ' ' : original[i];
  resto = resto.replace(/\s+/g, ' ').trim();

  // separador entre materia y notas
  let notas = '';
  const sep = /\s(?:sobre|acerca\s+de|acerca|del\s+tema|tema|capitulo|cap\.)\s|\s*[:;,]\s|\s-\s/i.exec(quitarTildes(resto));
  let cuerpo = resto;
  if (sep) {
    notas = resto.slice(sep.index).replace(/^\s*[:;,-]?\s*/, '').trim();
    cuerpo = resto.slice(0, sep.index);
  }
  const limpiar = (s) => {
    const p = s.split(/\s+/).filter(Boolean);
    while (p.length && RELLENO.has(quitarTildes(p[0]).replace(/[^a-z]/g, ''))) p.shift();
    while (p.length && RELLENO.has(quitarTildes(p[p.length - 1]).replace(/[^a-z]/g, ''))) p.pop();
    return p.join(' ').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '');
  };
  cuerpo = limpiar(cuerpo);
  out.notas = notas;

  const etq = etiqueta ? etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1).toLowerCase() : '';
  if (etiqueta) {
    out.materia = tituloCaso(cuerpo);
    out.titulo = out.materia ? `${etq} de ${out.materia}` : etq;
  } else {
    out.titulo = cuerpo ? cuerpo.charAt(0).toUpperCase() + cuerpo.slice(1) : original.trim();
    // "estudiar para control 2" → materia probable tras "para|de"
    const mm = /\b(?:para|de)\s+(.+)$/i.exec(cuerpo);
    if (mm) out.materia = tituloCaso(limpiar(mm[1]));
  }
  if (!out.titulo) out.titulo = 'Recordatorio';
  return out;
}

function resolverDiaMes(d, mes, y, hoy) {
  if (y != null) return fechaValida(y, mes, d);
  let f = fechaValida(hoy.getFullYear(), mes, d);
  if (f && f < hoy) f = fechaValida(hoy.getFullYear() + 1, mes, d);
  return f;
}
