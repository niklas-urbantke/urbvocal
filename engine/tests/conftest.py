"""Gemeinsame Hilfen für die Engine-Tests."""

import sys
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def write_tone(tmp_path):
    """Schreibt einen Sinuston als WAV und gibt den Pfad zurück."""

    def _write(name: str, amplitude: float, frequency: float = 440.0, seconds: float = 0.5, rate: int = 44100):
        t = np.arange(int(seconds * rate)) / rate
        wave = (amplitude * np.sin(2 * np.pi * frequency * t)).astype(np.float32)
        data = np.stack([wave, wave], axis=1)
        path = tmp_path / name
        sf.write(str(path), data, rate, subtype="FLOAT")
        return path

    return _write
