//! Befehle zum Starten der Engine und zum Senden von Anfragen.

use tauri::{AppHandle, State};

use crate::error::AppResult;
use crate::state::AppState;

#[tauri::command]
pub fn engine_start(app: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    state.engine.start(&app, &state.paths)
}

#[tauri::command]
pub fn engine_send(state: State<'_, AppState>, message: serde_json::Value) -> AppResult<()> {
    state.engine.send(&message)
}

#[tauri::command]
pub fn engine_running(state: State<'_, AppState>) -> bool {
    state.engine.is_running()
}

#[tauri::command]
pub fn engine_stop(state: State<'_, AppState>) {
    state.engine.stop();
}
