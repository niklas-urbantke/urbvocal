#!/usr/bin/env python3
"""Erzeugt THIRD_PARTY_NOTICES.md aus den tatsächlich verwendeten Abhängigkeiten.

Erfasst werden:
- alle Rust-Crates aus `cargo metadata` mit ihren eigenen Lizenzdateien
- die npm-Pakete, die in die Oberfläche gebündelt werden
- uv, das als Programm mitgeliefert wird
- die Icons im Designsystem, die teils aus Feather Icons und Lucide stammen
- die Systembibliotheken, die das Linux-AppImage mitbringt (GTK, WebKitGTK, GStreamer)

Gleiche Lizenztexte werden nur einmal abgedruckt, darüber stehen alle Pakete,
für die der Text gilt. Python-Pakete und Modelle sind nicht enthalten: sie
werden erst auf dem Rechner des Nutzers geladen und nicht mit urbvocal verteilt.

Aufruf: python3 tools/third_party_notices.py [--check]
Mit --check wird nur geprüft, ob die Datei aktuell ist (Exitcode 1 sonst).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Lizenztexte, die nicht aus Paketquellen kommen: Icons und uv aus den Original-Repos,
# Standardtexte aus der SPDX-Sammlung. Fest abgelegt, damit die Datei überall gleich entsteht.
STATIC_LICENSES = ROOT / "tools" / "licenses"
OUTPUT = ROOT / "THIRD_PARTY_NOTICES.md"
LICENSE_FILE = re.compile(r"^(licen[cs]e|copying|notice|unlicense|copyright)([-._].*)?$", re.IGNORECASE)

# npm-Pakete, die Vite in die Oberfläche bündelt (nur Laufzeit, keine Werkzeuge)
UI_PACKAGES = ["@tauri-apps/api", "@tauri-apps/plugin-dialog", "@tauri-apps/plugin-opener"]

UV_NOTICE = """uv ist ein Werkzeug von Astral Software Inc. und steht wahlweise unter der
MIT- oder der Apache-2.0-Lizenz. urbvocal liefert das unveränderte Programm mit
und nutzt es unter der MIT-Lizenz. Quelle: https://github.com/astral-sh/uv"""

ICONS_NOTICE = """Das Icon-Set des Designsystems urbdesign enthält Icons, die auf Feather Icons
(MIT) und Lucide (ISC) beruhen. Quellen: https://github.com/feathericons/feather
und https://github.com/lucide-icons/lucide"""

APPIMAGE_NOTICE = """Das Linux-AppImage enthält unveränderte Systembibliotheken des Build-Systems
(Ubuntu 22.04), die WebKitGTK und GStreamer zur Laufzeit brauchen, darunter
WebKitGTK, GTK 3, GLib, libsoup, Cairo, Pango, HarfBuzz und GStreamer mit den
Plugin-Paketen gstreamer1.0-plugins-base und gstreamer1.0-plugins-good.

Diese Bibliotheken stehen überwiegend unter der GNU Lesser General Public
License 2.1 oder neuer (Text weiter unten), einzelne unter MIT-, BSD- oder
MPL-Lizenzen. Sie sind dynamisch eingebunden und lassen sich im entpackten
AppImage (`--appimage-extract`) gegen eigene Fassungen austauschen. Die
Quelltexte der genauen Versionen liefert das Ubuntu-Archiv
(https://packages.ubuntu.com/jammy/), etwa per `apt-get source webkit2gtk`.
Die Fassungen für Windows und macOS nutzen stattdessen die Web-Engine des
Betriebssystems und enthalten diese Bibliotheken nicht."""

RUNTIME_NOTICE = """Nicht mit urbvocal verteilt, sondern beim ersten Start auf dem Rechner des
Nutzers geladen: Python (PSF-Lizenz), PyTorch (BSD-3-Clause), audio-separator
(MIT), Demucs (MIT), ONNX Runtime (MIT), NumPy und SciPy (BSD), ffmpeg über
imageio-ffmpeg (LGPL/GPL) sowie die KI-Modelle mit den Lizenzen ihrer
jeweiligen Urheber."""


@dataclass
class Component:
    name: str
    version: str
    license: str
    source: str
    texts: list[str] = field(default_factory=list)


def read_license_files(directory: Path) -> list[str]:
    texts = []
    if not directory.is_dir():
        return texts
    for path in sorted(directory.iterdir()):
        if path.is_file() and LICENSE_FILE.match(path.name):
            try:
                texts.append(path.read_text(encoding="utf-8", errors="replace").strip())
            except OSError:
                continue
    return texts


