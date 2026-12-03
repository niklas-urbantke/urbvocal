//! Erkennt die Grafikhardware und wählt daraus die passende PyTorch-Variante.
//!
//! Die Erkennung ist bewusst einfach gehalten und kommt ohne zusätzliche
//! Bibliotheken aus: nvidia-smi für NVIDIA, PCI-Hersteller-IDs unter Linux für
//! AMD, die Prozessorarchitektur für Apple Silicon.

use std::process::Command;

use serde::{Deserialize, Serialize};

/// Variante der KI-Laufzeit. Bestimmt, aus welchem Paketindex PyTorch kommt.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Variant {
    /// NVIDIA ab Turing (RTX 20xx und neuer), CUDA 13
    Cuda,
    /// Ältere NVIDIA-Karten (Maxwell bis Volta), CUDA 12.6
    CudaLegacy,
    /// AMD unter Linux
    Rocm,
    /// Apple Silicon über Metal
    Mps,
    /// Windows ohne NVIDIA: AMD und Intel über DirectML
    DirectMl,
    Cpu,
}

impl Variant {
    pub fn parse(value: &str) -> Option<Self> {
        serde_json::from_value(serde_json::Value::String(value.to_string())).ok()
    }

    /// Paketindex für torch, None bedeutet PyPI
    pub fn torch_index(self) -> Option<&'static str> {
        match self {
            Variant::Cuda => Some("https://download.pytorch.org/whl/cu130"),
            Variant::CudaLegacy => Some("https://download.pytorch.org/whl/cu126"),
            Variant::Rocm => Some("https://download.pytorch.org/whl/rocm7.2"),
            Variant::Cpu if !cfg!(target_os = "macos") => Some("https://download.pytorch.org/whl/cpu"),
            _ => None,
        }
    }

    /// Pakete aus dem Index der Variante. torchvision muss mit, weil eine
    /// Abhängigkeit von audio-separator es verlangt; käme es später von PyPI,
    /// passte es nicht zur gewählten torch-Variante.
    pub fn torch_packages(self) -> Vec<&'static str> {
        match self {
            // torch-directml bringt seine passenden Versionen selbst mit
            Variant::DirectMl => vec!["torch-directml"],
            _ => vec!["torch", "torchvision"],
        }
    }

    pub fn onnx_package(self) -> &'static str {
        match self {
            Variant::Cuda | Variant::CudaLegacy => "onnxruntime-gpu",
            Variant::DirectMl => "onnxruntime-directml",
            _ => "onnxruntime",
        }
    }

    /// Grobe Downloadgröße für den Hinweis vor der Einrichtung, in GB
    pub fn approx_download_gb(self) -> f32 {
        match self {
            Variant::Cuda | Variant::CudaLegacy => 3.5,
            Variant::Rocm => 5.0,
            Variant::Mps | Variant::Cpu => 0.8,
            Variant::DirectMl => 1.0,
        }
    }

    /// Varianten, die auf dieser Plattform überhaupt in Frage kommen
    pub fn available_on_platform() -> Vec<Variant> {
        if cfg!(target_os = "macos") {
            vec![Variant::Mps, Variant::Cpu]
        } else if cfg!(target_os = "windows") {
            vec![Variant::Cuda, Variant::CudaLegacy, Variant::DirectMl, Variant::Cpu]
        } else {
            vec![Variant::Cuda, Variant::CudaLegacy, Variant::Rocm, Variant::Cpu]
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct HardwareInfo {
    pub gpu_name: Option<String>,
    pub recommended: Variant,
    pub available: Vec<Variant>,
    pub os: &'static str,
    pub arch: &'static str,
}

pub fn detect() -> HardwareInfo {
    let (gpu_name, recommended) = detect_gpu();
    HardwareInfo {
        gpu_name,
        recommended,
        available: Variant::available_on_platform(),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

fn detect_gpu() -> (Option<String>, Variant) {
    if cfg!(target_os = "macos") {
        return if cfg!(target_arch = "aarch64") {
            (Some("Apple Silicon".into()), Variant::Mps)
        } else {
            (None, Variant::Cpu)
        };
    }

    if let Some((name, compute_capability)) = query_nvidia() {
        // Ab CUDA 13 fallen Karten unter Compute Capability 7.5 weg
        let variant = if compute_capability >= 7.5 { Variant::Cuda } else { Variant::CudaLegacy };
        return (Some(name), variant);
    }

    if cfg!(target_os = "linux") && has_amd_gpu_linux() {
        return (Some("AMD Radeon".into()), Variant::Rocm);
    }

    if cfg!(target_os = "windows") {
        return (None, Variant::DirectMl);
    }

    (None, Variant::Cpu)
}

/// Liefert Name und Compute Capability der ersten NVIDIA-Karte
fn query_nvidia() -> Option<(String, f32)> {
    let mut command = Command::new("nvidia-smi");
    command.args(["--query-gpu=name,compute_cap", "--format=csv,noheader"]);
    hide_console(&mut command);
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let first = text.lines().next()?;
    let mut parts = first.split(',').map(str::trim);
    let name = parts.next()?.to_string();
    let capability = parts.next().and_then(|c| c.parse::<f32>().ok()).unwrap_or(0.0);
    Some((name, capability))
}

/// ROCm braucht /dev/kfd und eine Karte mit AMD-Hersteller-ID (0x1002)
fn has_amd_gpu_linux() -> bool {
    if !std::path::Path::new("/dev/kfd").exists() {
        return false;
    }
    let Ok(entries) = std::fs::read_dir("/sys/class/drm") else {
        return false;
    };
    entries.flatten().any(|entry| {
        let vendor = entry.path().join("device").join("vendor");
        std::fs::read_to_string(vendor)
            .map(|v| v.trim().eq_ignore_ascii_case("0x1002"))
            .unwrap_or(false)
    })
}

/// Unter Windows öffnet jeder Kindprozess sonst kurz ein Konsolenfenster
pub fn hide_console(command: &mut Command) {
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
    use super::*;

    #[test]
    fn variant_round_trips_through_its_name() {
        for variant in [Variant::Cuda, Variant::CudaLegacy, Variant::Rocm, Variant::Mps, Variant::DirectMl, Variant::Cpu] {
            let name = serde_json::to_value(variant).unwrap();
            assert_eq!(Variant::parse(name.as_str().unwrap()), Some(variant));
        }
        assert_eq!(Variant::parse("quantum"), None);
    }

    #[test]
    fn gpu_variants_use_their_own_index() {
        assert!(Variant::Cuda.torch_index().unwrap().contains("cu130"));
        assert!(Variant::Rocm.torch_index().unwrap().contains("rocm"));
        assert_eq!(Variant::Mps.torch_index(), None);
    }
}
