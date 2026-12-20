# Projektstand urbvocal

Diese Datei ist die Wahrheit über den Stand des Projekts. Wer neu dazukommt,
braucht außer diesem Repo nichts. Regeln für die Arbeit stehen in
[`CLAUDE.md`](CLAUDE.md), offene Vorhaben in [`ROADMAP.md`](ROADMAP.md).

Stand: 20.12.2026, Version 0.1.0-beta.1. Öffentlich auf `origin`
(https://github.com/niklas-urbantke/urbvocal), gespiegelt auf `localgit`
(http://localhost:3000/niklas.urbantke/urbvocal). Vorab-Release `v0.1.0-beta.1`
mit AppImage, deb, Windows-Setup und macOS-dmg (Apple Silicon).

## Was das Projekt ist

Desktop-App zum Entfernen von Gesang und zum Trennen von Musik in Spuren,
vollständig lokal und kostenlos. Vorbild war die Webseite vocalremover.org; die
Optik folgt aber dem eigenen Designsystem
[urbdesign-basic](https://github.com/niklas-urbantke/urbdesign-basic).
Zielplattformen: Linux (AppImage, deb), Windows (NSIS-Installer), macOS Apple
Silicon (dmg).

## Entscheidungen

| Thema | Entscheidung | Grund |
|---|---|---|
| App-Hülle | Tauri 2, Rust | kleine Pakete, alle drei Systeme |
| Oberfläche | Vite und Vanilla-JavaScript, ohne Framework | wie urblightning, wenig Abhängigkeiten |
| Node.js | Version 24 (`.nvmrc`, `engines`, Workflows) | aktuelle LTS, Actions laufen unter Node 24 |
| Player-Daten | WAV-Leser in `ui/src/audio/wav.js`, Laden über das Asset-Protokoll | unabhängig von GStreamer, kein Umweg über den Befehlskanal |
| Player-Leistung | Dekodieren und Wellenform im Web Worker, ein Worker je Spur | Oberfläche bleibt beim Öffnen bedienbar |
| Wellenform | SVG mit clipPath für den gespielten Teil | Canvas blieb im AppImage-WebKit leer |
| KI | audio-separator 0.49.1 (RoFormer, MDX, Demucs) | breitester Modellkatalog, MIT |
| Laufzeit | Einrichtung beim ersten Start mit uv | Installer bleibt klein, GPU-Variante passt zur Hardware |
| Repo | GitHub privat (`origin`) und Forgejo (`localgit`) | Vorgabe des Nutzers |
| Name | urbvocal, Kennung `de.urbantke.urbvocal` | passt zu den übrigen urb-Projekten |

## Aufbau

```
engine/urbvocal_engine/
  __main__.py      Einstieg: stdout reservieren, Logging, ffmpeg, Server
  protocol.py      JSON-Lines-Protokoll (Request, Channel, EngineError)
  server.py        Verteilung der Methoden, Exporte im Thread-Pool
  jobs.py          Warteschlange, Auftragsordner mit job.json, Auto-Export
  separation.py    audio-separator ansteuern, Eingabe nach WAV, Stems benennen
  presets.py       kuratierte Voreinstellungen
  progress.py      tqdm ersetzen: Fortschritt und Abbruch
  acceleration.py  fp16 und Flash-Attention (ROCm)
  audio_export.py  Mischen und Kodieren (WAV, FLAC, MP3)
  ffmpeg_tools.py  ffmpeg aus imageio-ffmpeg bereitstellen
  devices.py       Gerät beschreiben (CUDA, ROCm, MPS, DirectML, CPU)
  paths.py         Ordner im Datenverzeichnis

src-tauri/src/
  lib.rs           Aufbau der App, Plugins, Befehle, sauberes Beenden
  paths.rs         alle Pfade (Datenordner, venv, Engine-Quelltext, uv)
  engine.rs        Engine-Prozess: starten, Zeilen weiterreichen, stoppen
  runtime/         hardware.rs (Varianten), installer.rs (uv), manifest.rs
  commands/        runtime.rs, engine.rs, files.rs (read_stem)
  error.rs, state.rs

ui/src/
  main.js          Start
  app/controller.js  alle Abläufe; Ansichten rufen nur diese Aktionen auf
  state/           store.js (Zustand), settings.js (localStorage)
  api/             engine.js (Client mit id-Zuordnung), runtime.js, system.js
  audio/           mixer.js (Web Audio), decoder.js und decode-worker.js
                   (Worker), wav.js, peaks.js, waveform.js (SVG)
  components/      eine Datei je Ansicht oder Baustein
  i18n/            de.js, en.js, index.js
  styles/          urbdesign/ (unverändert übernommen) und je Bereich eine Datei
  dev/             nur Browsermodus: Ersatz der Tauri-Pakete, Szenarien
```

### Datenfluss

1. Oberfläche ruft `invoke("engine_send", { message })`.
2. Rust schreibt die Nachricht als Zeile auf stdin der Engine.
3. Die Engine antwortet mit `{"type":"response","id":...}` oder sendet
   Ereignisse `{"type":"event","event":"job.progress",...}` auf stdout.
4. Rust gibt jede Zeile als Tauri-Ereignis `engine://message` weiter.
5. `ui/src/api/engine.js` ordnet Antworten über die id zu und verteilt
   Ereignisse an die Hörer im Controller.

Methoden der Engine: `ping`, `system.info`, `presets.list`, `models.list`,
`jobs.list`, `jobs.add`, `jobs.cancel`, `jobs.remove`, `export.stems` (alle
gewählten Spuren in einen Ordner), `export.file` (Mix oder eine Spur an einen
frei gewählten Pfad), `shutdown`. Ereignisse: `engine.ready`, `job.updated`,
`job.progress`, `job.removed`.

### KI-Laufzeit

Datenordner `runtime/` mit `python/` (von uv), `venv/`, `cache/` und
`runtime.json` (Variante, App-Version, torch-Version). Ablauf in
`installer.rs`: Python 3.12 holen, venv anlegen, torch und torchvision aus dem
Index der Variante, dann die Abhängigkeiten aus `engine/pyproject.toml` und
ONNX Runtime von PyPI, zum Schluss ein Importtest. Bei einem App-Update mit
gleicher Variante werden nur die Engine-Pakete abgeglichen.

Die Engine selbst wird nicht installiert, sondern per `PYTHONPATH` aus den
Ressourcen der App (im Paket) oder aus `engine/` (Entwicklung) gestartet.

Paketindizes: CUDA 13 (`cu130`, ab Compute Capability 7.5), CUDA 12.6
(`cu126`), ROCm 7.2 (`rocm7.2`), CPU (`cpu`), Apple und DirectML über PyPI.

## Gesicherte Erkenntnisse

- **GPU-Tempo unter ROCm (RDNA4):** BS-RoFormer brauchte in fp32 7,3 s je
  8-Sekunden-Abschnitt, die GPU war kaum ausgelastet. Mit fp16 (autocast)
  2,0 s, zusätzlich mit `TORCH_ROCM_AOTRITON_ENABLE_EXPERIMENTAL=1`
  (Flash-Attention) 0,75 s. Abweichung zu fp32: rund 73 dB SDR, unhörbar.
  TunableOp brachte nur 5 % und ist nicht aktiv.
- **uv und Indizes:** `--extra-index-url` hat bei uv Vorrang vor
  `--index-url`. Mit PyPI als Zusatz kam statt des CPU-torch das 5,9 GB große
  CUDA-torch. Deshalb lädt die Einrichtung torch ausschließlich aus dem Index
  der Variante.
- **torchvision:** wird von einer Abhängigkeit von audio-separator verlangt.
  Es muss zusammen mit torch aus demselben Index kommen, sonst passt es nicht.
- **MP3-Eingaben:** audio-separator übernimmt beim Schreiben mit soundfile den
  Subtyp der Eingabe; bei MP3 entsteht ein ungültiges WAV. Die Engine wandelt
  jede Eingabe vorher per ffmpeg in 24-Bit-WAV mit 44,1 kHz um.
- **audioread** importiert audio-separator, ohne es als Abhängigkeit zu nennen.
- **Stem-Pegel:** `normalization_threshold=1.0`, sonst normalisiert
  audio-separator jede Spur einzeln und der Mix stimmt nicht mehr.

## Lizenzen

- Eigener Code: MIT. `THIRD_PARTY_NOTICES.md` erzeugt
  `tools/third_party_notices.py` aus `cargo metadata`, den gebündelten
  npm-Paketen und den fest abgelegten Texten in `tools/licenses/` (uv, Feather,
  Lucide, Standardtexte). Die CI prüft mit `--check`, ob die Datei aktuell ist;
  nach jedem Update von Abhängigkeiten neu erzeugen.
- Das Icon-Set von urbdesign beruht teils auf Feather Icons (MIT) und Lucide
  (ISC). Das Repo urbdesign-basic selbst hat noch keine Lizenz und keinen
  Hinweis darauf.
- Zur Laufzeit geladen und nicht verteilt: Python-Pakete (darunter `diffq` unter
  CC BY-NC 4.0) und die KI-Modelle (viele ohne ausdrückliche Lizenz).
- Im AppImage: LGPL-Bibliotheken (WebKitGTK, GTK, GStreamer), dynamisch
  eingebunden. Bibliotheken mit GPL-Kennzeichnung sind doppelt lizenziert oder
  LGPL-Bibliotheken aus GPL-Paketen; geprüft am 20.12.2026.

## Stolpersteine

- `/tmp` ist auf dem Entwicklungsrechner ein tmpfs mit Quote; große
  Python-Umgebungen gehören in den Home-Ordner.
- `element.replaceChildren(null)` schreibt den Text "null". In der Oberfläche
  immer `mount()` aus `util/dom.js` verwenden.
- `beforeDevCommand` und `beforeBuildCommand` laufen im Wurzelordner des Repos,
  nicht in `src-tauri/`.
- Die Bundle-Kategorie heißt `Music`, `Audio` ist ungültig.
- Antworten auf `jobs.add` können älter sein als die Ereignisse der Engine;
  der Controller trägt daher nur unbekannte Aufträge aus der Antwort ein.
- Der Startcode des AppImages setzt `PYTHONHOME`, `LD_LIBRARY_PATH`, GTK-Pfade
  und `PATH` auf das eingehängte Dateisystem. Kindprozesse entstehen deshalb nur
  über `child_process::command()`, das diese Werte entfernt; sonst startet die
  Engine im AppImage nicht.
- Unter WebKitGTK hängt `decodeAudioData` von GStreamer ab. Fehlen die
  Plugins (etwa im AppImage), kommt weder Ergebnis noch Fehler, der Player
  wartete ewig. Deshalb liest `ui/src/audio/wav.js` die WAV-Spuren selbst, das
  AppImage bringt GStreamer für die Wiedergabe mit
  (`bundleMediaFramework`), und der Player bricht nach 60 Sekunden mit einer
  Meldung ab. Das Bündeln von GStreamer braucht `patchelf` auf dem Bau-Rechner.
- Canvas-Flächen blieben im AppImage leer (das mitgelieferte WebKit zeichnet
  Canvas über die GPU). Die Wellenform ist deshalb ein SVG. Testen lässt sich
  die echte Engine mit `/usr/lib/webkit2gtk-4.1/MiniBrowser` und dem
  Browsermodus (`?screen=player`), Chromium zeigt solche Fehler nicht.
- Kurzes Einfrieren beim Öffnen eines Projekts im AppImage: linuxdeploy packte
  alle GStreamer-Plugins des Systems ein (472 auf Arch), fand aber
  `gst-plugin-scanner` nicht (falscher Pfad auf Arch). Weil das AppImage bei
  jedem Start anders eingehängt ist, durchsuchte GStreamer beim ersten
  Audiozugriff alle Plugins neu, im Prozess der Oberfläche. Abhilfe:
  `tools/build-linux.sh` packt nur 16 Plugins und den Scanner an die richtige
  Stelle, und `environment.rs` gibt dem AppImage einen eigenen GStreamer-Cache
  (`~/.cache/de.urbantke.urbvocal/`), damit der System-Cache unberührt bleibt.
  Linux-Pakete deshalb immer über `tools/build-linux.sh` bauen.
- Anpinnen unter KDE: Tauri setzt standardmäßig keine GTK-App-ID, das Fenster
  meldet sich daher als `urbvocal`. Der Starter muss deshalb `urbvocal.desktop`
  heißen und `StartupWMClass=urbvocal` tragen, sonst erscheint in der
  Fensterleiste ein zweites, unverknüpftes Symbol. Installiert wird nach
  `~/.local/opt/urbvocal/urbvocal.AppImage`, nie aus dem Build-Ordner.
- Die Spuren lädt der Player über das Asset-Protokoll von Tauri
  (`convertFileSrc`); freigegeben ist nur `$APPDATA/data/jobs/**`.
- GitHub zieht Runner-Images nach einiger Zeit ein (`macos-14` war im
  Dezember 2026 weg, der Job brach sofort mit „configuration not supported“
  ab). macOS baut deshalb auf `macos-latest`; Linux bleibt bewusst auf
  `ubuntu-22.04`, damit das AppImage auch auf älteren Systemen läuft.
- Bildschirmfotos nie vom ganzen Desktop aufnehmen. Dafür gibt es den
  Browsermodus mit `tools/screenshots.mjs`.

## Einrichtung auf einem frischen System

```bash
tools/fetch-uv.sh
npm --prefix ui install
npm --prefix ui run app:dev
```

Beim ersten Start die KI-Laufzeit über die App einrichten. Für Tests ohne
Torch reicht eine leichte Umgebung mit `numpy soundfile tqdm
imageio-ffmpeg pytest`, siehe `.github/workflows/ci.yml`.

## Was noch offen ist

Siehe [`ROADMAP.md`](ROADMAP.md). Wichtigste Punkte:

1. Windows- und macOS-Build sind noch nie gelaufen (erst nach dem ersten Push
   auf GitHub möglich).
2. DirectML unter Windows ist ungetestet.
3. Die Einrichtung über die App wurde unter Linux nur mit den gleichen
   uv-Befehlen von Hand nachgestellt, nicht per Klick auf einem leeren System.
4. Das lokale AppImage ist gebaut und startet mit vorhandener Laufzeit
   (Engine läuft, GPU erkannt).

## Verlauf

| Commit | Inhalt |
|---|---|
| Projektregeln, gitignore, uv-Skript | Grundlage, `CLAUDE.md` |
| KI-Engine | Protokoll, Warteschlange, Trennung, Export, Tests |
| Engine: WAV-Vorstufe, Ordner, fp16 | MP3-Fehler umgangen, zehnfaches GPU-Tempo |
| Tauri-Hülle | Hardware-Erkennung, Einrichtung, Engine-Prozess |
| Oberfläche | Einrichtung, Trennen, Liste, Player, Export, Einstellungen |
| Entwicklungsbrücke | Oberfläche im Browser mit echter Engine |
| Einrichtung: Indizes | torch und torchvision nur aus dem Index der Variante |
| AppImage-Umgebung | Kindprozesse ohne AppImage-Variablen, Kategorie `Music` |
| Oberfläche, Bildschirmfotos | Dezimalkomma, Szenarien, `tools/screenshots.mjs` |
| Workflows | Release für drei Systeme, CI, Aufräumen der Actions |
| Doku | README, dieser Stand, Roadmap, Lizenz |
| Player unter WebKitGTK | eigener WAV-Leser, Asset-Protokoll, GStreamer im AppImage, Zeitgrenze |
| Node.js 24 | Workflows mit Actions für Node 24, `.nvmrc`, `engines` |
| Player ohne Einfrieren | Worker für WAV und Wellenform, Wellenform als SVG |
| GStreamer im AppImage | 16 Plugins statt 472, Scanner-Pfad, eigener Cache |
| Einzelne Spur speichern | Speichern-Knopf je Spur im Player, neue Bildschirmfotos |
| Speichern unter | Speichern-Dialog mit freiem Namen, Endung bestimmt das Format |
| Anwendungsmenü | `packaging/linux/install.sh`, Starter `urbvocal.desktop` |
| Veröffentlichung vorbereitet | Lizenzhinweise, Pfade mit ~, neutrale Bildschirmfotos, Commit-Adresse info@urbantke-media.de |
