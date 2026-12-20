# Roadmap urbvocal

Sortiert vom einfachsten zum aufwendigsten Vorhaben. Was erledigt ist, wandert
nach [`PROJECT_STATE.md`](PROJECT_STATE.md).

Stand: 20.12.2026

## Erledigt

- **Version 0.1.0 lokal** (03.12.2026): Engine, Tauri-Hülle, Oberfläche,
  Einrichtung der Laufzeit, Mixer, Export, Stapelverarbeitung,
  Release-Workflow mit Aufräumen, README mit Bildschirmfotos.
- **Erster Push** (03.12.2026): GitHub privat (`origin`) und Forgejo
  (`localgit`).
- **Öffentlich** (20.12.2026): Repo auf GitHub öffentlich, Vorab-Release
  `v0.1.0-beta.1` für Linux, Windows und macOS gebaut.
- **Veröffentlichung vorbereitet** (20.12.2026): Lizenzhinweise für Komponenten
  Dritter, neutrale Bildschirmfotos, Pfade mit ~, Commit-Adresse
  info@urbantke-media.de, Starter fürs Anwendungsmenü, Speichern unter.
- **Player flüssig im AppImage** (05.12.2026): WAV im Web Worker, Wellenform als
  SVG, schlanke GStreamer-Auswahl mit eigenem Cache, Node.js 24.

## 1. Reguläres Release 0.1.0

- Pakete für Windows und macOS auf echten Rechnern ausprobieren (Einrichtung
  mit CUDA, DirectML und Metal, Player unter WebView2 und WKWebView).
- Danach `v0.1.0` als reguläres Release.

## 2. Kleinere offene Punkte

- Ohne GPU standardmäßig "Gesang entfernen, Standard" statt des Ensembles
  vorschlagen, mit Hinweis auf die Rechenzeit.
- Beim Ensemble die Gesamtzahl der Durchgänge anzeigen ("Durchgang 1 von 2").
- Abbruch auch während des Modell-Downloads sofort wirksam machen.
- Läuft der Grafikspeicher voll, automatisch mit kleineren Abschnitten oder auf
  dem Prozessor wiederholen.
- Alte Ergebnisse gesammelt löschen, Speicherbedarf der Ergebnisse anzeigen.

## 3. DirectML unter Windows prüfen

torch-directml auf einem Windows-Rechner mit AMD- oder Intel-Grafik testen.
Falls es mit audio-separator nicht zuverlässig läuft, die Variante entfernen
und unter Windows ohne NVIDIA auf den Prozessor zurückfallen.

## 4. Weitere Trennarten

- Hall entfernen (De-Reverb) und Rauschen entfernen als eigene
  Voreinstellungen.
- Leadstimme und Backgroundgesang getrennt als zwei Spuren.
- Schlagzeug weiter zerlegen (DrumSep).

## 5. Komfort

- Tonhöhe und Tempo im Player ändern.
- Automatische Updates über den Tauri-Updater.
- Signierte und notarisierte macOS-Fassung.
