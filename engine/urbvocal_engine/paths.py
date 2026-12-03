"""Ordner, in denen die Engine Modelle, Aufträge und Hilfsprogramme ablegt.

Die App übergibt den Datenordner über URBVOCAL_DATA_DIR. Beim Start von Hand
(Entwicklung, Tests) fällt die Engine auf einen Ordner im Home-Verzeichnis zurück.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class EnginePaths:
    data_dir: Path

    @property
    def models_dir(self) -> Path:
        return self.data_dir / "models"

    @property
    def jobs_dir(self) -> Path:
        return self.data_dir / "jobs"

    @property
    def bin_dir(self) -> Path:
        return self.data_dir / "bin"

    @property
    def log_file(self) -> Path:
        return self.data_dir / "logs" / "engine.log"

    def ensure(self) -> None:
        for directory in (self.models_dir, self.jobs_dir, self.bin_dir, self.log_file.parent):
            directory.mkdir(parents=True, exist_ok=True)

    def to_dict(self) -> dict:
        return {
            "data": str(self.data_dir),
            "models": str(self.models_dir),
            "jobs": str(self.jobs_dir),
            "log": str(self.log_file),
        }

    @staticmethod
    def from_environment() -> "EnginePaths":
        raw = os.environ.get("URBVOCAL_DATA_DIR")
        data_dir = Path(raw) if raw else Path.home() / ".urbvocal-dev"
        return EnginePaths(data_dir=data_dir)
