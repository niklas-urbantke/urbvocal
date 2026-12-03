//! Richtet die KI-Laufzeit mit uv ein.
//!
//! Ablauf:
//! 1. Python 3.12 als eigenständige Kopie in den Datenordner holen
//! 2. Virtuelle Umgebung anlegen (bei Variantenwechsel neu)
//! 3. PyTorch aus dem passenden Index installieren
//! 4. Engine-Abhängigkeiten und ONNX Runtime installieren
//! 5. Prüfen, ob sich alles importieren lässt
//!
//! Jede Ausgabezeile von uv geht als Ereignis an die Oberfläche, damit der
//! Nutzer bei mehreren Gigabyte Download sieht, dass etwas passiert.

use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use parking_lot::Mutex;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use super::hardware::{hide_console, Variant};
use super::manifest::Manifest;
use super::{current_state, RuntimeState};
use crate::error::{AppError, AppResult};
use crate::paths::AppPaths;

const PYTHON_VERSION: &str = "3.12";
const PYPI: &str = "https://pypi.org/simple";

pub const EVENT_PROGRESS: &str = "runtime://progress";
pub const EVENT_LOG: &str = "runtime://log";
pub const EVENT_FINISHED: &str = "runtime://finished";

#[derive(Clone, Serialize)]
struct ProgressPayload {
    step: usize,
    total: usize,
    key: &'static str,
}

#[derive(Clone, Serialize)]
struct FinishedPayload {
    ok: bool,
    cancelled: bool,
    error: Option<String>,
}

/// Gemeinsamer Zustand, damit eine laufende Einrichtung abgebrochen werden kann
#[derive(Default)]
pub struct InstallerState {
    running: Mutex<bool>,
    cancelled: Mutex<bool>,
    child: Mutex<Option<Child>>,
}

impl InstallerState {
    pub fn is_running(&self) -> bool {
        *self.running.lock()
    }

    pub fn cancel(&self) {
        *self.cancelled.lock() = true;
        if let Some(child) = self.child.lock().as_mut() {
            let _ = child.kill();
        }
    }
}

struct Step {
    key: &'static str,
    run: fn(&Installer) -> AppResult<()>,
}

struct Installer {
    app: AppHandle,
    paths: AppPaths,
    variant: Variant,
    full: bool,
    state: Arc<InstallerState>,
}

/// Startet die Einrichtung im Hintergrund. Das Ergebnis kommt als Ereignis.
pub fn start(app: AppHandle, paths: AppPaths, variant: Variant, state: Arc<InstallerState>) -> AppResult<()> {
    {
        let mut running = state.running.lock();
        if *running {
            return Err(AppError::InstallRunning);
        }
        *running = true;
        *state.cancelled.lock() = false;
    }

    // Gleiche Variante und nur ältere App-Version: PyTorch kann bleiben
    let (runtime_state, manifest) = current_state(&paths);
    let full = !(runtime_state == RuntimeState::Outdated && manifest.map(|m| m.variant) == Some(variant));

    let installer = Installer { app, paths, variant, full, state: state.clone() };
    std::thread::spawn(move || {
        let result = installer.run();
        let cancelled = *installer.state.cancelled.lock();
        *installer.state.running.lock() = false;
        let payload = FinishedPayload {
            ok: result.is_ok(),
            cancelled,
            error: result.err().map(|e| e.to_string()),
        };
        let _ = installer.app.emit(EVENT_FINISHED, payload);
    });
    Ok(())
}

impl Installer {
    fn steps(&self) -> Vec<Step> {
        let mut steps = Vec::new();
        if self.full {
            steps.push(Step { key: "python", run: Installer::install_python });
            steps.push(Step { key: "venv", run: Installer::create_venv });
            steps.push(Step { key: "torch", run: Installer::install_torch });
        }
        steps.push(Step { key: "engine", run: Installer::install_engine });
        steps.push(Step { key: "verify", run: Installer::verify });
        steps
    }

    fn run(&self) -> AppResult<()> {
        std::fs::create_dir_all(self.paths.runtime_dir())?;
        let steps = self.steps();
        let total = steps.len();
        for (index, step) in steps.iter().enumerate() {
            if *self.state.cancelled.lock() {
                return Err(AppError::InstallFailed("abgebrochen".into()));
            }
            let _ = self.app.emit(EVENT_PROGRESS, ProgressPayload { step: index + 1, total, key: step.key });
            (step.run)(self)?;
        }
        self.write_manifest()
    }

    fn install_python(&self) -> AppResult<()> {
        self.uv(&["python", "install", PYTHON_VERSION])
    }

    fn create_venv(&self) -> AppResult<()> {
        let venv = self.paths.venv_dir();
        if venv.exists() {
            std::fs::remove_dir_all(&venv)?;
        }
        let venv_arg = path_arg(&venv);
        self.uv(&["venv", "--python", PYTHON_VERSION, &venv_arg])
    }

