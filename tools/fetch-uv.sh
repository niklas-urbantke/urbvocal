#!/usr/bin/env bash
# Lädt das uv-Binary für eine Zielplattform und legt es als Tauri-Sidecar ab.
# uv richtet beim ersten Start der App Python und die KI-Laufzeit ein.
#
# Aufruf: tools/fetch-uv.sh [target-triple]
# Ohne Argument wird die Plattform des aktuellen Rechners verwendet.
set -euo pipefail

UV_VERSION="0.13.12"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN_DIR="$ROOT/src-tauri/binaries"

TARGET="${1:-$(rustc -vV | sed -n 's/^host: //p')}"
case "$TARGET" in
  *windows*) ARCHIVE="uv-$TARGET.zip"; EXE=".exe" ;;
  *)         ARCHIVE="uv-$TARGET.tar.gz"; EXE="" ;;
esac

DEST="$BIN_DIR/uv-$TARGET$EXE"
if [[ -x "$DEST" ]] && "$DEST" --version 2>/dev/null | grep -q "$UV_VERSION"; then
  echo "uv $UV_VERSION für $TARGET ist bereits vorhanden"
  exit 0
fi

BASE_URL="https://github.com/astral-sh/uv/releases/download/$UV_VERSION"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

curl -fsSL -o "$WORK/$ARCHIVE" "$BASE_URL/$ARCHIVE"
curl -fsSL -o "$WORK/$ARCHIVE.sha256" "$BASE_URL/$ARCHIVE.sha256"

# Prüfsumme gegen die offizielle Release-Datei abgleichen
EXPECTED="$(cut -d' ' -f1 < "$WORK/$ARCHIVE.sha256")"
if command -v sha256sum >/dev/null; then
  ACTUAL="$(sha256sum "$WORK/$ARCHIVE" | cut -d' ' -f1)"
else
  ACTUAL="$(shasum -a 256 "$WORK/$ARCHIVE" | cut -d' ' -f1)"
fi
if [[ "$EXPECTED" != "$ACTUAL" ]]; then
  echo "Prüfsumme stimmt nicht für $ARCHIVE" >&2
  exit 1
fi

mkdir -p "$WORK/x" "$BIN_DIR"
case "$ARCHIVE" in
  *.zip)
    if command -v unzip >/dev/null; then
      unzip -q "$WORK/$ARCHIVE" -d "$WORK/x"
    else
      # Git Bash unter Windows bringt nicht immer unzip mit
      powershell -NoProfile -Command "Expand-Archive -Path '$(cygpath -w "$WORK/$ARCHIVE")' -DestinationPath '$(cygpath -w "$WORK/x")'"
    fi
    ;;
  *.tar.gz) tar -xzf "$WORK/$ARCHIVE" -C "$WORK/x" ;;
esac

SRC="$(find "$WORK/x" -type f -name "uv$EXE" | head -n1)"
install -m 755 "$SRC" "$DEST"
echo "uv $UV_VERSION abgelegt unter $DEST"
