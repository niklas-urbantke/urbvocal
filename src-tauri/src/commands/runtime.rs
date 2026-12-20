//! Befehle rund um die Einrichtung der KI-Laufzeit.

use tauri::{AppHandle, Manager, State};

use crate::error::{AppError, AppResult};
use crate::runtime::hardware::{self, Variant};
use crate::runtime::{current_state, installer, RuntimeStatus};
use crate::state::AppState;

#[tauri::command]
pub fn runtime_status(app: AppHandle, state: State<'_, AppState>) -> RuntimeStatus {
    let (runtime_state, manifest) = current_state(&state.paths);
    RuntimeStatus {
        state: runtime_state,
        variant: manifest.as_ref().map(|m| m.variant),
        torch_version: manifest.and_then(|m| m.torch_version),
        hardware: hardware::detect(),
        runtime_dir: state.paths.runtime_dir().to_string_lossy().into_owned(),
        home_dir: app.path().home_dir().ok().map(|dir| dir.to_string_lossy().into_owned()),
        installing: state.installer.is_running(),
    }
}

#[tauri::command]
pub fn runtime_variant_size(variant: String) -> AppResult<f32> {
    let variant = Variant::parse(&variant).ok_or_else(|| AppError::InstallFailed(format!("Unbekannte Variante {variant}")))?;
    Ok(variant.approx_download_gb())
}

#[tauri::command]
pub fn runtime_install(app: AppHandle, state: State<'_, AppState>, variant: String) -> AppResult<()> {
    let variant = Variant::parse(&variant).ok_or_else(|| AppError::InstallFailed(format!("Unbekannte Variante {variant}")))?;
    // Eine laufende Engine hält Dateien der Umgebung offen
    state.engine.stop();
    installer::start(app, state.paths.clone(), variant, state.installer.clone())
}

#[tauri::command]
pub fn runtime_cancel(state: State<'_, AppState>) {
    state.installer.cancel();
}

#[tauri::command]
pub fn runtime_remove(state: State<'_, AppState>) -> AppResult<()> {
    if state.installer.is_running() {
        return Err(AppError::InstallRunning);
    }
    state.engine.stop();
    installer::remove(&state.paths)
}
