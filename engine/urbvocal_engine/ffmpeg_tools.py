"""Stellt ein ffmpeg bereit, ohne dass der Nutzer es installieren muss.

imageio-ffmpeg bringt ein statisches ffmpeg für alle drei Plattformen mit, das
Binary heißt aber z. B. "ffmpeg-linux-x86_64-v7.1". audio-separator und pydub
suchen nach einem Programm namens "ffmpeg" im PATH. Deshalb wird im Datenordner
ein passend benannter Verweis angelegt und vorn in den PATH gehängt.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path


def ffmpeg_executable() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def provide_ffmpeg(bin_dir: Path) -> Path:
    """Legt bin_dir/ffmpeg an und nimmt bin_dir in den PATH auf."""
    source = Path(ffmpeg_executable())
    name = "ffmpeg.exe" if sys.platform == "win32" else "ffmpeg"
    target = bin_dir / name
    bin_dir.mkdir(parents=True, exist_ok=True)

    if not target.exists() or target.resolve() != source.resolve():
        if target.exists() or target.is_symlink():
            target.unlink()
        if sys.platform == "win32":
            # Symlinks brauchen unter Windows Sonderrechte, also kopieren
            shutil.copy2(source, target)
        else:
            target.symlink_to(source)

    os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ.get("PATH", "")
    return target


def run_ffmpeg(args: list[str]) -> None:
    """Führt ffmpeg aus und wirft bei Fehlern die letzte Zeile der Ausgabe als Meldung."""
    command = [ffmpeg_executable(), "-hide_banner", "-loglevel", "error", "-y", *args]
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    result = subprocess.run(command, capture_output=True, text=True, creationflags=creationflags)
    if result.returncode != 0:
        lines = [line for line in result.stderr.strip().splitlines() if line.strip()]
        raise RuntimeError(lines[-1] if lines else f"ffmpeg beendet mit Code {result.returncode}")
