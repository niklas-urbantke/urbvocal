//! Gemeinsame Vorbereitung für alle Kindprozesse (Engine, uv, nvidia-smi).
//!
//! Zwei Dinge sind zu beachten:
//! - Unter Windows öffnet jeder Kindprozess sonst kurz ein Konsolenfenster.
//! - Als AppImage setzt der Startcode PYTHONHOME, LD_LIBRARY_PATH, GTK-Pfade
//!   und PATH auf das eingehängte Dateisystem der App. Erbt Python diese
//!   Werte, findet es seine Standardbibliothek nicht oder lädt fremde
//!   Bibliotheken und bricht sofort ab.

use std::ffi::OsStr;
use std::process::Command;

/// Variablen, die nur für die App selbst gedacht sind
const APP_ONLY_VARIABLES: &[&str] = &[
    "PYTHONHOME",
    "PYTHONPATH",
    "PYTHONDONTWRITEBYTECODE",
    "LD_LIBRARY_PATH",
    "LD_PRELOAD",
    "GDK_PIXBUF_MODULE_FILE",
    "GIO_MODULE_DIR",
    "GTK_DATA_PREFIX",
    "GTK_EXE_PREFIX",
    "GTK_PATH",
    "GTK_IM_MODULE_FILE",
    "GTK_THEME",
    "GSETTINGS_SCHEMA_DIR",
];

/// Legt einen Kindprozess mit bereinigter Umgebung an. Eigene Variablen
/// setzt der Aufrufer danach, damit sie nicht wieder entfernt werden.
pub fn command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    prepare(&mut command);
    command
}

fn prepare(command: &mut Command) {
    hide_console(command);
    if let Ok(appdir) = std::env::var("APPDIR") {
        for name in APP_ONLY_VARIABLES {
            command.env_remove(name);
        }
        for name in ["PATH", "XDG_DATA_DIRS"] {
            if let Ok(value) = std::env::var(name) {
                command.env(name, without_appdir(&value, &appdir));
            }
        }
    }
}

/// Entfernt alle Einträge einer Pfadliste, die im AppImage liegen
fn without_appdir(list: &str, appdir: &str) -> String {
    let separator = if cfg!(windows) { ';' } else { ':' };
    list.split(separator)
        .filter(|entry| !entry.is_empty() && !entry.starts_with(appdir))
        .collect::<Vec<_>>()
        .join(&separator.to_string())
}

fn hide_console(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = command;
}

#[cfg(test)]
mod tests {
    use super::without_appdir;

    #[test]
    fn appimage_entries_are_removed_from_path_lists() {
        let path = "/tmp/.mount_x/usr/bin/:/usr/bin:/tmp/.mount_x/bin:/home/u/.local/bin";
        assert_eq!(without_appdir(path, "/tmp/.mount_x"), "/usr/bin:/home/u/.local/bin");
    }
}
