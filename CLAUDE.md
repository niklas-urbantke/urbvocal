# urbvocal: Hinweise für die Arbeit an diesem Repo

Der vollständige Stand steht in [`PROJECT_STATE.md`](PROJECT_STATE.md), was als
Nächstes kommt in [`ROADMAP.md`](ROADMAP.md). Beide Dateien werden bei jeder
Anfrage mit Änderungen mitgepflegt. Wer neu dazukommt, braucht außer diesem Repo
nichts, insbesondere keinen alten Chatverlauf.

## Regeln

- Rein lokale Git-Führung, bis der Nutzer ausdrücklich einen Push auf ein
  bestimmtes Ziel anordnet.
- Nach jeder Änderung ein Commit, thematisch abgeschlossen. Das ist die
  dauerhafte Freigabe für Commits, nicht für Pushes. Bei jedem Commit kurz
  zeigen, welche Dateien und welche Message hineingehen.
- Commit-Messages auf Deutsch, ein sachlicher Satz. Mehrzeilige Messages über
  eine Datei mit `git commit -F <datei>`.
- Keine Hinweise auf KI-Werkzeuge, nirgends: kein `Co-Authored-By`, kein
  "Generated with", auch nicht in Code, Doku oder Releases.
- Niemals Inline-Styles. CSS liegt immer in eigenen Dateien.
- Thematisch zusammengehörige Funktionsbausteine in eigene Dateien. Kein
  Spaghetti-Code, klare Schichten (siehe Aufbau in `PROJECT_STATE.md`).
- Bezeichner auf Englisch (Funktionen, Variablen, Dateien). Kommentare dürfen
  Deutsch sein und sind natürlich formuliert.
- In allen Texten echte Umlaute (ä, ö, ü, ß). Dateien sind UTF-8.
- Keine langen Gedankenstriche (M-Dash). Keine Smileys oder Bildzeichen in
  Readmes. Keine Werbesätze wie "Eine Anwendung, unbegrenzte Möglichkeiten".
- Die README enthält immer aktuelle Bildschirmfotos (`docs/bilder/`).
- Vor jedem Push die README aktualisieren.
- Gepusht wird immer auf beide Remotes: `origin` (GitHub, privat) und
  `localgit` (Forgejo unter `http://localhost:3000/niklas.urbantke/urbvocal.git`).
- Nach jedem Release werden Artifacts und Caches der GitHub Actions geleert.
  Das erledigt der letzte Job im Release-Workflow.

## Bauen, testen, ansehen

```bash
tools/fetch-uv.sh                                  # uv als Sidecar holen (einmalig)
nvm use                                            # Node.js 24 laut .nvmrc
npm --prefix ui install                            # Abhängigkeiten der Oberfläche
npm --prefix ui run app:dev                        # App im Entwicklungsmodus
cd engine && python3 -m pytest -q                  # Engine-Tests (leichte Umgebung reicht)
cd src-tauri && cargo test                         # Rust-Tests
tools/build-linux.sh appimage                      # AppImage mit schlanker GStreamer-Auswahl
packaging/linux/install.sh                         # gebautes AppImage ins Anwendungsmenü
```

Oberfläche ohne Desktopfenster testen (setzt eingerichtete Laufzeit voraus):
`python3 tools/dev_bridge.py` und `npm --prefix ui run dev:browser`, dann
`http://localhost:5188` öffnen. Bildschirmfotos für die README entstehen mit
`node tools/screenshots.mjs`, dabei die Brücke mit `--data-dir` auf einen
Demo-Ordner mit neutral benannten Titeln richten. Nie den ganzen Desktop
fotografieren.

## Abschlussfrage

Nach jeder Anfrage, in der Änderungen umgesetzt wurden, abfragen:

1. Git push
2. Release erstellen
3. lokal belassen
4. auf neuen Branch pushen
5. sonstiges (freie Eingabe)
