"""Warteschlange für Trennaufträge.

Aufträge laufen nacheinander in einem eigenen Thread, weil die GPU ohnehin nur
einen Titel sinnvoll gleichzeitig rechnen kann. Jeder Auftrag hat einen
Arbeitsordner mit den Stems als WAV und einer job.json, damit fertige
Ergebnisse auch nach einem Neustart in der Liste stehen.
"""

from __future__ import annotations

import json
import logging
import queue
import shutil
import threading
import time
import traceback
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Callable

from . import progress
from .audio_export import EncodeOptions, MixInput, render_mix, resolve_target_file, unique_path
from .presets import resolve_preset
from .separation import SeparationService

log = logging.getLogger(__name__)

EmitFn = Callable[[str, dict], None]

STATE_QUEUED = "queued"
STATE_RUNNING = "running"
STATE_DONE = "done"
STATE_FAILED = "failed"
STATE_CANCELLED = "cancelled"

AUDIO_EXTENSIONS = {
    ".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus", ".wma", ".aiff", ".aif", ".webm", ".mp4",
}

# Mindestabstand zwischen zwei Fortschrittsmeldungen, damit die Oberfläche nicht überflutet wird
PROGRESS_INTERVAL_S = 0.2


@dataclass
class AutoExport:
    """Optionaler Export direkt nach der Trennung, gedacht für die Stapelverarbeitung."""

    enabled: bool = False
    output_dir: str = ""
    stems: list[str] = field(default_factory=list)
    labels: dict[str, str] = field(default_factory=dict)
    format: str = "wav"
    bit_depth: int = 24
    mp3_bitrate: int = 320

    @staticmethod
    def from_dict(raw: dict | None) -> "AutoExport":
        raw = raw or {}
        return AutoExport(
            enabled=bool(raw.get("enabled", False)),
            output_dir=str(raw.get("output_dir", "")),
            stems=[str(s) for s in raw.get("stems", [])],
            labels={str(k): str(v) for k, v in (raw.get("labels") or {}).items()},
            format=str(raw.get("format", "wav")),
            bit_depth=int(raw.get("bit_depth", 24)),
            mp3_bitrate=int(raw.get("mp3_bitrate", 320)),
        )

    def encode_options(self) -> EncodeOptions:
        return EncodeOptions(format=self.format, bit_depth=self.bit_depth, mp3_bitrate=self.mp3_bitrate)


@dataclass
class Job:
    id: str
    input_path: str
    title: str
    preset_id: str
    state: str = STATE_QUEUED
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    stems: dict[str, str] = field(default_factory=dict)
    exported: list[str] = field(default_factory=list)
    error: str | None = None
    auto_export: AutoExport = field(default_factory=AutoExport)

    def to_dict(self) -> dict:
        return asdict(self)

    @staticmethod
    def from_dict(raw: dict) -> "Job":
        data = dict(raw)
        data["auto_export"] = AutoExport.from_dict(data.get("auto_export"))
        return Job(**data)


def expand_inputs(paths: list[str]) -> list[Path]:
    """Ordner werden durch die enthaltenen Audiodateien ersetzt (rekursiv, sortiert)."""
    result: list[Path] = []
    for raw in paths:
        path = Path(raw)
        if path.is_dir():
            files = (p for p in path.rglob("*") if p.is_file() and p.suffix.lower() in AUDIO_EXTENSIONS)
            result.extend(sorted(files, key=lambda p: str(p).lower()))
        elif path.is_file():
            result.append(path)
        else:
            raise FileNotFoundError(raw)
    return result


def export_stems(job: Job, stems: list[str], labels: dict[str, str], target_dir: Path, options: EncodeOptions) -> list[str]:
    """Schreibt die gewählten Stems einzeln kodiert in target_dir."""
    written: list[str] = []
    for stem in stems:
        source = job.stems.get(stem)
        if not source:
            continue
        name = f"{job.title} - {labels.get(stem, stem)}"
        target = unique_path(target_dir, name, options.extension)
        render_mix([MixInput(Path(source), 1.0)], target, options)
        written.append(str(target))
    return written


def export_file(job: Job, target: Path, options: EncodeOptions, stem: str | None = None, gains: dict[str, float] | None = None) -> str:
    """Schreibt eine einzelne Datei an den Pfad aus dem Speichern-Dialog.

    Mit stem nur diese Spur, sonst den eigenen Mix mit den Pegeln aus dem Mixer.
    Eine vorhandene Datei wird überschrieben; das hat der Dialog bereits bestätigt.
    """
    target, options = resolve_target_file(target, options)
    if stem is not None:
        source = job.stems.get(stem)
        if not source:
            raise KeyError(stem)
        inputs = [MixInput(Path(source), 1.0)]
    else:
        gains = gains or {}
        inputs = [MixInput(Path(path), float(gains.get(name, 1.0))) for name, path in job.stems.items()]
    render_mix(inputs, target, options)
    return str(target)


