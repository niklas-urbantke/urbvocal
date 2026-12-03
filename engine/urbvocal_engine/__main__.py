"""Einstiegspunkt: python -m urbvocal_engine

Liest Anfragen zeilenweise von stdin und schreibt Antworten und Ereignisse
zeilenweise auf stdout (siehe protocol.py). Protokollmeldungen gehen nach
stderr und zusätzlich in eine Logdatei im Datenordner.
"""

from __future__ import annotations

import io
import logging
import logging.handlers
import sys

from . import acceleration, progress
from .ffmpeg_tools import provide_ffmpeg
from .paths import EnginePaths
from .protocol import Channel, claim_stdout


def _configure_logging(paths: EnginePaths) -> None:
    formatter = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    file_handler = logging.handlers.RotatingFileHandler(paths.log_file, maxBytes=2_000_000, backupCount=3, encoding="utf-8")
    file_handler.setFormatter(formatter)
    stderr_handler = logging.StreamHandler(sys.stderr)
    stderr_handler.setFormatter(formatter)
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.addHandler(file_handler)
    root.addHandler(stderr_handler)


def main() -> int:
    protocol_out = claim_stdout()
    paths = EnginePaths.from_environment()
    paths.ensure()
    _configure_logging(paths)

    # Beides muss vor dem Import von torch und audio_separator passieren
    acceleration.configure_before_torch()
    progress.install()
    provide_ffmpeg(paths.bin_dir)

    from .server import Server

    channel = Channel(protocol_out)
    # stdin explizit als UTF-8 lesen, Windows nutzt sonst die ANSI-Codepage
    stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8")
    Server(channel, paths).serve(stdin)
    return 0


if __name__ == "__main__":
    sys.exit(main())
