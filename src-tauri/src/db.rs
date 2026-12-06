//! Almacenamiento local en SQLite.
//! Diseñado para sincronizar en el futuro con la APK:
//!  - id UUID (no autoincremental) → sin choques entre dispositivos
//!  - `actualizado` (ms) + `origen` → resolución "última escritura gana"
//!  - borrado lógico (`borrado = 1`) → los borrados también se sincronizan

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const ESQUEMA: i64 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tarea {
    pub id: String,
    pub titulo: String,
    pub tipo: String,
    pub materia: String,
    pub fecha: Option<String>, // YYYY-MM-DD
    pub hora: Option<String>,  // HH:MM
    pub notas: String,
    pub importante: bool,
    pub hecho: bool,
    pub creado: i64,
    pub actualizado: i64,
    pub borrado: bool,
    pub origen: String,
}

#[derive(Debug, Deserialize)]
pub struct TareaEntrada {
    pub id: Option<String>,
    pub titulo: String,
    pub tipo: String,
    pub materia: String,
    pub fecha: Option<String>,
    pub hora: Option<String>,
    pub notas: String,
    pub importante: bool,
    pub hecho: bool,
}

pub fn ahora_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub struct Db {
    con: Connection,
    pub dispositivo: String,
}

const TIPOS: [&str; 7] = ["examen", "tarea", "laboratorio", "exposicion", "proyecto", "evento", "recordatorio"];

fn fecha_ok(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let (y, m, d) = (&s[0..4], &s[5..7], &s[8..10]);
    match (y.parse::<u32>(), m.parse::<u32>(), d.parse::<u32>()) {
        (Ok(y), Ok(m), Ok(d)) => (1970..=2200).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d),
        _ => false,
    }
}

fn hora_ok(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 5 || b[2] != b':' {
        return false;
    }
    matches!((s[0..2].parse::<u32>(), s[3..5].parse::<u32>()), (Ok(h), Ok(m)) if h < 24 && m < 60)
}

fn recortar(s: &str, max: usize) -> String {
    s.trim().chars().take(max).collect()
}

fn fila(r: &Row) -> rusqlite::Result<Tarea> {
    Ok(Tarea {
        id: r.get(0)?,
        titulo: r.get(1)?,
        tipo: r.get(2)?,
        materia: r.get(3)?,
        fecha: r.get(4)?,
        hora: r.get(5)?,
        notas: r.get(6)?,
        importante: r.get(7)?,
        hecho: r.get(8)?,
        creado: r.get(9)?,
        actualizado: r.get(10)?,
        borrado: r.get(11)?,
        origen: r.get(12)?,
    })
}

const COLS: &str = "id,titulo,tipo,materia,fecha,hora,notas,importante,hecho,creado,actualizado,borrado,origen";

