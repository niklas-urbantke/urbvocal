#!/usr/bin/env bash
# Baut die Linux-Pakete (Standard: AppImage) mit einer schlanken GStreamer-Auswahl.
#
# Ohne Vorgabe packt linuxdeploy sämtliche GStreamer-Plugins des Systems ins
# AppImage (auf Arch über 470). Da das AppImage bei jedem Start unter einem
# anderen Pfad eingehängt wird, durchsucht GStreamer diese Plugins dann bei
# jedem ersten Audiozugriff neu, und die Oberfläche friert dabei ein. Für die
# Audioausgabe von WebKit genügt eine Handvoll Plugins.
#
# Außerdem liegt gst-plugin-scanner je nach Distribution woanders; ohne
# GSTREAMER_HELPERS_DIR findet ihn das Plugin von linuxdeploy auf Arch nicht.
#
# Aufruf: tools/build-linux.sh [bundles]   z. B. tools/build-linux.sh appimage,deb
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUNDLES="${1:-appimage}"
WORK="$ROOT/src-tauri/target/gstreamer"

# Plugins, die WebKit für Web Audio und die Ausgabe über PipeWire, PulseAudio
# oder ALSA braucht
PLUGINS=(
  coreelements app audioconvert audioresample audiomixer audiorate volume
  interleave autodetect pulseaudio pipewire alsa playback typefindfunctions
  wavparse rawparse
)

ARCH="$(uname -m)"
if [[ -d "/usr/lib/$ARCH-linux-gnu/gstreamer-1.0" ]]; then
  # Debian und Ubuntu
  SYSTEM_PLUGINS="/usr/lib/$ARCH-linux-gnu/gstreamer-1.0"
  SYSTEM_HELPERS="/usr/lib/$ARCH-linux-gnu/gstreamer1.0/gstreamer-1.0"
else
  # Arch, Fedora und andere
  SYSTEM_PLUGINS="/usr/lib/gstreamer-1.0"
  [[ -d /usr/lib64/gstreamer-1.0 ]] && SYSTEM_PLUGINS="/usr/lib64/gstreamer-1.0"
  SYSTEM_HELPERS="$SYSTEM_PLUGINS"
  [[ -d /usr/libexec/gstreamer-1.0 ]] && SYSTEM_HELPERS="/usr/libexec/gstreamer-1.0"
fi

rm -rf "$WORK"
mkdir -p "$WORK/plugins" "$WORK/helpers"

for plugin in "${PLUGINS[@]}"; do
  file="$SYSTEM_PLUGINS/libgst$plugin.so"
  if [[ -f "$file" ]]; then
    cp "$file" "$WORK/plugins/"
  else
    echo "Hinweis: GStreamer-Plugin $plugin fehlt auf diesem System" >&2
  fi
done

for helper in gst-plugin-scanner gst-ptp-helper; do
  [[ -f "$SYSTEM_HELPERS/$helper" ]] && cp "$SYSTEM_HELPERS/$helper" "$WORK/helpers/"
done
if [[ ! -f "$WORK/helpers/gst-plugin-scanner" ]]; then
  echo "gst-plugin-scanner nicht gefunden unter $SYSTEM_HELPERS" >&2
  exit 1
fi

export GSTREAMER_PLUGINS_DIR="$WORK/plugins"
export GSTREAMER_HELPERS_DIR="$WORK/helpers"
echo "GStreamer: $(ls "$WORK/plugins" | wc -l) Plugins aus $SYSTEM_PLUGINS"

cd "$ROOT/src-tauri"
../ui/node_modules/.bin/tauri build --bundles "$BUNDLES"
