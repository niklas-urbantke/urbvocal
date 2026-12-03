"""Trennung einer Audiodatei in Stems über audio-separator.

Die Engine hält eine Separator-Instanz pro Voreinstellung vor, damit bei der
Stapelverarbeitung das Modell nicht für jeden Titel neu geladen wird.
Ergebnisdateien landen als WAV im Arbeitsordner des Auftrags und werden auf
einheitliche Namen gebracht (vocals.wav, instrumental.wav, drums.wav, ...).
"""

from __future__ import annotations

import logging
import re
import shutil
import threading
from pathlib import Path

from . import progress
from .acceleration import use_autocast
from .devices import wants_directml
from .ffmpeg_tools import run_ffmpeg
from .presets import Preset

log = logging.getLogger(__name__)

# audio-separator benennt Ausgaben als "<titel>_(<Stem>)_<modell>.wav"
_STEM_PATTERN = re.compile(r"_\(([^)]+)\)")

# Abweichende Stem-Bezeichnungen der Modelle auf unsere Namen abbilden
_STEM_ALIASES = {
    "vocal": "vocals",
    "vocals": "vocals",
    "voice": "vocals",
    "instrumental": "instrumental",
    "instrument": "instrumental",
    "inst": "instrumental",
    "no vocals": "instrumental",
    "karaoke": "instrumental",
    "drums": "drums",
    "bass": "bass",
    "guitar": "guitar",
    "piano": "piano",
    "other": "other",
}


def prepare_input(source: Path, work_dir: Path) -> Path:
    """Wandelt die Eingabe in ein 24-Bit-WAV mit 44,1 kHz in Stereo um.

    Die Modelle sind auf 44,1 kHz trainiert. Außerdem übernimmt audio-separator
    beim Schreiben den Subtyp der Eingabe, was bei MP3-Quellen ein ungültiges
    WAV ergäbe. Mit einer sauberen WAV-Zwischendatei gibt es diese Fälle nicht.
    """
    target = work_dir / "input.wav"
    run_ffmpeg(["-i", str(source), "-vn", "-ac", "2", "-ar", "44100", "-c:a", "pcm_s24le", str(target)])
    return target


def normalize_stem_name(raw: str) -> str:
    key = raw.strip().lower()
    return _STEM_ALIASES.get(key, re.sub(r"[^a-z0-9]+", "_", key).strip("_") or "stem")


def collect_stems(output_dir: Path, produced: list[str]) -> dict[str, Path]:
    """Ordnet die erzeugten Dateien den Stem-Namen zu und benennt sie einheitlich um."""
    found: dict[str, Path] = {}
    for entry in produced:
        path = Path(entry)
        if not path.is_absolute():
            path = output_dir / path
        if not path.exists():
            continue
        match = _STEM_PATTERN.search(path.stem)
        name = normalize_stem_name(match.group(1)) if match else "stem"
        found[name] = path

    # Gesangsmodelle liefern oft "vocals" und "other". Bei genau zwei Stems ist
    # "other" der Rest ohne Gesang, also das Instrumental.
    if set(found) == {"vocals", "other"}:
        found["instrumental"] = found.pop("other")

    result: dict[str, Path] = {}
    for name, path in found.items():
        target = output_dir / f"{name}.wav"
        if path != target:
            shutil.move(str(path), target)
        result[name] = target
    return result


class SeparationService:
    def __init__(self, models_dir: Path, log_level: int = logging.WARNING):
        self._models_dir = models_dir
        self._log_level = log_level
        self._separators: dict[str, object] = {}
        self._lock = threading.Lock()

    def _get_separator(self, preset: Preset, output_dir: Path):
        from audio_separator.separator import Separator

        separator = self._separators.get(preset.id)
        if separator is None:
            # Nur eine Voreinstellung im Speicher halten, sonst läuft der Grafikspeicher voll
            self.release()
            separator = Separator(
                log_level=self._log_level,
                model_file_dir=str(self._models_dir),
                output_dir=str(output_dir),
                output_format="WAV",
                # 1.0 heißt: nur gegen Übersteuerung absichern, nicht auf einen
                # Pegel hochziehen. Sonst passen die Stems im Mixer nicht zusammen.
                normalization_threshold=1.0,
                use_soundfile=True,
                use_directml=wants_directml(),
                use_autocast=use_autocast(),
                ensemble_preset=preset.ensemble_preset,
            )
            if preset.ensemble_preset:
                separator.load_model()
            else:
                separator.load_model(model_filename=preset.models[0])
            self._separators[preset.id] = separator

        separator.output_dir = str(output_dir)
        model_instance = getattr(separator, "model_instance", None)
        if model_instance is not None:
            model_instance.output_dir = str(output_dir)
        return separator

    def separate(self, input_path: Path, output_dir: Path, preset: Preset) -> dict[str, Path]:
        """Trennt eine Datei. Fortschritt und Abbruch laufen über progress.progress_scope."""
        output_dir.mkdir(parents=True, exist_ok=True)
        prepared = prepare_input(input_path, output_dir.parent)
        try:
            with self._lock:
                separator = self._get_separator(preset, output_dir)
                progress.progress_scope.check_cancelled()
                produced = separator.separate(str(prepared))
        finally:
            prepared.unlink(missing_ok=True)
        stems = collect_stems(output_dir, list(produced or []))
        if not stems:
            raise RuntimeError("Die Trennung hat keine Spuren erzeugt")
        return stems

    def release(self) -> None:
        """Gibt geladene Modelle frei, etwa vor dem Wechsel der Voreinstellung."""
        self._separators.clear()
        try:
            import gc

            import torch

            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except ImportError:
            pass
