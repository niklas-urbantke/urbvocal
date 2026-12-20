#!/usr/bin/env python3
"""Entwicklungsbrücke: Oberfläche im Browser, echte Engine im Hintergrund.

Ersetzt für die Entwicklung die Rust-Seite der App. Die Oberfläche läuft mit
`npm --prefix ui run dev:browser` im normalen Browser; ihre Tauri-Aufrufe
landen über HTTP hier, Ereignisse kommen per Server-Sent Events zurück.

Gedacht zum schnellen Testen und für Bildschirmfotos, ohne das Desktopfenster
fernsteuern zu müssen. Setzt eine eingerichtete KI-Laufzeit voraus (einmal die
App starten und einrichten lassen).

Aufruf: python3 tools/dev_bridge.py [--port 5199] [--data-dir ORDNER]
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import queue
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

REPO = Path(__file__).resolve().parents[1]
IDENTIFIER = "de.urbantke.urbvocal"


def app_data_dir() -> Path:
    """Gleicher Ordner wie Tauri ihn für app_data_dir verwendet."""
    system = platform.system()
    if system == "Windows":
        return Path(os.environ["APPDATA"]) / IDENTIFIER
    if system == "Darwin":
        return Path.home() / "Library" / "Application Support" / IDENTIFIER
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / IDENTIFIER


ROOT = app_data_dir()
RUNTIME = ROOT / "runtime"
DATA = ROOT / "data"
PYTHON = RUNTIME / "venv" / ("Scripts/python.exe" if platform.system() == "Windows" else "bin/python")


class EventHub:
    """Verteilt Ereignisse an alle offenen SSE-Verbindungen."""

    def __init__(self) -> None:
        self._subscribers: list[queue.Queue] = []
        self._lock = threading.Lock()

    def subscribe(self) -> queue.Queue:
        q: queue.Queue = queue.Queue()
        with self._lock:
            self._subscribers.append(q)
        return q

    def unsubscribe(self, q: queue.Queue) -> None:
        with self._lock:
            if q in self._subscribers:
                self._subscribers.remove(q)

    def publish(self, event: str, payload) -> None:
        with self._lock:
            for q in self._subscribers:
                q.put({"event": event, "payload": payload})


class EngineProcess:
    def __init__(self, hub: EventHub) -> None:
        self._hub = hub
        self._process: subprocess.Popen | None = None
        self._lock = threading.Lock()

    @property
    def running(self) -> bool:
        return self._process is not None and self._process.poll() is None

    def start(self) -> None:
        with self._lock:
            if self.running:
                return
            env = dict(os.environ, PYTHONPATH=str(REPO / "engine"), URBVOCAL_DATA_DIR=str(DATA), PYTHONIOENCODING="utf-8")
            self._process = subprocess.Popen(
                [str(PYTHON), "-u", "-m", "urbvocal_engine"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                env=env,
                text=True,
                encoding="utf-8",
            )
            threading.Thread(target=self._read, daemon=True).start()
            self._hub.publish("engine://state", {"running": True, "exit_code": None, "last_error": None})

    def _read(self) -> None:
        process = self._process
        for line in process.stdout:
            try:
                self._hub.publish("engine://message", json.loads(line))
            except json.JSONDecodeError:
                pass
        code = process.wait()
        self._hub.publish("engine://state", {"running": False, "exit_code": code, "last_error": None})

    def send(self, message: dict) -> None:
        if not self.running:
            raise RuntimeError("Die Engine läuft nicht")
        self._process.stdin.write(json.dumps(message) + "\n")
        self._process.stdin.flush()

    def stop(self) -> None:
        if self.running:
            self.send({"id": "shutdown", "method": "shutdown"})


def runtime_status() -> dict:
    manifest_file = RUNTIME / "runtime.json"
    manifest = json.loads(manifest_file.read_text()) if manifest_file.exists() else None
    ready = manifest is not None and PYTHON.exists()
    return {
        "state": "ready" if ready else "missing",
        "variant": manifest and manifest.get("variant"),
        "torch_version": manifest and manifest.get("torch_version"),
        "hardware": {
            "gpu_name": {"rocm": "AMD Radeon", "cuda": "NVIDIA", "cuda_legacy": "NVIDIA", "mps": "Apple Silicon"}.get(
                (manifest or {}).get("variant")
            ),
            "recommended": (manifest or {}).get("variant", "cpu"),
            "available": ["cuda", "cuda_legacy", "rocm", "cpu"],
            "os": platform.system().lower(),
            "arch": platform.machine(),
        },
        "runtime_dir": str(RUNTIME),
        "home_dir": str(Path.home()),
        "installing": False,
    }


def make_handler(hub: EventHub, engine: EngineProcess):
    commands = {
        "runtime_status": lambda args: runtime_status(),
        "runtime_variant_size": lambda args: {"cuda": 3.5, "cuda_legacy": 3.5, "rocm": 5.0}.get(args.get("variant"), 0.8),
        "app_paths": lambda args: {
            "license": str(REPO / "LICENSE"),
            "notices": str(REPO / "THIRD_PARTY_NOTICES.md"),
            "data": str(DATA),
            "jobs": str(DATA / "jobs"),
            "logs": str(DATA / "logs"),
            "runtime": str(RUNTIME),
        },
        "engine_running": lambda args: engine.running,
        "engine_start": lambda args: engine.start(),
        "engine_send": lambda args: engine.send(args["message"]),
        "engine_stop": lambda args: engine.stop(),
    }

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # ruhig bleiben
            pass

        def _cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "content-type")

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_POST(self):
            if self.path != "/invoke":
                self.send_error(404)
                return
            body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
            command = commands.get(body.get("cmd"))
            try:
                if command is None:
                    raise RuntimeError(f"Unbekannter Befehl: {body.get('cmd')}")
                payload = {"ok": True, "result": command(body.get("args") or {})}
            except Exception as exc:  # noqa: BLE001
                payload = {"ok": False, "error": {"code": "bridge", "message": str(exc)}}
            data = json.dumps(payload).encode("utf-8")
            self.send_response(200)
            self._cors()
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            url = urlparse(self.path)
            if url.path == "/events":
                self._stream_events()
            elif url.path == "/stem":
                self._send_stem(parse_qs(url.query).get("path", [""])[0])
            else:
                self.send_error(404)

        def _stream_events(self):
            self.send_response(200)
            self._cors()
            self.send_header("content-type", "text/event-stream")
            self.send_header("cache-control", "no-cache")
            self.end_headers()
            q = hub.subscribe()
            try:
                while True:
                    item = q.get()
                    self.wfile.write(f"data: {json.dumps(item)}\n\n".encode("utf-8"))
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                pass
            finally:
                hub.unsubscribe(q)

        def _send_stem(self, raw_path: str):
            # Wie in der App: nur Dateien unterhalb des Auftragsordners
            path = Path(raw_path).resolve()
            jobs = (DATA / "jobs").resolve()
            if jobs not in path.parents or not path.is_file():
                self.send_error(403)
                return
            data = path.read_bytes()
            self.send_response(200)
            self._cors()
            self.send_header("content-type", "audio/wav")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return Handler


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=5199)
    parser.add_argument(
        "--data-dir",
        type=Path,
        help="eigener Datenordner (Aufträge, Modelle, Logs), etwa für Demo-Bildschirmfotos; "
        "die KI-Laufzeit bleibt die eingerichtete",
    )
    args = parser.parse_args()

    if args.data_dir:
        global DATA
        DATA = args.data_dir.expanduser().resolve()
        DATA.mkdir(parents=True, exist_ok=True)

    if not PYTHON.exists():
        print(f"Keine KI-Laufzeit unter {RUNTIME}. Bitte zuerst die App einrichten lassen.", file=sys.stderr)
        return 1

    hub = EventHub()
    engine = EngineProcess(hub)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(hub, engine))
    print(f"Brücke läuft auf http://127.0.0.1:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        engine.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
