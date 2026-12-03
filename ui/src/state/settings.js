// Dauerhafte Einstellungen der Oberfläche (Sprache, Zielordner, Exportformat).
// Liegen im localStorage der Webview; das reicht für reine Komfortwerte.

const KEY = "urbvocal-settings";

const defaults = {
  language: null, // null = Systemsprache
  preset: "vocals_best",
  customModel: null,
  autoExport: false,
  outputDir: "",
  exportStems: [],
  format: "wav",
  bitDepth: 24,
  mp3Bitrate: 320,
};

let current = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return { ...defaults, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...defaults };
  }
}

export function getSettings() {
  return current;
}

export function updateSettings(patch) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Speicher nicht verfügbar: Einstellungen gelten dann nur bis zum Neustart
  }
  return current;
}

export function encodeOptions(settings = current) {
  return { format: settings.format, bit_depth: settings.bitDepth, mp3_bitrate: settings.mp3Bitrate };
}
