//! Pfade der App für die Oberfläche (Einstellungen, Ordner und Lizenzen öffnen).
//!
//! Die getrennten Spuren lädt der Player nicht über einen Befehl, sondern
//! direkt über das Asset-Protokoll von Tauri. Dessen Freigabe ist in
//! tauri.conf.json auf den Auftragsordner beschränkt.

use tauri::{AppHandle, Manager, State};

use crate::state::AppState;

#[tauri::command]
pub fn app_paths(app: AppHandle, state: State<'_, AppState>) -> serde_json::Value {
    // Im Paket liegen LICENSE und THIRD_PARTY_NOTICES.md bei den Ressourcen
    let resources = app.path().resource_dir().ok();
    let resource = |name: &str| resources.as_ref().map(|dir| dir.join(name)).filter(|path| path.is_file());
    serde_json::json!({
        "license": resource("LICENSE"),
        "notices": resource("THIRD_PARTY_NOTICES.md"),
        "data": state.paths.data_dir(),
        "jobs": state.paths.jobs_dir(),
        "logs": state.paths.logs_dir(),
        "runtime": state.paths.runtime_dir(),
    })
}
