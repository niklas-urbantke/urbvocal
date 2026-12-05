//! Pfade der App für die Oberfläche (Einstellungen, Ordner öffnen).
//!
//! Die getrennten Spuren lädt der Player nicht über einen Befehl, sondern
//! direkt über das Asset-Protokoll von Tauri. Dessen Freigabe ist in
//! tauri.conf.json auf den Auftragsordner beschränkt.

use tauri::State;

use crate::state::AppState;

#[tauri::command]
pub fn app_paths(state: State<'_, AppState>) -> serde_json::Value {
    serde_json::json!({
        "data": state.paths.data_dir(),
        "jobs": state.paths.jobs_dir(),
        "logs": state.paths.logs_dir(),
        "runtime": state.paths.runtime_dir(),
    })
}
