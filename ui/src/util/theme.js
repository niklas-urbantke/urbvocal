// Theme lesen und setzen. Der Start (gespeicherte Wahl oder Systemvorgabe)
// erledigt public/theme.js aus dem Designsystem; hier nur der Wechsel aus den
// Einstellungen heraus, mit demselben Speicherschlüssel.

const KEY = "urb-theme";

export function getTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

export function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // ohne Speicher gilt die Wahl nur bis zum Neustart
  }
}
