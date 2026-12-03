//! Fehlertyp für alle Befehle, die die Oberfläche aufruft.
//!
//! Tauri verlangt, dass Fehler serialisierbar sind. Die Oberfläche bekommt
//! einen kurzen Code zum Verzweigen und eine lesbare Meldung.

use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
    #[error("Die KI-Laufzeit ist noch nicht eingerichtet")]
    RuntimeMissing,
    #[error("Die Einrichtung läuft bereits")]
    InstallRunning,
    #[error("Einrichtung fehlgeschlagen: {0}")]
    InstallFailed(String),
    #[error("Die Engine läuft nicht")]
    EngineNotRunning,
    #[error("Zugriff verweigert: {0}")]
    Forbidden(String),
    #[error("{0}")]
    Tauri(#[from] tauri::Error),
}

impl AppError {
    fn code(&self) -> &'static str {
        match self {
            AppError::Io(_) => "io",
            AppError::Json(_) => "json",
            AppError::RuntimeMissing => "runtime_missing",
            AppError::InstallRunning => "install_running",
            AppError::InstallFailed(_) => "install_failed",
            AppError::EngineNotRunning => "engine_not_running",
            AppError::Forbidden(_) => "forbidden",
            AppError::Tauri(_) => "tauri",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("AppError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;
