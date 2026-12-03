//! Dateizugriffe für den Player.
//!
//! Die Oberfläche lädt die getrennten Spuren über read_stem als Binärdaten.
//! Erlaubt sind nur Dateien unterhalb des Auftragsordners, damit dieser
//! Befehl nicht zum Lesen beliebiger Dateien missbraucht werden kann.

use std::path::PathBuf;

use tauri::ipc::Response;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

#[tauri::command]
pub async fn read_stem(state: State<'_, AppState>, path: String) -> AppResult<Response> {
    let jobs_dir = state.paths.jobs_dir();
    std::fs::create_dir_all(&jobs_dir)?;
    let jobs_dir = jobs_dir.canonicalize()?;
    let requested = PathBuf::from(&path).canonicalize()?;
    if !requested.starts_with(&jobs_dir) {
        return Err(AppError::Forbidden(path));
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || std::fs::read(requested))
        .await
        .map_err(|e| AppError::Io(std::io::Error::other(e.to_string())))??;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub fn app_paths(state: State<'_, AppState>) -> serde_json::Value {
    serde_json::json!({
        "data": state.paths.data_dir(),
        "jobs": state.paths.jobs_dir(),
        "logs": state.paths.logs_dir(),
        "runtime": state.paths.runtime_dir(),
    })
}