impl Db {
    pub fn abrir(ruta: &Path) -> Result<Self, String> {
        let con = Connection::open(ruta).map_err(|e| e.to_string())?;
        con.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             PRAGMA foreign_keys=ON;
             CREATE TABLE IF NOT EXISTS meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS tareas (
                id TEXT PRIMARY KEY,
                titulo TEXT NOT NULL,
                tipo TEXT NOT NULL,
                materia TEXT NOT NULL DEFAULT '',
                fecha TEXT,
                hora TEXT,
                notas TEXT NOT NULL DEFAULT '',
                importante INTEGER NOT NULL DEFAULT 0,
                hecho INTEGER NOT NULL DEFAULT 0,
                creado INTEGER NOT NULL,
                actualizado INTEGER NOT NULL,
                borrado INTEGER NOT NULL DEFAULT 0,
                origen TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_tareas_fecha ON tareas(fecha);
             CREATE INDEX IF NOT EXISTS idx_tareas_act ON tareas(actualizado);",
        )
        .map_err(|e| e.to_string())?;

        let leer = |c: &Connection, k: &str| -> Option<String> {
            c.query_row("SELECT valor FROM meta WHERE clave=?1", [k], |r| r.get(0))
                .optional()
                .ok()
                .flatten()
        };
        let dispositivo = match leer(&con, "dispositivo") {
            Some(d) => d,
            None => {
                let d = uuid::Uuid::new_v4().to_string();
                con.execute("INSERT INTO meta(clave,valor) VALUES('dispositivo',?1)", [&d])
                    .map_err(|e| e.to_string())?;
                d
            }
        };
        // Punto de enganche para migraciones futuras
        let v: i64 = leer(&con, "esquema").and_then(|s| s.parse().ok()).unwrap_or(0);
        if v < ESQUEMA {
            con.execute(
                "INSERT INTO meta(clave,valor) VALUES('esquema',?1)
                 ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor",
                [ESQUEMA.to_string()],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(Db { con, dispositivo })
    }

    pub fn listar(&self) -> Result<Vec<Tarea>, String> {
        let mut st = self
            .con
            .prepare_cached(&format!(
                "SELECT {COLS} FROM tareas WHERE borrado=0
                 ORDER BY fecha IS NULL, fecha, hora IS NULL, hora, creado"
            ))
            .map_err(|e| e.to_string())?;
        let v = st.query_map([], fila).map_err(|e| e.to_string())?;
        v.collect::<Result<_, _>>().map_err(|e| e.to_string())
    }

    pub fn obtener(&self, id: &str) -> Result<Option<Tarea>, String> {
        self.con
            .query_row(&format!("SELECT {COLS} FROM tareas WHERE id=?1"), [id], fila)
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn guardar(&self, e: TareaEntrada) -> Result<Tarea, String> {
        let titulo = recortar(&e.titulo, 200);
        if titulo.is_empty() {
            return Err("El título no puede estar vacío".into());
        }
        let tipo = if TIPOS.contains(&e.tipo.as_str()) { e.tipo } else { "recordatorio".into() };
        let fecha = e.fecha.filter(|f| !f.is_empty());
        if let Some(f) = &fecha {
            if !fecha_ok(f) {
                return Err("Fecha inválida".into());
            }
        }
        let hora = e.hora.filter(|h| !h.is_empty());
        if let Some(h) = &hora {
            if !hora_ok(h) {
                return Err("Hora inválida".into());
            }
        }
        let ahora = ahora_ms();
        let (id, creado) = match e.id.as_deref().and_then(|i| uuid::Uuid::parse_str(i).ok()) {
            Some(u) => {
                let id = u.to_string();
                let creado = self.obtener(&id)?.map(|t| t.creado).unwrap_or(ahora);
                (id, creado)
            }
            None => (uuid::Uuid::new_v4().to_string(), ahora),
        };
        let t = Tarea {
            id,
            titulo,
            tipo,
            materia: recortar(&e.materia, 100),
            fecha,
            hora,
            notas: recortar(&e.notas, 2000),
            importante: e.importante,
            hecho: e.hecho,
            creado,
            actualizado: ahora,
            borrado: false,
            origen: self.dispositivo.clone(),
        };
        self.escribir(&t)?;
        Ok(t)
    }

    fn escribir(&self, t: &Tarea) -> Result<(), String> {
        self.con
            .execute(
                &format!(
                    "INSERT INTO tareas({COLS}) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)
                     ON CONFLICT(id) DO UPDATE SET titulo=excluded.titulo, tipo=excluded.tipo,
                       materia=excluded.materia, fecha=excluded.fecha, hora=excluded.hora,
                       notas=excluded.notas, importante=excluded.importante, hecho=excluded.hecho,
                       actualizado=excluded.actualizado, borrado=excluded.borrado, origen=excluded.origen"
                ),
                params![
                    t.id, t.titulo, t.tipo, t.materia, t.fecha, t.hora, t.notas, t.importante,
                    t.hecho, t.creado, t.actualizado, t.borrado, t.origen
                ],
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    pub fn marcar(&self, id: &str, hecho: bool) -> Result<(), String> {
        self.con
            .execute(
                "UPDATE tareas SET hecho=?2, actualizado=?3, origen=?4 WHERE id=?1",
                params![id, hecho, ahora_ms(), self.dispositivo],
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    /// Borrado lógico: se conserva la "lápida" para que la APK también lo borre al sincronizar.
    pub fn borrar(&self, id: &str) -> Result<(), String> {
        self.con
            .execute(
                "UPDATE tareas SET borrado=1, actualizado=?2, origen=?3 WHERE id=?1",
                params![id, ahora_ms(), self.dispositivo],
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    // ---------- Sincronización (lista para la APK) ----------

    /// Todo lo que cambió después de `desde` (incluye borrados).
    pub fn cambios_desde(&self, desde: i64) -> Result<Vec<Tarea>, String> {
        let mut st = self
            .con
            .prepare_cached(&format!("SELECT {COLS} FROM tareas WHERE actualizado>?1 ORDER BY actualizado"))
            .map_err(|e| e.to_string())?;
        let v = st.query_map([desde], fila).map_err(|e| e.to_string())?;
        v.collect::<Result<_, _>>().map_err(|e| e.to_string())
    }

    /// Aplica cambios remotos con "última escritura gana". Devuelve cuántos se aplicaron.
    pub fn aplicar_cambios(&mut self, remotos: Vec<Tarea>) -> Result<usize, String> {
        let tx = self.con.transaction().map_err(|e| e.to_string())?;
        let mut n = 0;
        for r in remotos {
            if uuid::Uuid::parse_str(&r.id).is_err()
                || r.fecha.as_deref().is_some_and(|f| !fecha_ok(f))
                || r.hora.as_deref().is_some_and(|h| !hora_ok(h))
            {
                continue;
            }
            let local: Option<(i64, String)> = tx
                .query_row("SELECT actualizado, origen FROM tareas WHERE id=?1", [&r.id], |x| {
                    Ok((x.get(0)?, x.get(1)?))
                })
                .optional()
                .map_err(|e| e.to_string())?;
            let gana = match local {
                None => true,
                Some((t, o)) => r.actualizado > t || (r.actualizado == t && r.origen > o),
            };
            if gana {
                tx.execute(
                    &format!(
                        "INSERT OR REPLACE INTO tareas({COLS}) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)"
                    ),
                    params![
                        r.id,
                        recortar(&r.titulo, 200),
                        if TIPOS.contains(&r.tipo.as_str()) { r.tipo.as_str() } else { "recordatorio" },
                        recortar(&r.materia, 100),
                        r.fecha,
                        r.hora,
                        recortar(&r.notas, 2000),
                        r.importante,
                        r.hecho,
                        r.creado,
                        r.actualizado,
                        r.borrado,
                        recortar(&r.origen, 64)
                    ],
                )
                .map_err(|e| e.to_string())?;
                n += 1;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(n)
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn entrada(t: &str) -> TareaEntrada {
        TareaEntrada {
            id: None,
            titulo: t.into(),
            tipo: "examen".into(),
            materia: "Inglés 2".into(),
            fecha: Some("2026-12-11".into()),
            hora: Some("10:30".into()),
            notas: String::new(),
            importante: false,
            hecho: false,
        }
    }

    #[test]
    fn crud_y_sync() {
        let dir = std::env::temp_dir().join(format!("asis-{}.db", uuid::Uuid::new_v4()));
        let mut a = Db::abrir(&dir).unwrap();
        let t = a.guardar(entrada("Examen de Inglés 2")).unwrap();
        assert_eq!(a.listar().unwrap().len(), 1);
        assert!(a.guardar(TareaEntrada { fecha: Some("2026-13-01".into()), ..entrada("x") }).is_err());
        assert!(a.guardar(TareaEntrada { hora: Some("25:00".into()), ..entrada("x") }).is_err());
        a.marcar(&t.id, true).unwrap();
        assert!(a.obtener(&t.id).unwrap().unwrap().hecho);

        // "otro dispositivo"
        let dir2 = std::env::temp_dir().join(format!("asis-{}.db", uuid::Uuid::new_v4()));
        let mut b = Db::abrir(&dir2).unwrap();
        assert_eq!(b.aplicar_cambios(a.cambios_desde(0).unwrap()).unwrap(), 1);
        std::thread::sleep(std::time::Duration::from_millis(5));
        b.borrar(&t.id).unwrap();
        assert_eq!(a.aplicar_cambios(b.cambios_desde(0).unwrap()).unwrap(), 1);
        assert_eq!(a.listar().unwrap().len(), 0);
        // re-aplicar lo viejo no revive la tarea
        assert_eq!(b.aplicar_cambios(vec![t]).unwrap(), 0);
        let _ = std::fs::remove_file(dir);
        let _ = std::fs::remove_file(dir2);
    }
}
