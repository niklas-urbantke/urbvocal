// Formatierung von Zeiten, Größen und Daten für die Anzeige.

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function formatDate(epochSeconds, locale) {
  if (!epochSeconds) return "";
  return new Date(epochSeconds * 1000).toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function formatNumber(value, locale, digits = 1) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
}

export function formatPercent(fraction) {
  return `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)} %`;
}

/** Kürzt Pfade im Home-Ordner auf ~, das ist kürzer und zeigt keinen Benutzernamen */
export function displayPath(path, home) {
  const text = String(path ?? "");
  if (!home || !text.startsWith(home)) return text;
  const rest = text.slice(home.length);
  return rest === "" || rest.startsWith("/") || rest.startsWith("\\") ? `~${rest}` : text;
}

/** Dateiname ohne Ordner, für Windows- und Unix-Pfade */
export function baseName(path) {
  return String(path).split(/[\\/]/).pop() || String(path);
}

export function dirName(path) {
  const parts = String(path).split(/[\\/]/);
  parts.pop();
  return parts.join(path.includes("\\") ? "\\" : "/");
}
