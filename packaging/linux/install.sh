#!/usr/bin/env bash
# Trägt urbvocal für den aktuellen Nutzer ins Anwendungsmenü ein.
#
# Kopiert das AppImage an einen festen Ort (der Build-Ordner wird bei jedem
# Build ersetzt), legt die Symbole ab und schreibt den Starter. Danach lässt
# sich urbvocal im Startmenü finden und an die Fensterleiste anpinnen. Erneut
# ausführen aktualisiert eine vorhandene Installation.
#
# Aufruf:
#   packaging/linux/install.sh [pfad/zum/urbvocal.AppImage]
#   packaging/linux/install.sh --uninstall
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
TARGET_DIR="$HOME/.local/opt/urbvocal"
TARGET="$TARGET_DIR/urbvocal.AppImage"
DESKTOP_FILE="$DATA_HOME/applications/urbvocal.desktop"
ICONS="$DATA_HOME/icons/hicolor"

refresh_menu() {
  command -v update-desktop-database >/dev/null && update-desktop-database -q "$DATA_HOME/applications" || true
  command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t "$ICONS" 2>/dev/null || true
  # KDE liest das Menü aus einem eigenen Cache
  command -v kbuildsycoca6 >/dev/null && kbuildsycoca6 >/dev/null 2>&1 || true
}

if [[ "${1:-}" == "--uninstall" ]]; then
  rm -f "$TARGET" "$DESKTOP_FILE"
  rmdir "$TARGET_DIR" 2>/dev/null || true
  for size in 32x32 128x128 256x256; do rm -f "$ICONS/$size/apps/urbvocal.png"; done
  rm -f "$ICONS/scalable/apps/urbvocal.svg"
  refresh_menu
  echo "urbvocal aus dem Anwendungsmenü entfernt (Daten unter $DATA_HOME/de.urbantke.urbvocal bleiben erhalten)"
  exit 0
fi

SOURCE="${1:-$ROOT/src-tauri/target/release/bundle/appimage/urbvocal_0.1.0_amd64.AppImage}"
if [[ ! -f "$SOURCE" ]]; then
  # Ohne Angabe die neueste gebaute Fassung nehmen
  SOURCE="$(ls -t "$ROOT"/src-tauri/target/release/bundle/appimage/urbvocal_*.AppImage 2>/dev/null | head -n1 || true)"
fi
if [[ -z "$SOURCE" || ! -f "$SOURCE" ]]; then
  echo "Kein AppImage gefunden. Erst mit tools/build-linux.sh bauen oder den Pfad angeben." >&2
  exit 1
fi

# Über eine Zwischendatei ersetzen, damit eine laufende urbvocal-Instanz ihre Datei behält
mkdir -p "$TARGET_DIR"
install -m 755 "$SOURCE" "$TARGET.neu"
mv -f "$TARGET.neu" "$TARGET"

ICON_SOURCE="$ROOT/src-tauri/icons"
install -D -m 644 "$ICON_SOURCE/32x32.png" "$ICONS/32x32/apps/urbvocal.png"
install -D -m 644 "$ICON_SOURCE/128x128.png" "$ICONS/128x128/apps/urbvocal.png"
install -D -m 644 "$ICON_SOURCE/128x128@2x.png" "$ICONS/256x256/apps/urbvocal.png"
install -D -m 644 "$ICON_SOURCE/icon.svg" "$ICONS/scalable/apps/urbvocal.svg"

mkdir -p "$(dirname "$DESKTOP_FILE")"
sed "s|@EXEC@|$TARGET|g" "$ROOT/packaging/linux/urbvocal.desktop" > "$DESKTOP_FILE"
chmod 644 "$DESKTOP_FILE"

refresh_menu
echo "urbvocal installiert: $TARGET"
echo "Starter: $DESKTOP_FILE"
