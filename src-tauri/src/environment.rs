//! Umgebung des eigenen Prozesses vor dem Start von WebKit vorbereiten.
//!
//! Als AppImage bringt urbvocal eigene GStreamer-Plugins mit, die bei jedem
//! Start unter einem anderen Pfad eingehängt sind. Ohne eigene Registry würde
//! GStreamer seinen Cache im Home-Ordner (~/.cache/gstreamer-1.0) jedes Mal mit
//! diesen Pfaden überschreiben; danach müssten auch alle anderen Programme des
//! Systems ihre Plugins neu durchsuchen. Deshalb bekommt das AppImage einen
//! eigenen Cache.

use std::path::PathBuf;

const IDENTIFIER: &str = "de.urbantke.urbvocal";

pub fn prepare() {
    if std::env::var_os("APPDIR").is_none() {
        return;
    }
    if let Some(registry) = gstreamer_registry() {
        if let Some(parent) = registry.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        // Noch läuft nur dieser eine Thread; Tauri und WebKit starten erst danach
        std::env::set_var("GST_REGISTRY", registry);
    }
}

fn gstreamer_registry() -> Option<PathBuf> {
    let cache = std::env::var_os("XDG_CACHE_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".cache")))?;
    Some(cache.join(IDENTIFIER).join("gstreamer-registry.bin"))
}
