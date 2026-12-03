"""Fortschritt aus audio-separator herausholen.

audio-separator meldet Fortschritt nur über tqdm-Balken. Wir ersetzen tqdm.tqdm
vor dem Import der Bibliothek durch eine Unterklasse, die jeden Schritt an den
gerade aktiven Auftrag weiterreicht. Über denselben Weg lässt sich ein Auftrag
abbrechen: die Unterklasse wirft beim nächsten Schritt eine Ausnahme.

Ein Durchlauf kann mehrere Balken nacheinander erzeugen (Ensemble aus zwei
Modellen, Demucs mit mehreren Teilmodellen). Jeder neue Balken zählt als neuer
Durchgang, damit die Oberfläche "Durchgang 2, 40 %" anzeigen kann.
"""

from __future__ import annotations

import threading
from typing import Callable

import tqdm as tqdm_module

ProgressCallback = Callable[[int, float, str], None]


class CancelledError(Exception):
    """Wird geworfen, wenn der Nutzer den laufenden Auftrag abbricht."""


class _ProgressScope(threading.local):
    def __init__(self) -> None:
        self.callback: ProgressCallback | None = None
        self.cancel_event: threading.Event | None = None
        self.pass_index = 0


_scope = _ProgressScope()
_OriginalTqdm = tqdm_module.tqdm


class ReportingTqdm(_OriginalTqdm):
    """tqdm-Balken, der Fortschritt an den aktiven Auftrag meldet."""

    def __init__(self, *args, **kwargs):
        kwargs.setdefault("disable", False)
        super().__init__(*args, **kwargs)
        # Downloadbalken (unit "iB") laufen als eigene Phase, nicht als Durchgang
        self._is_download = str(kwargs.get("unit", "")).endswith("B")
        if not self._is_download:
            _scope.pass_index += 1
        self._report()

    def update(self, n=1):
        _raise_if_cancelled()
        result = super().update(n)
        self._report()
        return result

    def _report(self) -> None:
        callback = _scope.callback
        if callback is None or not self.total:
            return
        fraction = min(1.0, max(0.0, float(self.n) / float(self.total)))
        phase = "download" if self._is_download else "separate"
        callback(_scope.pass_index, fraction, phase)


def _raise_if_cancelled() -> None:
    event = _scope.cancel_event
    if event is not None and event.is_set():
        raise CancelledError()


def install() -> None:
    """Muss vor dem ersten Import von audio_separator aufgerufen werden."""
    tqdm_module.tqdm = ReportingTqdm


class progress_scope:
    """Kontext, in dem Fortschritt und Abbruch an einen Auftrag gebunden sind."""

    def __init__(self, callback: ProgressCallback, cancel_event: threading.Event):
        self._callback = callback
        self._cancel_event = cancel_event

    def __enter__(self) -> "progress_scope":
        _scope.callback = self._callback
        _scope.cancel_event = self._cancel_event
        _scope.pass_index = 0
        return self

    def __exit__(self, *exc) -> None:
        _scope.callback = None
        _scope.cancel_event = None
        _scope.pass_index = 0

    @staticmethod
    def check_cancelled() -> None:
        _raise_if_cancelled()