class JobManager:
    def __init__(self, jobs_dir: Path, separation: SeparationService, emit: EmitFn):
        self._jobs_dir = jobs_dir
        self._separation = separation
        self._emit = emit
        self._jobs: dict[str, Job] = {}
        self._queue: "queue.Queue[str | None]" = queue.Queue()
        self._cancel_events: dict[str, threading.Event] = {}
        self._lock = threading.Lock()
        self._worker = threading.Thread(target=self._run, name="separation-worker", daemon=True)
        self._load_existing()
        self._worker.start()

    # Verwaltung --------------------------------------------------------------

    def _job_dir(self, job_id: str) -> Path:
        return self._jobs_dir / job_id

    def _save(self, job: Job) -> None:
        directory = self._job_dir(job.id)
        directory.mkdir(parents=True, exist_ok=True)
        tmp = directory / "job.json.tmp"
        tmp.write_text(json.dumps(job.to_dict(), ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(directory / "job.json")

    def _load_existing(self) -> None:
        if not self._jobs_dir.exists():
            return
        for meta in sorted(self._jobs_dir.glob("*/job.json")):
            try:
                job = Job.from_dict(json.loads(meta.read_text(encoding="utf-8")))
            except (OSError, ValueError, TypeError) as exc:
                log.warning("Auftrag %s nicht lesbar: %s", meta, exc)
                continue
            # Was beim letzten Beenden noch lief oder wartete, gilt als abgebrochen
            if job.state in (STATE_QUEUED, STATE_RUNNING):
                job.state = STATE_CANCELLED
                self._save(job)
            self._jobs[job.id] = job

    def list(self) -> list[dict]:
        with self._lock:
            jobs = sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)
            return [job.to_dict() for job in jobs]

    def get(self, job_id: str) -> Job:
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None:
            raise KeyError(job_id)
        return job

    def add(self, files: list[str], preset_id: str, auto_export: AutoExport) -> list[dict]:
        if resolve_preset(preset_id) is None:
            raise ValueError(f"Unbekannte Voreinstellung: {preset_id}")
        paths = expand_inputs(files)
        if not paths:
            raise ValueError("Keine Audiodateien gefunden")
        added: list[dict] = []
        for path in paths:
            job = Job(
                id=uuid.uuid4().hex[:12],
                input_path=str(path),
                title=path.stem,
                preset_id=preset_id,
                auto_export=auto_export,
            )
            with self._lock:
                self._jobs[job.id] = job
                self._cancel_events[job.id] = threading.Event()
            self._save(job)
            self._queue.put(job.id)
            self._emit("job.updated", job.to_dict())
            added.append(job.to_dict())
        return added

    def cancel(self, job_id: str) -> None:
        job = self.get(job_id)
        event = self._cancel_events.get(job_id)
        if event is not None:
            event.set()
        if job.state == STATE_QUEUED:
            self._set_state(job, STATE_CANCELLED)

    def remove(self, job_id: str) -> None:
        job = self.get(job_id)
        if job.state == STATE_RUNNING:
            raise RuntimeError("Ein laufender Auftrag muss zuerst abgebrochen werden")
        if job.state == STATE_QUEUED:
            self.cancel(job_id)
        with self._lock:
            self._jobs.pop(job_id, None)
            self._cancel_events.pop(job_id, None)
        shutil.rmtree(self._job_dir(job_id), ignore_errors=True)
        self._emit("job.removed", {"id": job_id})

    def shutdown(self) -> None:
        for event in self._cancel_events.values():
            event.set()
        self._queue.put(None)

    # Ablauf ------------------------------------------------------------------

    def _set_state(self, job: Job, state: str, error: str | None = None) -> None:
        job.state = state
        job.error = error
        if state in (STATE_DONE, STATE_FAILED, STATE_CANCELLED):
            job.finished_at = time.time()
        self._save(job)
        self._emit("job.updated", job.to_dict())

    def _run(self) -> None:
        while True:
            job_id = self._queue.get()
            if job_id is None:
                return
            with self._lock:
                job = self._jobs.get(job_id)
                cancel_event = self._cancel_events.get(job_id)
            if job is None or cancel_event is None or job.state != STATE_QUEUED:
                continue
            self._process(job, cancel_event)

    def _process(self, job: Job, cancel_event: threading.Event) -> None:
        preset = resolve_preset(job.preset_id)
        self._set_state(job, STATE_RUNNING)
        last_report = 0.0

        def on_progress(pass_index: int, fraction: float, phase: str) -> None:
            nonlocal last_report
            now = time.monotonic()
            if fraction < 1.0 and now - last_report < PROGRESS_INTERVAL_S:
                return
            last_report = now
            self._emit("job.progress", {"id": job.id, "pass": pass_index, "fraction": fraction, "phase": phase})

        try:
            with progress.progress_scope(on_progress, cancel_event):
                stems = self._separation.separate(Path(job.input_path), self._job_dir(job.id) / "stems", preset)
            job.stems = {name: str(path) for name, path in stems.items()}

            if job.auto_export.enabled and job.auto_export.output_dir:
                self._emit("job.progress", {"id": job.id, "pass": 0, "fraction": 1.0, "phase": "export"})
                wanted = job.auto_export.stems or list(job.stems)
                job.exported = export_stems(
                    job, wanted, job.auto_export.labels, Path(job.auto_export.output_dir), job.auto_export.encode_options()
                )
            self._set_state(job, STATE_DONE)
        except progress.CancelledError:
            self._set_state(job, STATE_CANCELLED)
        except Exception as exc:  # noqa: BLE001 - jeder Fehler soll in der Oberfläche landen
            log.error("Auftrag %s fehlgeschlagen:\n%s", job.id, traceback.format_exc())
            self._set_state(job, STATE_FAILED, str(exc) or exc.__class__.__name__)