    fn install_torch(&self) -> AppResult<()> {
        let python = path_arg(&self.paths.venv_python());
        // Nur der Index der Variante, ohne PyPI als Zusatz: bei uv hätte ein
        // --extra-index-url Vorrang und es käme das CUDA-torch von PyPI.
        // Der PyTorch-Index spiegelt die Abhängigkeiten von torch selbst.
        let index = self.variant.torch_index().unwrap_or(PYPI);
        let mut args = vec!["pip", "install", "--python", python.as_str(), "--index-url", index];
        args.extend(self.variant.torch_packages());
        self.uv(&args)
    }

    fn install_engine(&self) -> AppResult<()> {
        let python = path_arg(&self.paths.venv_python());
        let requirements = path_arg(&self.paths.engine_requirements());
        // torch ist bereits installiert und erfüllt die Anforderung von
        // audio-separator, uv lässt es deshalb unverändert
        self.uv(&[
            "pip",
            "install",
            "--python",
            &python,
            "--index-url",
            PYPI,
            "-r",
            &requirements,
            self.variant.onnx_package(),
        ])
    }

    fn verify(&self) -> AppResult<()> {
        let mut command = Command::new(self.paths.venv_python());
        command
            .args(["-c", "import torch, audio_separator.separator, soundfile; print(torch.__version__)"])
            .env("PYTHONPATH", self.paths.engine_pythonpath());
        self.run_logged(command)
    }

    fn write_manifest(&self) -> AppResult<()> {
        let torch_version = self.torch_version();
        let manifest = Manifest {
            variant: self.variant,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            installed_at: SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0),
            torch_version,
        };
        manifest.save(&self.paths.manifest_file())
    }

    fn torch_version(&self) -> Option<String> {
        let mut command = Command::new(self.paths.venv_python());
        command.args(["-c", "import torch; print(torch.__version__)"]);
        hide_console(&mut command);
        let output = command.output().ok()?;
        output.status.success().then(|| String::from_utf8_lossy(&output.stdout).trim().to_string())
    }

    fn uv(&self, args: &[&str]) -> AppResult<()> {
        let mut command = Command::new(&self.paths.uv_binary);
        command
            .args(args)
            .env("UV_PYTHON_INSTALL_DIR", self.paths.python_install_dir())
            .env("UV_CACHE_DIR", self.paths.uv_cache_dir())
            // Nur die eigene Python-Kopie verwenden, nie eine des Systems
            .env("UV_PYTHON_PREFERENCE", "only-managed")
            // Einstellungen des Nutzers für uv nicht übernehmen
            .env("UV_NO_CONFIG", "1")
            .env("UV_NO_PROGRESS", "1")
            .env_remove("VIRTUAL_ENV")
            .env_remove("PYTHONPATH");
        self.run_logged(command)
    }

    /// Führt einen Prozess aus, reicht seine Ausgabe zeilenweise weiter und
    /// merkt sich das Kind, damit ein Abbruch es beenden kann.
    fn run_logged(&self, mut command: Command) -> AppResult<()> {
        command.stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(Stdio::null());
        hide_console(&mut command);
        let mut child = command.spawn()?;

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        *self.state.child.lock() = Some(child);

        let last_lines = Arc::new(Mutex::new(Vec::<String>::new()));
        let readers: Vec<_> = [stdout.map(|s| Box::new(s) as Box<dyn std::io::Read + Send>), stderr.map(|s| Box::new(s) as _)]
            .into_iter()
            .flatten()
            .map(|stream| {
                let app = self.app.clone();
                let last_lines = last_lines.clone();
                std::thread::spawn(move || {
                    for line in BufReader::new(stream).lines().map_while(Result::ok) {
                        let line = line.trim_end().to_string();
                        if line.is_empty() {
                            continue;
                        }
                        let _ = app.emit(EVENT_LOG, &line);
                        let mut lines = last_lines.lock();
                        lines.push(line);
                        if lines.len() > 8 {
                            lines.remove(0);
                        }
                    }
                })
            })
            .collect();
        for reader in readers {
            let _ = reader.join();
        }

        let status = match self.state.child.lock().take() {
            Some(mut child) => child.wait()?,
            None => return Err(AppError::InstallFailed("Prozess verloren".into())),
        };
        if *self.state.cancelled.lock() {
            return Err(AppError::InstallFailed("abgebrochen".into()));
        }
        if !status.success() {
            let detail = last_lines.lock().last().cloned().unwrap_or_else(|| format!("Exitcode {status}"));
            return Err(AppError::InstallFailed(detail));
        }
        Ok(())
    }
}

fn path_arg(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Entfernt die komplette Laufzeit, etwa um Platz zu schaffen oder neu anzufangen
pub fn remove(paths: &AppPaths) -> AppResult<()> {
    let dir = paths.runtime_dir();
    if dir.exists() {
        std::fs::remove_dir_all(dir)?;
    }
    Ok(())
}
