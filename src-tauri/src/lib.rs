mod db;

use db::{Db, Tarea, TareaEntrada};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

struct Estado(Mutex<Db>);

type R<T> = Result<T, String>;

fn bloquear<'a>(s: &'a State<Estado>) -> R<std::sync::MutexGuard<'a, Db>> {
    s.0.lock().map_err(|_| "Base de datos ocupada".to_string())
}

// ---------------- Comandos de datos ----------------

#[tauri::command]
fn listar(s: State<Estado>) -> R<Vec<Tarea>> {
    bloquear(&s)?.listar()
}

#[tauri::command]
fn guardar(s: State<Estado>, tarea: TareaEntrada) -> R<Tarea> {
    bloquear(&s)?.guardar(tarea)
}

#[tauri::command]
fn marcar(s: State<Estado>, id: String, hecho: bool) -> R<()> {
    bloquear(&s)?.marcar(&id, hecho)
}

#[tauri::command]
fn borrar(s: State<Estado>, id: String) -> R<()> {
    bloquear(&s)?.borrar(&id)
}

/// Para la futura APK: exporta lo cambiado desde una marca de tiempo (ms).
#[tauri::command]
fn cambios_desde(s: State<Estado>, desde: i64) -> R<Vec<Tarea>> {
    bloquear(&s)?.cambios_desde(desde)
}

/// Para la futura APK: importa cambios remotos (última escritura gana).
#[tauri::command]
fn aplicar_cambios(s: State<Estado>, cambios: Vec<Tarea>) -> R<usize> {
    if cambios.len() > 50_000 {
        return Err("Demasiados cambios en un solo lote".into());
    }
    bloquear(&s)?.aplicar_cambios(cambios)
}

#[derive(Serialize)]
struct Info {
    version: String,
    dispositivo: String,
}

#[tauri::command]
fn info(app: AppHandle, s: State<Estado>) -> R<Info> {
    Ok(Info {
        version: app.package_info().version.to_string(),
        dispositivo: bloquear(&s)?.dispositivo.clone(),
    })
}

#[tauri::command]
fn notificar(app: AppHandle, titulo: String, cuerpo: String) -> R<()> {
    let t: String = titulo.chars().take(120).collect();
    let c: String = cuerpo.chars().take(300).collect();
    app.notification().builder().title(t).body(c).show().map_err(|e| e.to_string())
}

// ---------------- Actualizaciones (solo escritorio) ----------------

#[derive(Serialize)]
struct InfoActualizacion {
    version: String,
    notas: Option<String>,
}

#[cfg(desktop)]
#[tauri::command]
async fn buscar_actualizacion(app: AppHandle) -> R<Option<InfoActualizacion>> {
    use tauri_plugin_updater::UpdaterExt;
    let act = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    Ok(act.map(|u| InfoActualizacion { version: u.version.clone(), notas: u.body.clone() }))
}

#[cfg(desktop)]
#[tauri::command]
async fn instalar_actualizacion(app: AppHandle) -> R<()> {
    use tauri_plugin_updater::UpdaterExt;
    let act = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    if let Some(u) = act {
        // Descarga, verifica la firma y reemplaza la versión instalada (sin desinstalar).
        u.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
        app.restart();
    }
    Ok(())
}

#[cfg(mobile)]
#[tauri::command]
async fn buscar_actualizacion() -> R<Option<InfoActualizacion>> {
    Ok(None)
}

#[cfg(mobile)]
#[tauri::command]
async fn instalar_actualizacion() -> R<()> {
    Ok(())
}

// ---------------- Arranque ----------------

#[cfg(desktop)]
fn mostrar(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[cfg(desktop)]
fn bandeja(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let abrir = MenuItem::with_id(app, "abrir", "Abrir asistente", true, None::<&str>)?;
    let salir = MenuItem::with_id(app, "salir", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&abrir, &salir])?;
    let mut b = TrayIconBuilder::with_id("principal")
        .tooltip("Asistente")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| match ev.id.as_ref() {
            "abrir" => mostrar(app),
            "salir" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                mostrar(tray.app_handle());
            }
        });
    if let Some(icono) = app.default_window_icon() {
        b = b.icon(icono.clone());
    }
    b.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // Una sola instancia: si se abre otra vez, enfoca la ventana existente.
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| mostrar(app)))
            .plugin(tauri_plugin_updater::Builder::new().build())
            .on_window_event(|w, ev| {
                // Cerrar = ocultar en la bandeja (sigue avisando recordatorios)
                if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                    api.prevent_close();
                    let _ = w.hide();
                }
            });
    }

    builder
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = Db::abrir(&dir.join("asistente.db")).map_err(std::io::Error::other)?;
            app.manage(Estado(Mutex::new(db)));
            #[cfg(desktop)]
            bandeja(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            listar,
            guardar,
            marcar,
            borrar,
            cambios_desde,
            aplicar_cambios,
            info,
            notificar,
            buscar_actualizacion,
            instalar_actualizacion
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar el asistente");
}
