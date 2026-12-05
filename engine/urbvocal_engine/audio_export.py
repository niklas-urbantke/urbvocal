"""Export einzelner Stems oder eines eigenen Mixes in WAV, FLAC oder MP3.

Gemischt wird blockweise, damit auch lange Titel mit sechs Stems nicht den
Arbeitsspeicher füllen. Liegt die Summe über 0 dBFS, wird der ganze Mix
gleichmäßig abgesenkt statt zu clippen. Das Kodieren übernimmt ffmpeg.
"""

from __future__ import annotations

import tempfile
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np
import soundfile as sf

from .ffmpeg_tools import run_ffmpeg

BLOCK_FRAMES = 262_144

FORMATS = {
    "wav": {"extension": "wav"},
    "flac": {"extension": "flac"},
    "mp3": {"extension": "mp3"},
}


@dataclass(frozen=True)
class MixInput:
    path: Path
    gain: float = 1.0


@dataclass(frozen=True)
class EncodeOptions:
    format: str = "wav"
    # Für WAV und FLAC: 16 oder 24 Bit
    bit_depth: int = 24
    # Für MP3 in kbit/s
    mp3_bitrate: int = 320

    def validate(self) -> None:
        if self.format not in FORMATS:
            raise ValueError(f"Unbekanntes Format: {self.format}")
        if self.bit_depth not in (16, 24):
            raise ValueError("Bittiefe muss 16 oder 24 sein")
        if not 96 <= self.mp3_bitrate <= 320:
            raise ValueError("MP3-Bitrate muss zwischen 96 und 320 kbit/s liegen")

    @property
    def extension(self) -> str:
        return FORMATS[self.format]["extension"]


def _encoder_args(options: EncodeOptions) -> list[str]:
    if options.format == "wav":
        return ["-c:a", "pcm_s24le" if options.bit_depth == 24 else "pcm_s16le"]
    if options.format == "flac":
        return ["-c:a", "flac", "-sample_fmt", "s32" if options.bit_depth == 24 else "s16"]
    return ["-c:a", "libmp3lame", "-b:a", f"{options.mp3_bitrate}k"]


def _check_compatible(inputs: list[MixInput]) -> tuple[int, int, int]:
    infos = [sf.info(str(item.path)) for item in inputs]
    rates = {info.samplerate for info in infos}
    if len(rates) != 1:
        raise ValueError("Die Spuren haben unterschiedliche Abtastraten")
    channels = max(info.channels for info in infos)
    frames = max(info.frames for info in infos)
    return rates.pop(), channels, frames


def _iterate_mix(inputs: list[MixInput], channels: int, frames: int):
    """Liefert den Mix blockweise als float32-Array (frames, channels)."""
    files = [sf.SoundFile(str(item.path)) for item in inputs]
    try:
        position = 0
        while position < frames:
            count = min(BLOCK_FRAMES, frames - position)
            block = np.zeros((count, channels), dtype=np.float32)
            for handle, item in zip(files, inputs):
                if item.gain == 0.0:
                    continue
                data = handle.read(count, dtype="float32", always_2d=True)
                if data.shape[1] != channels:
                    # Mono auf alle Kanäle verteilen
                    data = np.repeat(data[:, :1], channels, axis=1)
                block[: data.shape[0]] += data * np.float32(item.gain)
            yield block
            position += count
    finally:
        for handle in files:
            handle.close()


def render_mix(inputs: list[MixInput], target: Path, options: EncodeOptions) -> Path:
    """Mischt die Eingänge mit ihren Pegeln und schreibt das Ergebnis kodiert nach target."""
    options.validate()
    active = [item for item in inputs if item.gain > 0.0]
    if not active:
        raise ValueError("Alle Spuren sind stumm geschaltet")

    sample_rate, channels, frames = _check_compatible(active)

    # Erster Durchlauf: Spitzenpegel bestimmen
    peak = 0.0
    for block in _iterate_mix(active, channels, frames):
        peak = max(peak, float(np.max(np.abs(block))) if block.size else 0.0)
    scale = np.float32(0.999 / peak) if peak > 0.999 else np.float32(1.0)

    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="urbvocal-mix-") as tmp:
        intermediate = Path(tmp) / "mix.wav"
        with sf.SoundFile(str(intermediate), "w", sample_rate, channels, subtype="FLOAT") as out:
            for block in _iterate_mix(active, channels, frames):
                out.write(block * scale)
        run_ffmpeg(["-i", str(intermediate), *_encoder_args(options), str(target)])
    return target


def resolve_target_file(target: Path, options: EncodeOptions) -> tuple[Path, EncodeOptions]:
    """Abgleich von Dateiname und Format beim Speichern unter einem eigenen Namen.

    Trägt der Nutzer eine bekannte Endung ein (etwa "Mein Mix.mp3"), gilt dieses
    Format. Fehlt eine solche Endung, wird die des gewählten Formats angehängt.
    """
    suffix = target.suffix.lower().lstrip(".")
    if suffix in FORMATS:
        return target, replace(options, format=suffix)
    return target.with_name(f"{target.name}.{options.extension}"), options


def unique_path(directory: Path, stem: str, extension: str) -> Path:
    """Vermeidet das Überschreiben vorhandener Dateien durch ein angehängtes (2), (3), ..."""
    candidate = directory / f"{stem}.{extension}"
    counter = 2
    while candidate.exists():
        candidate = directory / f"{stem} ({counter}).{extension}"
        counter += 1
    return candidate
