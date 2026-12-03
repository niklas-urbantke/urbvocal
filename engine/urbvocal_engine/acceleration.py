"""Einstellungen, die die Trennung auf der GPU deutlich schneller machen.

Gemessen auf einer Radeon RX 9060 XT (RDNA4, ROCm 7.2) mit BS-RoFormer und
einem Abschnitt von 8 Sekunden Audio:

    fp32, Attention ohne Flash-Kernel   7,3 s
    fp16 (autocast)                      2,0 s
    fp16 und Flash-Attention             0,75 s

Der Unterschied zur fp32-Ausgabe liegt bei rund 73 dB SDR und ist damit
unhörbar. Unter ROCm sind die Flash-Kernel für RDNA3 und RDNA4 noch als
experimentell markiert und müssen per Umgebungsvariable freigeschaltet werden.
Auf NVIDIA hat die Variable keine Wirkung.
"""

from __future__ import annotations

import os


def configure_before_torch() -> None:
    """Muss vor dem ersten Import von torch laufen."""
    os.environ.setdefault("TORCH_ROCM_AOTRITON_ENABLE_EXPERIMENTAL", "1")


def use_autocast() -> bool:
    """Halbe Genauigkeit nur auf CUDA- und ROCm-Geräten, dort ist sie erprobt."""
    import torch

    return bool(torch.cuda.is_available())
