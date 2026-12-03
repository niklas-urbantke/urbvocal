//! Alle Ordner und Dateien, die die App verwendet, an einer Stelle.
//!
//! Aufbau im Datenordner der App (unter Linux ~/.local/share/de.urbantke.urbvocal):
//!
//! runtime/            Python, virtuelle Umgebung, uv-Cache, runtime.json
//! data/models/        heruntergeladene KI-Modelle
//! data/jobs/<id>/     Arbeitsordner je Auftrag mit den getrennten Spuren
//! data/logs/          Logdateien von Engine und Einrichtung

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::error::AppResult;

#[derive(Debug, Clone)]
pub struct AppPaths {
    pub root: PathBuf,
    /// Quelltext der Engine (im Paket als Ressource, in der Entwicklung im Repo)
    pub engine_src: PathBuf,
    /// Mitgeliefertes uv-Binary
    pub uv_binary: PathBuf,
}

impl AppPaths {
    pub fn resolve(app: &AppHandle) -> AppResult<Self> {
        let root = app.path().app_data_dir()?;
        std::fs::create_dir_all(&root)?;
        Ok(Self {
            root,
            engine_src: locate_engine_source(app)?,
            uv_binary: locate_uv_binary()?,
        })
    }

    pub fn runtime_dir(&self) -> PathBuf {
        self.root.join("runtime")
    }

    pub fn venv_dir(&self) -> PathBuf {
        self.runtime_dir().join("venv")
    }

    pub fn python_install_dir(&self) -> PathBuf {
        self.runtime_dir().join("python")
    }

    pub fn uv_cache_dir(&self) -> PathBuf {
        self.runtime_dir().join("cache")
    }

    pub fn manifest_file(&self) -> PathBuf {
        self.runtime_dir().join("runtime.json")
    }

    pub fn data_dir(&self) -> PathBuf {
        self.root.join("data")
    }

    pub fn jobs_dir(&self) -> PathBuf {
        self.data_dir().join("jobs")
    }

    pub fn logs_dir(&self) -> PathBuf {
        self.data_dir().join("logs")
    }

    /// Python-Interpreter der virtuellen Umgebung
    pub fn venv_python(&self) -> PathBuf {
        if cfg!(windows) {
            self.venv_dir().join("Scripts").join("python.exe")
        } else {
            self.venv_dir().join("bin").join("python")
        }
    }

    /// Ordner, der als PYTHONPATH dient (enthält das Paket urbvocal_engine)
    pub fn engine_pythonpath(&self) -> &Path {
        &self.engine_src
    }

    pub fn engine_requirements(&self) -> PathBuf {
        self.engine_src.join("pyproject.toml")
    }
}

/// Sucht den Engine-Quelltext: erst in den gebündelten Ressourcen, dann im Repo.
fn locate_engine_source(app: &AppHandle) -> AppResult<PathBuf> {
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("engine");
        if bundled.join("urbvocal_engine").is_dir() {
            return Ok(bundled);
        }
    }
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("engine");
    if repo.join("urbvocal_engine").is_dir() {
        return Ok(repo.canonicalize()?);
    }
    Err(std::io::Error::new(std::io::ErrorKind::NotFound, "Engine-Quelltext nicht gefunden").into())
}

/// Tauri legt Sidecars neben das Programm, ohne Zielplattform im Namen.
fn locate_uv_binary() -> AppResult<PathBuf> {
    let name = if cfg!(windows) { "uv.exe" } else { "uv" };
    let exe_dir = std::env::current_exe()?
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_default();
    let candidate = exe_dir.join(name);
    if candidate.is_file() {
        return Ok(candidate);
    }
    Err(std::io::Error::new(
        std::io::ErrorKind::NotFound,
        "uv nicht gefunden, bitte tools/fetch-uv.sh ausführen",
    )
    .into())
}
