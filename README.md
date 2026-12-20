# urbvocal

Entfernt Gesang aus Musik und trennt Titel in einzelne Spuren, komplett lokal
auf dem eigenen Rechner. Grundlage sind die RoFormer- und Demucs-Modelle aus
dem Umfeld von Ultimate Vocal Remover, angesteuert über
[audio-separator](https://github.com/nomadkaraoke/python-audio-separator).
Die App läuft unter Linux (AppImage, deb), Windows und macOS (Apple Silicon)
und kostet nichts.

## Bildschirmfotos

![Neue Trennung](docs/bilder/trennen.png)

Dateien per Drag and Drop oder Dateiauswahl hinzufügen, Voreinstellung wählen,
Trennung starten. Ganze Ordner werden samt Unterordnern übernommen.

![Aufträge und Ergebnisse](docs/bilder/ergebnisse.png)

Die Aufträge laufen nacheinander. Fertige Ergebnisse bleiben in der Liste, auch
nach einem Neustart.

![Player mit Mixer](docs/bilder/player.png)

Player mit Wellenform, Lautstärke, Stumm und Solo je Spur. Gespeichert wird
der eigene Mix, alle Spuren einzeln oder über den Knopf neben einer Spur nur
diese eine, jeweils als WAV, FLAC oder MP3. Mix und einzelne Spuren lassen sich
im Speichern-Dialog frei benennen; eine eingetippte Endung wie `.mp3` legt das
Format fest.

![Einstellungen](docs/bilder/einstellungen.png)

Sprache, Erscheinungsbild, Zustand der KI-Laufzeit und eine Liste aller
verfügbaren Modelle für eigene Experimente.

![Einrichtung der KI-Laufzeit](docs/bilder/einrichtung.png)

Beim ersten Start richtet die App ihre KI-Laufzeit ein und schlägt die passende
Variante für die erkannte Grafikkarte vor.

## Funktionen

- Gesang entfernen in drei Stufen: Ensemble aus zwei RoFormer-Modellen (beste
  Qualität), einzelnes BS-RoFormer-Modell (Standard), MDX-Net (schnell)
- Karaoke: nur die Leadstimme entfernen, Backgroundgesang bleibt
- 4 Spuren (Gesang, Schlagzeug, Bass, Rest) und 6 Spuren (zusätzlich Gitarre und
  Klavier) mit Demucs
- Jedes andere Modell aus dem Katalog von audio-separator lässt sich in den
  Einstellungen wählen
- Stapelverarbeitung mit Warteschlange, optional mit automatischem Speichern in
  einen Zielordner
- Mixer mit Wellenform pro Spur, Export als WAV (16/24 Bit), FLAC (16/24 Bit)
  oder MP3 (192 bis 320 kbit/s): eigener Mix, alle Spuren oder eine einzelne
- Oberfläche auf Deutsch und Englisch, helles und dunkles Erscheinungsbild

## Geschwindigkeit

Gemessen mit einer Radeon RX 9060 XT unter Linux (ROCm), Titel von etwa vier
Minuten:

| Voreinstellung | Dauer |
|---|---|
| Gesang entfernen, Standard | etwa 1 Minute |
| Gesang entfernen, beste Qualität | etwa 1,2 Minuten |

Beim ersten Gebrauch einer Voreinstellung kommt der Download der Modelle dazu
(einige hundert MB je Modell). Ohne Grafikkarte rechnet der Prozessor; das
dauert ein Vielfaches, funktioniert aber genauso.

## Installation

Die fertigen Pakete liegen unter Releases:

| System | Datei |
|---|---|
| Linux | `urbvocal_<version>_amd64.AppImage` oder `.deb` |
| Windows | `urbvocal_<version>_x64-setup.exe` |
| macOS (Apple Silicon) | `urbvocal_<version>_aarch64.dmg` |

Das AppImage ausführbar machen und starten:

```bash
chmod +x urbvocal_*_amd64.AppImage
```

Ins Anwendungsmenü eintragen (danach lässt sich urbvocal im Startmenü finden
und an die Fensterleiste anpinnen). Das Skript kopiert das AppImage nach
`~/.local/opt/urbvocal/` und legt Starter und Symbole für den aktuellen Nutzer
an; ohne Pfadangabe nimmt es die zuletzt gebaute Fassung:

```bash
packaging/linux/install.sh urbvocal_0.1.0_amd64.AppImage
```

Wieder austragen (Daten und Modelle bleiben erhalten):

```bash
packaging/linux/install.sh --uninstall
```

Die macOS-Fassung ist nicht signiert. Nach dem Kopieren in den Programme-Ordner
einmal die Quarantäne-Markierung entfernen:

```bash
xattr -cr /Applications/urbvocal.app
```

### Erster Start

Die App bringt kein Python mit, sondern richtet beim ersten Start eine eigene
Umgebung im Datenordner ein. Dazu dient das mitgelieferte
[uv](https://github.com/astral-sh/uv). Je nach Grafikkarte wird eine andere
PyTorch-Variante geladen:

| Variante | Für | Download etwa |
|---|---|---|
| NVIDIA (CUDA 13) | GeForce RTX 20xx und neuer | 3,5 GB |
| NVIDIA (CUDA 12.6) | ältere NVIDIA-Karten | 3,5 GB |
| AMD (ROCm) | Radeon unter Linux | 5 GB |
| Apple Silicon (Metal) | M1 und neuer | 0,8 GB |
| DirectML | AMD und Intel unter Windows, experimentell | 1 GB |
| Nur Prozessor | alle Rechner | 0,8 GB |

Die Variante lässt sich später in den Einstellungen wechseln, die Laufzeit dort
auch wieder entfernen. Danach arbeitet die App ohne Internet; nur Modelle, die
noch nicht vorhanden sind, werden beim ersten Gebrauch geladen.

## Datenablage

| System | Ordner |
|---|---|
| Linux | `~/.local/share/de.urbantke.urbvocal` |
| Windows | `%APPDATA%\de.urbantke.urbvocal` |
| macOS | `~/Library/Application Support/de.urbantke.urbvocal` |

Darin liegen `runtime/` (Python und PyTorch), `data/models/` (Modelle),
`data/jobs/` (Ergebnisse als WAV) und `data/logs/` (Protokolle).

## Aufbau

```
engine/        KI-Engine in Python: Protokoll, Warteschlange, Trennung, Export
src-tauri/     Tauri-Hülle in Rust: Hardware-Erkennung, Einrichtung, Engine-Prozess
ui/            Oberfläche: Vite und Vanilla-JavaScript, Designsystem urbdesign
tools/         Hilfsskripte: uv laden, Linux-Build, Entwicklungsbrücke, Bildschirmfotos
packaging/     Starter und Installationsskript für das Linux-Anwendungsmenü
docs/bilder/   Bildschirmfotos für diese Datei
.github/       CI und Release-Workflow
```

Die Oberfläche spricht über Tauri-Befehle mit der Rust-Seite. Diese startet die
Engine als Kindprozess und reicht Anfragen und Ereignisse als JSON-Zeilen über
stdin und stdout durch. Einzelheiten stehen in
[`PROJECT_STATE.md`](PROJECT_STATE.md).

## Entwicklung

Voraussetzungen: Rust (stable), Node.js 24 (siehe `.nvmrc`), unter Linux die
Tauri-Pakete (`webkit2gtk-4.1`, `libappindicator`, `librsvg`) und für das
AppImage `patchelf`.

```bash
tools/fetch-uv.sh
```

```bash
npm --prefix ui install
```

```bash
npm --prefix ui run app:dev
```

Zum Testen der Oberfläche im normalen Browser, mit der echten Engine dahinter
(setzt eine eingerichtete Laufzeit voraus):

```bash
python3 tools/dev_bridge.py
```

```bash
npm --prefix ui run dev:browser
```

Die Bildschirmfotos dieser Datei entstehen dann mit:

```bash
node tools/screenshots.mjs
```

Tests:

```bash
cd engine && python3 -m pytest -q
```

```bash
cd src-tauri && cargo test
```

Ein lokales AppImage baut (mit schlanker GStreamer-Auswahl für die
Audioausgabe):

```bash
tools/build-linux.sh appimage
```

## Release

Ein Tag `v*` startet den Workflow `.github/workflows/release.yml`. Er baut auf
GitHub die Pakete für Linux, Windows und macOS, legt das Release an und leert
anschließend Artifacts und Caches der Actions.

## Lizenzen

Der Quelltext von urbvocal steht unter der MIT-Lizenz (siehe `LICENSE`).

**Komponenten Dritter in den Paketen.** Rust-Crates, die gebündelten
JavaScript-Pakete, das mitgelieferte uv, die Icons (teils nach Feather Icons
und Lucide) und im Linux-AppImage die Bibliotheken von WebKitGTK, GTK und
GStreamer. Alle Hinweise und Lizenztexte stehen in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), die auch jedem Paket
beiliegt und sich in den Einstellungen öffnen lässt. Erzeugt wird sie mit
`python3 tools/third_party_notices.py`; die CI prüft, dass sie aktuell ist.

**Beim ersten Start geladen, nicht mitgeliefert.** Python, PyTorch,
audio-separator und die übrigen Python-Pakete installiert die App auf dem
Rechner des Nutzers aus den offiziellen Paketquellen. Darunter ist `diffq`
(für quantisierte Demucs-Modelle), das unter CC BY-NC 4.0 steht und damit nur
für nicht-kommerzielle Zwecke genutzt werden darf.

**KI-Modelle.** urbvocal verteilt keine Modelle. Sie werden beim ersten
Gebrauch aus ihren öffentlichen Quellen geladen, so wie es auch Ultimate Vocal
Remover und audio-separator tun. Demucs steht unter MIT; viele der RoFormer- und
MDX-Modelle aus der Gemeinschaft um Ultimate Vocal Remover nennen keine
ausdrückliche Lizenz. Wer urbvocal kommerziell einsetzen möchte, sollte die
Bedingungen der genutzten Modelle vorher selbst klären.
