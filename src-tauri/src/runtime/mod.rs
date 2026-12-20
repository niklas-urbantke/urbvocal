//! KI-Laufzeit: Python, PyTorch und die Engine-Pakete in einer eigenen
//! virtuellen Umgebung im Datenordner der App. Eingerichtet wird sie beim
//! ersten Start mit dem mitgelieferten uv.

pub mod hardware;
pub mod installer;
pub mod manifest;

use serde::Serialize;

use crate::paths::AppPaths;
use hardware::{HardwareInfo, Variant};
use manifest::Manifest;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RuntimeState {
    /// Noch nie eingerichtet oder unvollständig
    Missing,
    /// Eingerichtet, aber für eine ältere App-Version
    Outdated,
    Ready,
}

#[derive(Debug, Clone, Serialize)]
pub struct RuntimeStatus {
    pub state: RuntimeState,
    pub variant: Option<Variant>,
    pub torch_version: Option<String>,
    pub hardware: HardwareInfo,
    pub runtime_dir: String,
    /// Home-Ordner des Nutzers; die Oberfläche zeigt Pfade darunter mit ~ an
    pub home_dir: Option<String>,
    pub installing: bool,
}

pub fn current_state(paths: &AppPaths) -> (RuntimeState, Option<Manifest>) {
    let manifest = Manifest::load(&paths.manifest_file());
    let state = match &manifest {
        Some(m) if paths.venv_python().is_file() => {
            if m.app_version == env!("CARGO_PKG_VERSION") {
                RuntimeState::Ready
            } else {
                RuntimeState::Outdated
            }
        }
        _ => RuntimeState::Missing,
    };
    (state, manifest)
}
