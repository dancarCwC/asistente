import { interpretar } from './parser.js';

// ---------- Puente con Rust (con simulador para probar en un navegador normal) ----------
const tauri = window.__TAURI__?.core;
const api = tauri ? (cmd, args) => tauri.invoke(cmd, args) : simulador();

const $ = (s) => document.querySelector(s);
const el = (tag, cls, txt) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt; // nunca innerHTML con datos del usuario
  return e;
};
const pad = (n) => String(n).padStart(2, '0');
const isoDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtLargo = new Intl.DateTimeFormat('es-BO', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtCorto = new Intl.DateTimeFormat('es-BO', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtMes = new Intl.DateTimeFormat('es-BO', { month: 'long', year: 'numeric' });
const may = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ICONO = { examen: '📝', tarea: '📚', laboratorio: '🔬', exposicion: '🎤', proyecto: '🛠️', evento: '📅', recordatorio: '🔔' };

const st = {
  tareas: [],
  mes: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  dia: isoDe(new Date()),
  vista: 'dia',
  editando: null,
};

function color(t) {
  const clave = (t.materia || t.tipo).toLowerCase();
  let h = 0;
  for (const c of clave) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 65% 50%)`;
}

function diasHasta(fecha) {
  const hoy = deIso(isoDe(new Date()));
  return Math.round((deIso(fecha) - hoy) / 864e5);
}
function cuando(t) {
  if (!t.fecha) return 'Sin fecha';
  const n = diasHasta(t.fecha);
  const rel = n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : n > 0 ? `en ${n} días` : `hace ${-n} días`;
  return `${fmtCorto.format(deIso(t.fecha))}${t.hora ? ' · ' + t.hora : ''} (${rel})`;
}

// ---------- Datos ----------
async function cargar() {
  try {
    st.tareas = await api('listar');
  } catch (e) { aviso('Error al leer datos: ' + e); }
  pintar();
}

async function guardar(t) {
  const g = await api('guardar', { tarea: {
    id: t.id ?? null, titulo: t.titulo, tipo: t.tipo, materia: t.materia ?? '',
    fecha: t.fecha || null, hora: t.hora || null, notas: t.notas ?? '',
    importante: !!t.importante, hecho: !!t.hecho,
  } });
  await cargar();
  return g;
}

// ---------- Entrada en lenguaje natural ----------
const entrada = $('#entrada');
entrada.addEventListener('input', () => previsualizar(entrada.value));

function previsualizar(txt) {
  const vp = $('#vista-previa');
  vp.replaceChildren();
  if (!txt.trim()) return vp.classList.add('oculto');
  vp.classList.remove('oculto');
  const r = interpretar(txt);
  vp.append(
    el('span', 'chip', `${ICONO[r.tipo]} ${r.titulo}`),
    el('span', r.fecha ? 'chip' : 'chip falta', r.fecha ? fmtLargo.format(deIso(r.fecha)) : 'sin fecha'),
    el('span', r.hora ? 'chip' : 'chip falta', r.hora ?? 'sin hora'),
  );
  if (r.notas) vp.append(el('span', 'chip', '📎 ' + r.notas));
  if (r.importante) vp.append(el('span', 'chip urgente', '¡Importante!'));
}

$('#form-frase').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const txt = entrada.value.trim();
  if (!txt) return;
  const r = interpretar(txt);
  if (!r.fecha) { abrirDialogo({ ...r, hecho: false }); return; } // falta la fecha: que la elija
  try {
    const g = await guardar(r);
    entrada.value = '';
    previsualizar('');
    irA(g.fecha);
    aviso(`Guardado: ${g.titulo} — ${cuando(g)}`, 'Editar', () => abrirDialogo(g));
  } catch (e) { aviso('No se pudo guardar: ' + e); }
});

// ---------- Calendario ----------
function irA(fecha) {
  if (!fecha) return;
  const d = deIso(fecha);
  st.mes = new Date(d.getFullYear(), d.getMonth(), 1);
  st.dia = fecha;
  cambiarVista('dia');
}

function pintarCalendario() {
  $('#titulo-mes').textContent = may(fmtMes.format(st.mes));
  const rej = $('#rejilla');
  rej.replaceChildren();
  const porDia = new Map();
  for (const t of st.tareas) if (t.fecha) (porDia.get(t.fecha) ?? porDia.set(t.fecha, []).get(t.fecha)).push(t);

  const inicio = new Date(st.mes);
  inicio.setDate(1 - ((st.mes.getDay() + 6) % 7)); // lunes de la primera semana
  const hoy = isoDe(new Date());
  for (let i = 0; i < 42; i++) {
    const d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i);
    const f = isoDe(d);
    const c = el('button', 'celda');
    if (d.getMonth() !== st.mes.getMonth()) c.classList.add('fuera');
    if (f === hoy) c.classList.add('hoy');
    if (f === st.dia && st.vista === 'dia') c.classList.add('sel');
    c.append(el('span', 'num', d.getDate()));
    const ts = porDia.get(f) ?? [];
    ts.slice(0, 3).forEach((t) => {
      const m = el('span', 'mini' + (t.hecho ? ' hecho' : ''), `${t.hora ? t.hora + ' ' : ''}${t.titulo}`);
      m.style.setProperty('--c', color(t));
      c.append(m);
    });
    if (ts.length > 3) c.append(el('span', 'mas', `+${ts.length - 3} más`));
    c.addEventListener('click', () => { st.dia = f; cambiarVista('dia'); });
    c.addEventListener('dblclick', () => abrirDialogo({ fecha: f, tipo: 'tarea', titulo: '', materia: '', notas: '' }));
    rej.append(c);
  }
}

// ---------- Panel lateral ----------
function cambiarVista(v) {
  st.vista = v;
  document.querySelectorAll('.pestana').forEach((b) => b.classList.toggle('activa', b.dataset.vista === v));
  pintar();
}
document.querySelectorAll('.pestana').forEach((b) => b.addEventListener('click', () => cambiarVista(b.dataset.vista)));

function pintarLista() {
  const hoy = isoDe(new Date());
  let items, titulo;
  if (st.vista === 'dia') {
    items = st.tareas.filter((t) => t.fecha === st.dia);
    titulo = may(fmtLargo.format(deIso(st.dia)));
  } else if (st.vista === 'proximos') {
    items = st.tareas.filter((t) => !t.hecho && (!t.fecha || t.fecha >= hoy));
    titulo = 'Lo que viene';
  } else {
    items = st.tareas.filter((t) => !t.hecho && t.fecha && t.fecha < hoy);
    titulo = 'Pendientes de días pasados';
  }
  $('#titulo-panel').textContent = titulo;
  const ul = $('#lista');
  ul.replaceChildren();
  $('#vacio').classList.toggle('oculto', items.length > 0);
  for (const t of items) {
    const li = el('li', 'item' + (t.hecho ? ' hecho' : ''));
    li.style.setProperty('--c', color(t));
    const chk = el('input');
    chk.type = 'checkbox';
    chk.checked = t.hecho;
    chk.title = 'Marcar como hecho';
    chk.addEventListener('click', (e) => e.stopPropagation());
    chk.addEventListener('change', async () => { await api('marcar', { id: t.id, hecho: chk.checked }); cargar(); });
    const cuerpo = el('div');
    cuerpo.append(el('div', 'tit', `${ICONO[t.tipo] ?? ''} ${t.titulo}`));
    const n = t.fecha ? diasHasta(t.fecha) : null;
    cuerpo.append(el('div', 'meta' + (!t.hecho && n != null && n <= 1 ? ' urgente' : ''), cuando(t)));
    if (t.notas) cuerpo.append(el('div', 'meta', t.notas));
    li.append(chk, cuerpo);
    li.addEventListener('click', () => abrirDialogo(t));
    ul.append(li);
  }
}

function pintar() {
  pintarCalendario();
  pintarLista();
  const dl = $('#materias');
  dl.replaceChildren(...[...new Set(st.tareas.map((t) => t.materia).filter(Boolean))].map((m) => { const o = el('option'); o.value = m; return o; }));
}

$('#mes-ant').addEventListener('click', () => { st.mes = new Date(st.mes.getFullYear(), st.mes.getMonth() - 1, 1); pintar(); });
$('#mes-sig').addEventListener('click', () => { st.mes = new Date(st.mes.getFullYear(), st.mes.getMonth() + 1, 1); pintar(); });
$('#ir-hoy').addEventListener('click', () => irA(isoDe(new Date())));

// ---------- Diálogo de edición ----------
const dlg = $('#dlg');
const form = $('#form-tarea');
function abrirDialogo(t) {
  st.editando = t;
  $('#dlg-titulo').textContent = t.id ? 'Editar' : 'Nueva tarea';
  $('#dlg-borrar').classList.toggle('oculto', !t.id);
  form.titulo.value = t.titulo ?? '';
  form.tipo.value = t.tipo ?? 'tarea';
  form.materia.value = t.materia ?? '';
  form.fecha.value = t.fecha ?? '';
  form.hora.value = t.hora ?? '';
  form.notas.value = t.notas ?? '';
  form.importante.checked = !!t.importante;
  dlg.showModal();
  (t.fecha ? form.titulo : form.fecha).focus();
}
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  try {
    const g = await guardar({
      ...st.editando,
      titulo: form.titulo.value, tipo: form.tipo.value, materia: form.materia.value,
      fecha: form.fecha.value, hora: form.hora.value, notas: form.notas.value, importante: form.importante.checked,
    });
    dlg.close();
    if (!st.editando.id) { entrada.value = ''; previsualizar(''); }
    irA(g.fecha);
  } catch (e) { aviso('No se pudo guardar: ' + e); }
});
$('#dlg-cancelar').addEventListener('click', () => dlg.close());
$('#dlg-borrar').addEventListener('click', async () => {
  const t = st.editando;
  await api('borrar', { id: t.id });
  dlg.close();
  await cargar();
  aviso(`Eliminado: ${t.titulo}`, 'Deshacer', () => guardar({ ...t, hecho: t.hecho }));
});

// ---------- Avisos ----------
let temporizador;
function aviso(texto, accion, fn) {
  const a = $('#aviso');
  a.replaceChildren(el('span', null, texto));
  if (accion) {
    const b = el('button', null, accion);
    b.addEventListener('click', () => { a.classList.add('oculto'); fn(); });
    a.append(b);
  }
  a.classList.remove('oculto');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => a.classList.add('oculto'), 6000);
}

// ---------- Recordatorios (notificaciones de Windows) ----------
const CLAVE_AVISOS = 'avisados-v1';
let avisados;
try { avisados = new Set(JSON.parse(localStorage.getItem(CLAVE_AVISOS) || '[]')); } catch { avisados = new Set(); }

function revisarRecordatorios() {
  const ahora = Date.now();
  for (const t of st.tareas) {
    if (t.hecho || !t.fecha) continue;
    const [y, m, d] = t.fecha.split('-').map(Number);
    const [hh, mm] = (t.hora || '07:00').split(':').map(Number);
    const vence = new Date(y, m - 1, d, hh, mm).getTime();
    if (ahora >= vence) continue;
    const marcas = t.hora
      ? [[vence - 864e5, 'mañana'], [vence - 36e5, 'en 1 hora']]
      : [[new Date(y, m - 1, d - 1, 20, 0).getTime(), 'mañana'], [vence, 'hoy']];
    // Solo el aviso más reciente que ya corresponde (evita ráfagas al abrir la app)
    for (let i = marcas.length - 1; i >= 0; i--) {
      const clave = `${t.id}|${t.fecha}|${t.hora}|${i}`;
      if (ahora >= marcas[i][0]) {
        if (!avisados.has(clave)) {
          for (let j = 0; j <= i; j++) avisados.add(`${t.id}|${t.fecha}|${t.hora}|${j}`);
          api('notificar', { titulo: `${ICONO[t.tipo] ?? ''} ${t.titulo}`, cuerpo: `Es ${marcas[i][1]}${t.hora ? ' a las ' + t.hora : ''}` }).catch(() => {});
        }
        break;
      }
    }
  }
  try { localStorage.setItem(CLAVE_AVISOS, JSON.stringify([...avisados].slice(-2000))); } catch {}
}

// ---------- Actualizaciones ----------
async function buscarActualizacion(manual) {
  const estado = $('#estado-act');
  if (manual) estado.textContent = 'Buscando…';
  try {
    const a = await api('buscar_actualizacion');
    if (a) {
      estado.textContent = `Versión ${a.version} disponible`;
      aviso(`Nueva versión ${a.version} disponible`, 'Actualizar ahora', instalar);
    } else if (manual) estado.textContent = 'Ya tienes la última versión';
  } catch (e) {
    if (manual) estado.textContent = 'No se pudo comprobar (¿sin internet?)';
  }
}
async function instalar() {
  $('#estado-act').textContent = 'Descargando e instalando… la app se reiniciará';
  try { await api('instalar_actualizacion'); } catch (e) { $('#estado-act').textContent = 'Error al actualizar: ' + e; }
}
$('#btn-act').addEventListener('click', () => buscarActualizacion(true));

// ---------- Atajos ----------
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey && e.key.toLowerCase() === 'n') || (e.key === '/' && document.activeElement !== entrada && !dlg.open)) {
    e.preventDefault();
    entrada.focus();
  }
});
document.addEventListener('contextmenu', (e) => { if (tauri) e.preventDefault(); });

// ---------- Inicio ----------
(async () => {
  await cargar();
  try { const i = await api('info'); $('#version').textContent = `v${i.version}`; } catch {}
  revisarRecordatorios();
  setInterval(revisarRecordatorios, 60_000);
  setInterval(() => { if (isoDe(new Date()) !== st.hoyPintado) { st.hoyPintado = isoDe(new Date()); pintar(); } }, 60_000);
  st.hoyPintado = isoDe(new Date());
  setTimeout(() => buscarActualizacion(false), 5000);
  setInterval(() => buscarActualizacion(false), 6 * 36e5);
})();

// ---------- Simulador (solo fuera de Tauri, para desarrollo en navegador) ----------
function simulador() {
  const leer = () => { try { return JSON.parse(localStorage.getItem('sim') || '[]'); } catch { return []; } };
  const esc = (v) => localStorage.setItem('sim', JSON.stringify(v));
  return async (cmd, a = {}) => {
    let v = leer();
    switch (cmd) {
      case 'listar': return v.filter((t) => !t.borrado).sort((x, y) => (x.fecha || '9') .localeCompare(y.fecha || '9') || (x.hora || '').localeCompare(y.hora || ''));
      case 'guardar': {
        const t = { ...a.tarea, id: a.tarea.id || crypto.randomUUID(), actualizado: Date.now(), borrado: false };
        v = v.filter((x) => x.id !== t.id); v.push(t); esc(v); return t;
      }
      case 'marcar': v.forEach((t) => { if (t.id === a.id) t.hecho = a.hecho; }); esc(v); return;
      case 'borrar': v.forEach((t) => { if (t.id === a.id) t.borrado = true; }); esc(v); return;
      case 'info': return { version: 'dev', dispositivo: 'navegador' };
      case 'notificar': console.log('🔔', a.titulo, a.cuerpo); return;
      default: return null;
    }
  };
}
