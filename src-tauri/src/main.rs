// Oculta la consola en Windows (release)
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    asistente_lib::run()
}
