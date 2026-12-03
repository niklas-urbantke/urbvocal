"""JSON-Lines-Protokoll zwischen der Tauri-App und der Engine.

Jede Zeile auf stdin ist eine Anfrage:
    {"id": "42", "method": "separate", "params": {...}}

Jede Zeile auf stdout ist entweder eine Antwort oder ein Ereignis:
    {"type": "response", "id": "42", "ok": true, "result": {...}}
    {"type": "response", "id": "42", "ok": false, "error": {"code": "...", "message": "..."}}
    {"type": "event", "event": "job.progress", "data": {...}}

Bibliotheken wie audio-separator schreiben gern auf stdout. Damit das Protokoll
sauber bleibt, wird sys.stdout beim Start auf stderr umgebogen und nur dieser
Kanal hier schreibt auf das echte stdout.
"""

from __future__ import annotations

import json
import sys
import threading
from dataclasses import dataclass, field
from typing import Any, TextIO


class EngineError(Exception):
    """Fehler, der mit Code und Meldung an die Oberfläche geht."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class Request:
    id: str
    method: str
    params: dict[str, Any] = field(default_factory=dict)

    @staticmethod
    def parse(line: str) -> "Request":
        try:
            raw = json.loads(line)
        except json.JSONDecodeError as exc:
            raise EngineError("invalid_json", f"Ungültiges JSON: {exc}") from exc
        if not isinstance(raw, dict) or "method" not in raw:
            raise EngineError("invalid_request", "Anfrage ohne 'method'")
        params = raw.get("params") or {}
        if not isinstance(params, dict):
            raise EngineError("invalid_request", "'params' muss ein Objekt sein")
        return Request(id=str(raw.get("id", "")), method=str(raw["method"]), params=params)


class Channel:
    """Thread-sicherer Ausgabekanal. Worker-Threads senden hier ihre Ereignisse."""

    def __init__(self, out: TextIO):
        self._out = out
        self._lock = threading.Lock()

    def _write(self, payload: dict[str, Any]) -> None:
        line = json.dumps(payload, ensure_ascii=False, default=str)
        with self._lock:
            self._out.write(line + "\n")
            self._out.flush()

    def respond(self, request_id: str, result: Any) -> None:
        self._write({"type": "response", "id": request_id, "ok": True, "result": result})

    def fail(self, request_id: str, code: str, message: str) -> None:
        self._write({"type": "response", "id": request_id, "ok": False, "error": {"code": code, "message": message}})

    def emit(self, event: str, data: dict[str, Any] | None = None) -> None:
        self._write({"type": "event", "event": event, "data": data or {}})


def claim_stdout() -> TextIO:
    """Reserviert das echte stdout für das Protokoll und lenkt print() auf stderr um."""
    real_stdout = sys.stdout
    # Unter Windows wäre die Standardkodierung die ANSI-Codepage, Umlaute gingen verloren
    real_stdout.reconfigure(encoding="utf-8", newline="\n")
    sys.stdout = sys.stderr
    return real_stdout
