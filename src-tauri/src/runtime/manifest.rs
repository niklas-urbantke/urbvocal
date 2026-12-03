//! runtime.json: hält fest, welche Laufzeit-Variante für welche App-Version
//! eingerichtet wurde. Ändert sich die App-Version, werden die Engine-Pakete
//! abgeglichen, PyTorch bleibt dabei unangetastet.

use std::path::Path;

use serde::{Deserialize, Serialize};

use super::hardware::Variant;
use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Manifest {
    pub variant: Variant,
    pub app_version: String,
    /// Sekunden seit 1970
    pub installed_at: u64,
    pub torch_version: Option<String>,
}

impl Manifest {
    pub fn load(path: &Path) -> Option<Self> {
        let text = std::fs::read_to_string(path).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn save(&self, path: &Path) -> AppResult<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(self)?)?;
        std::fs::rename(tmp, path)?;
        Ok(())
    }
}
