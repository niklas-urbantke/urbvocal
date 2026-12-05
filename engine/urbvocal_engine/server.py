"""Nimmt Anfragen entgegen und verteilt sie auf die Dienste der Engine.

Kurze Anfragen werden sofort beantwortet. Exporte können bei langen Titeln
etwas dauern und laufen deshalb in einem kleinen Thread-Pool, damit die
Engine währenddessen weiter auf Abbruch oder Statusabfragen reagiert.
"""

from __future__ import annotations

import logging
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable

from . import __version__
from .audio_export import EncodeOptions
from .devices import describe_device
from .jobs import AutoExport, JobManager, export_file, export_stems
from .paths import EnginePaths
from .presets import DEFAULT_PRESET_ID, PRESETS
from .protocol import Channel, EngineError, Request
from .separation import SeparationService

log = logging.getLogger(__name__)

Handler = Callable[[dict[str, Any]], Any]


def _encode_options(params: dict[str, Any]) -> EncodeOptions:
    options = EncodeOptions(
        format=str(params.get("format", "wav")),
        bit_depth=int(params.get("bit_depth", 24)),
        mp3_bitrate=int(params.get("mp3_bitrate", 320)),
    )
    try:
        options.validate()
    except ValueError as exc:
        raise EngineError("invalid_options", str(exc)) from exc
    return options


def _require(params: dict[str, Any], key: str) -> Any:
    if key not in params or params[key] in (None, ""):
        raise EngineError("missing_param", f"Parameter '{key}' fehlt")
    return params[key]


class Server:
    def __init__(self, channel: Channel, paths: EnginePaths):
        self._channel = channel
        self._paths = paths
        self._separation = SeparationService(paths.models_dir)
        self._jobs = JobManager(paths.jobs_dir, self._separation, channel.emit)
        self._pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="export")
        self._running = True
        self._device: dict | None = None

        self._handlers: dict[str, Handler] = {
            "ping": self._ping,
            "system.info": self._system_info,
            "presets.list": self._presets_list,
            "models.list": self._models_list,
            "jobs.list": lambda _: self._jobs.list(),
            "jobs.add": self._jobs_add,
            "jobs.cancel": self._jobs_cancel,
            "jobs.remove": self._jobs_remove,
            "export.stems": self._export_stems,
            "export.file": self._export_file,
            "shutdown": self._shutdown,
        }
        # Diese Methoden laufen im Hintergrund und antworten, sobald sie fertig sind
        self._background = {"export.stems", "export.file", "models.list", "system.info"}

    # Schleife ----------------------------------------------------------------

    def serve(self, lines) -> None:
        self._channel.emit("engine.ready", {"version": __version__})
        for line in lines:
            line = line.strip()
            if not line:
                continue
            self.handle_line(line)
            if not self._running:
                break
        self._jobs.shutdown()
        self._pool.shutdown(wait=False, cancel_futures=True)

    def handle_line(self, line: str) -> None:
        try:
            request = Request.parse(line)
        except EngineError as exc:
            self._channel.fail("", exc.code, exc.message)
            return

        handler = self._handlers.get(request.method)
        if handler is None:
            self._channel.fail(request.id, "unknown_method", f"Unbekannte Methode: {request.method}")
            return

        if request.method in self._background:
            self._pool.submit(self._invoke, handler, request)
        else:
            self._invoke(handler, request)

    def _invoke(self, handler: Handler, request: Request) -> None:
        try:
            self._channel.respond(request.id, handler(request.params))
        except EngineError as exc:
            self._channel.fail(request.id, exc.code, exc.message)
        except KeyError as exc:
            self._channel.fail(request.id, "not_found", f"Nicht gefunden: {exc.args[0] if exc.args else ''}")
        except FileNotFoundError as exc:
            self._channel.fail(request.id, "file_not_found", f"Datei nicht gefunden: {exc.args[0] if exc.args else ''}")
        except Exception as exc:  # noqa: BLE001 - Fehler gehen als Meldung an die Oberfläche
            log.exception("Fehler bei %s", request.method)
            self._channel.fail(request.id, "internal", str(exc) or exc.__class__.__name__)

    # Methoden ----------------------------------------------------------------

    def _ping(self, _params: dict[str, Any]) -> dict:
        return {"version": __version__}

    def _system_info(self, _params: dict[str, Any]) -> dict:
        if self._device is None:
            self._device = describe_device()
        return {
            "version": __version__,
            "python": sys.version.split()[0],
            "device": self._device,
            "paths": self._paths.to_dict(),
        }

    def _presets_list(self, _params: dict[str, Any]) -> dict:
        return {"default": DEFAULT_PRESET_ID, "presets": [preset.to_dict() for preset in PRESETS]}

    def _models_list(self, _params: dict[str, Any]) -> list[dict]:
        from audio_separator.separator import Separator

        separator = Separator(info_only=True, log_level=logging.WARNING, model_file_dir=str(self._paths.models_dir))
        models = []
        for filename, data in separator.get_simplified_model_list().items():
            models.append(
                {
                    "filename": filename,
                    "name": data.get("Name", filename),
                    "type": data.get("Type", ""),
                    "stems": data.get("Stems", []),
                    "sdr": data.get("SDR", {}),
                }
            )
        models.sort(key=lambda m: m["name"].lower())
        return models

    def _jobs_add(self, params: dict[str, Any]) -> list[dict]:
        files = _require(params, "files")
        if not isinstance(files, list) or not files:
            raise EngineError("invalid_param", "'files' muss eine nicht leere Liste sein")
        preset_id = str(params.get("preset") or DEFAULT_PRESET_ID)
        auto_export = AutoExport.from_dict(params.get("auto_export"))
        if auto_export.enabled:
            _encode_options(params.get("auto_export") or {})
        try:
            return self._jobs.add([str(f) for f in files], preset_id, auto_export)
        except ValueError as exc:
            raise EngineError("invalid_param", str(exc)) from exc

    def _jobs_cancel(self, params: dict[str, Any]) -> dict:
        self._jobs.cancel(str(_require(params, "id")))
        return {}

    def _jobs_remove(self, params: dict[str, Any]) -> dict:
        try:
            self._jobs.remove(str(_require(params, "id")))
        except RuntimeError as exc:
            raise EngineError("job_running", str(exc)) from exc
        return {}

    def _export_stems(self, params: dict[str, Any]) -> dict:
        job = self._jobs.get(str(_require(params, "id")))
        stems = [str(s) for s in params.get("stems") or list(job.stems)]
        labels = {str(k): str(v) for k, v in (params.get("labels") or {}).items()}
        target_dir = Path(str(_require(params, "target_dir")))
        return {"files": export_stems(job, stems, labels, target_dir, _encode_options(params))}

    def _export_file(self, params: dict[str, Any]) -> dict:
        job = self._jobs.get(str(_require(params, "id")))
        target = Path(str(_require(params, "target_path")))
        stem = params.get("stem")
        gains = {str(k): float(v) for k, v in (params.get("gains") or {}).items()}
        try:
            path = export_file(job, target, _encode_options(params), stem=str(stem) if stem else None, gains=gains)
        except ValueError as exc:
            raise EngineError("invalid_mix", str(exc)) from exc
        return {"file": path}

    def _shutdown(self, _params: dict[str, Any]) -> dict:
        self._running = False
        return {}
