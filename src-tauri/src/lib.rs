//! urbvocal: Tauri-Hülle um die Python-Engine.
//!
//! Aufgaben der Rust-Seite:
//! - KI-Laufzeit beim ersten Start mit uv einrichten (runtime)
//! - Engine-Prozess starten, Anfragen durchreichen, Ereignisse melden (engine)
//! - getrennte Spuren für den Player bereitstellen (commands::files)

mod child_process;
mod commands;
mod engine;
mod error;
mod paths;
mod runtime;
mod state;

use tauri::{Manager, RunEvent};

use paths::AppPaths;
use state::AppState;

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let paths = AppPaths::resolve(app.handle())?;
            app.manage(AppState::new(paths));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::runtime::runtime_status,
            commands::runtime::runtime_variant_size,
            commands::runtime::runtime_install,
            commands::runtime::runtime_cancel,
            commands::runtime::runtime_remove,
            commands::engine::engine_start,
            commands::engine::engine_send,
            commands::engine::engine_running,
            commands::engine::engine_stop,
            commands::files::read_stem,
            commands::files::app_paths,
        ])
        .build(tauri::generate_context!())
        .expect("Tauri-App konnte nicht gebaut werden");

    app.run(|handle, event| {
        // Beim Beenden Engine und Einrichtung sauber stoppen, sonst bleiben
        // Python-Prozesse im Hintergrund zurück
        if let RunEvent::Exit = event {
            if let Some(state) = handle.try_state::<AppState>() {
                state.installer.cancel();
                state.engine.stop();
            }
        }
    });
}
