//! Gemeinsamer Zustand der App, den Tauri an alle Befehle durchreicht.

use std::sync::Arc;

use crate::engine::EngineState;
use crate::paths::AppPaths;
use crate::runtime::installer::InstallerState;

pub struct AppState {
    pub paths: AppPaths,
    pub engine: Arc<EngineState>,
    pub installer: Arc<InstallerState>,
}

impl AppState {
    pub fn new(paths: AppPaths) -> Self {
        Self {
            paths,
            engine: Arc::new(EngineState::default()),
            installer: Arc::new(InstallerState::default()),
        }
    }
}
