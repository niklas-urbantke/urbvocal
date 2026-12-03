//! Startet und überwacht den Python-Prozess der KI-Engine.
//!
//! Die Oberfläche schickt Anfragen als JSON an engine_send, die hier
//! unverändert als Zeile auf stdin landen. Jede Zeile, die die Engine auf
//! stdout schreibt, geht als Ereignis "engine://message" zurück. Die Zuordnung
//! von Antworten zu Anfragen erledigt die Oberfläche über die id.

use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Arc;

use parking_lot::Mutex;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::error::{AppError, AppResult};
use crate::paths::AppPaths;
use crate::runtime::hardware::hide_console;

pub const EVENT_MESSAGE: &str = "engine://message";
pub const EVENT_STATE: &str = "engine://state";

#[derive(Clone, Serialize)]
struct StatePayload {
    running: bool,
    exit_code: Option<i32>,
    /// Letzte Zeilen von stderr, hilfreich wenn die Engine beim Start abstürzt
    last_error: Option<String>,
}

struct Process {
    child: Child,
    stdin: ChildStdin,
}

#[derive(Default)]
pub struct EngineState {
    process: Mutex<Option<Process>>,
}

impl EngineState {
    pub fn is_running(&self) -> bool {
        self.process.lock().is_some()
    }

    pub fn start(self: &Arc<Self>, app: &AppHandle, paths: &AppPaths) -> AppResult<()> {
        let mut guard = self.process.lock();
        if guard.is_some() {
            return Ok(());
        }
        let python = paths.venv_python();
        if !python.is_file() {
            return Err(AppError::RuntimeMissing);
        }

        std::fs::create_dir_all(paths.logs_dir())?;
        let mut command = Command::new(python);
        command
            .args(["-u", "-m", "urbvocal_engine"])
            .env("PYTHONPATH", paths.engine_pythonpath())
            .env("PYTHONIOENCODING", "utf-8")
            .env("URBVOCAL_DATA_DIR", paths.data_dir())
            .env_remove("VIRTUAL_ENV")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        hide_console(&mut command);

        let mut child = command.spawn()?;
        let stdin = child.stdin.take().ok_or(AppError::EngineNotRunning)?;
        let stdout = child.stdout.take().ok_or(AppError::EngineNotRunning)?;
        let stderr = child.stderr.take().ok_or(AppError::EngineNotRunning)?;

        let last_error = Arc::new(Mutex::new(Vec::<String>::new()));

        // stderr enthält das Protokoll der Engine; die letzten Zeilen merken
        {
            let last_error = last_error.clone();
            std::thread::spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    let mut lines = last_error.lock();
                    lines.push(line);
                    if lines.len() > 20 {
                        lines.remove(0);
                    }
                }
            });
        }

        // stdout trägt das Protokoll: jede Zeile ist ein JSON-Objekt
        {
            let app = app.clone();
            let state = Arc::clone(self);
            std::thread::spawn(move || {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    match serde_json::from_str::<serde_json::Value>(&line) {
                        Ok(value) => {
                            let _ = app.emit(EVENT_MESSAGE, value);
                        }
                        Err(_) => last_error.lock().push(line),
                    }
                }
                // stdout ist zu: die Engine wurde beendet oder ist abgestürzt
                let exit_code = state.reap();
                let tail = last_error.lock().join("\n");
                let _ = app.emit(
                    EVENT_STATE,
                    StatePayload {
                        running: false,
                        exit_code,
                        last_error: (!tail.is_empty()).then_some(tail),
                    },
                );
            });
        }

        *guard = Some(Process { child, stdin });
        let _ = app.emit(EVENT_STATE, StatePayload { running: true, exit_code: None, last_error: None });
        Ok(())
    }

    pub fn send(&self, message: &serde_json::Value) -> AppResult<()> {
        let mut guard = self.process.lock();
        let process = guard.as_mut().ok_or(AppError::EngineNotRunning)?;
        let mut line = serde_json::to_string(message)?;
        line.push('\n');
        process.stdin.write_all(line.as_bytes())?;
        process.stdin.flush()?;
        Ok(())
    }

    /// Bittet die Engine um ein geordnetes Ende und beendet sie notfalls hart
    pub fn stop(&self) {
        let Some(mut process) = self.process.lock().take() else {
            return;
        };
        let _ = process.stdin.write_all(b"{\"id\":\"shutdown\",\"method\":\"shutdown\"}\n");
        let _ = process.stdin.flush();
        drop(process.stdin);
        for _ in 0..30 {
            if let Ok(Some(_)) = process.child.try_wait() {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        let _ = process.child.kill();
        let _ = process.child.wait();
    }

    fn reap(&self) -> Option<i32> {
        let mut process = self.process.lock().take()?;
        process.child.wait().ok().and_then(|status| status.code())
    }
}