def rust_components() -> list[Component]:
    raw = subprocess.run(
        ["cargo", "metadata", "--format-version", "1", "--locked"],
        cwd=ROOT / "src-tauri",
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    metadata = json.loads(raw)
    workspace = set(metadata.get("workspace_members", []))
    components = []
    for package in metadata["packages"]:
        if package["id"] in workspace:
            continue
        components.append(
            Component(
                name=package["name"],
                version=package["version"],
                license=package.get("license") or "siehe Lizenztext",
                source=package.get("repository") or f"https://crates.io/crates/{package['name']}",
                texts=read_license_files(Path(package["manifest_path"]).parent),
            )
        )
    return components


def ui_components() -> list[Component]:
    components = []
    for name in UI_PACKAGES:
        directory = ROOT / "ui" / "node_modules" / name
        manifest = json.loads((directory / "package.json").read_text(encoding="utf-8"))
        repository = manifest.get("repository")
        if isinstance(repository, dict):
            repository = repository.get("url")
        components.append(
            Component(
                name=name,
                version=manifest["version"],
                license=manifest.get("license", "siehe Lizenztext"),
                source=repository or f"https://www.npmjs.com/package/{name}",
                texts=read_license_files(directory),
            )
        )
    return components


def static_text(name: str) -> str:
    return (STATIC_LICENSES / name).read_text(encoding="utf-8").strip()


def fenced(text: str) -> list[str]:
    return ["```text", text.replace("```", "'''"), "```", ""]


def render(components: list[Component]) -> str:
    # Gleiche Texte zusammenfassen
    groups: dict[str, tuple[str, list[Component]]] = {}
    without_text: list[Component] = []
    for component in sorted(components, key=lambda c: (c.name.lower(), c.version)):
        if not component.texts:
            without_text.append(component)
            continue
        text = "\n\n".join(component.texts)
        key = hashlib.sha256(text.encode("utf-8")).hexdigest()
        groups.setdefault(key, (text, []))[1].append(component)

    lines = [
        "# Hinweise zu Komponenten Dritter",
        "",
        "urbvocal selbst steht unter der MIT-Lizenz (siehe `LICENSE`). Die Pakete",
        "von urbvocal enthalten außerdem die folgenden Komponenten Dritter. Diese",
        "Datei wird mit `tools/third_party_notices.py` erzeugt.",
        "",
        "## uv",
        "",
        UV_NOTICE,
        "",
        *fenced(static_text("uv-mit.txt")),
        "## Icons",
        "",
        ICONS_NOTICE,
        "",
        "### Feather Icons",
        "",
        *fenced(static_text("feather-icons.txt")),
        "### Lucide",
        "",
        *fenced(static_text("lucide.txt")),
        "## Bibliotheken im Linux-AppImage",
        "",
        APPIMAGE_NOTICE,
        "",
        "## Zur Laufzeit geladene Komponenten",
        "",
        RUNTIME_NOTICE,
        "",
        "## Rust- und JavaScript-Pakete",
        "",
        f"{len(components)} Pakete. Gleiche Lizenztexte stehen nur einmal, darüber",
        "die Pakete, für die sie gelten.",
        "",
    ]
    for text, members in sorted(groups.values(), key=lambda group: group[1][0].name.lower()):
        lines.append("### " + ", ".join(f"{c.name} {c.version}" for c in members[:6]) + (" und weitere" if len(members) > 6 else ""))
        lines.append("")
        for component in members:
            lines.append(f"- {component.name} {component.version} ({component.license}), {component.source}")
        lines.append("")
        lines.append("```text")
        lines.append(text.replace("```", "'''"))
        lines.append("```")
        lines.append("")

    if without_text:
        lines.append("### Pakete ohne eigene Lizenzdatei")
        lines.append("")
        lines.append("Diese Pakete nennen ihre Lizenz nur in den Metadaten; es gilt der")
        lines.append("Standardtext der genannten Lizenz (siehe unten).")
        lines.append("")
        for component in without_text:
            lines.append(f"- {component.name} {component.version} ({component.license}), {component.source}")
        lines.append("")

    # Standardtexte für Pakete ohne eigene Lizenzdatei und für die AppImage-Bibliotheken
    for spdx in ("MIT", "BSD-3-Clause", "Apache-2.0", "MPL-2.0", "LGPL-2.1-or-later"):
        lines.append(f"## Lizenztext {spdx}")
        lines.append("")
        lines.extend(fenced(static_text(f"{spdx}.txt")))
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="nur prüfen, ob die Datei aktuell ist")
    args = parser.parse_args()

    content = render(rust_components() + ui_components())
    if args.check:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else ""
        if current != content:
            print("THIRD_PARTY_NOTICES.md ist veraltet: python3 tools/third_party_notices.py", file=sys.stderr)
            return 1
        return 0
    OUTPUT.write_text(content, encoding="utf-8")
    print(f"{OUTPUT.relative_to(ROOT)} geschrieben ({len(content) // 1024} KiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
