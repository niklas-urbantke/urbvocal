"""Erkennt, auf welchem Rechenwerk die Trennung läuft."""

from __future__ import annotations

import os
import platform


def describe_device() -> dict:
    """Liefert eine Beschreibung des besten verfügbaren Geräts für die Oberfläche."""
    import torch

    info = {
        "kind": "cpu",
        "name": platform.processor() or platform.machine(),
        "torch": torch.__version__,
        "backend": "cpu",
        "threads": torch.get_num_threads(),
        "cpu_count": os.cpu_count(),
    }

    if torch.cuda.is_available():
        # ROCm-Builds von PyTorch melden sich ebenfalls über torch.cuda
        info["kind"] = "gpu"
        info["name"] = torch.cuda.get_device_name(0)
        info["backend"] = "rocm" if getattr(torch.version, "hip", None) else "cuda"
        props = torch.cuda.get_device_properties(0)
        info["memory_gb"] = round(props.total_memory / 1024**3, 1)
        return info

    mps = getattr(torch.backends, "mps", None)
    if mps is not None and mps.is_available():
        info["kind"] = "gpu"
        info["name"] = "Apple Silicon"
        info["backend"] = "mps"
        return info

    try:
        import torch_directml  # type: ignore[import-not-found]

        if torch_directml.is_available():
            info["kind"] = "gpu"
            info["name"] = torch_directml.device_name(torch_directml.default_device())
            info["backend"] = "directml"
    except ImportError:
        pass

    return info


def wants_directml() -> bool:
    """DirectML nur nutzen, wenn das Paket installiert wurde (Windows ohne NVIDIA)."""
    try:
        import torch_directml  # type: ignore[import-not-found]  # noqa: F401
    except ImportError:
        return False
    return True
