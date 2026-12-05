// Ersatz für @tauri-apps/plugin-dialog im Browsermodus.
// Liegt in window.__devPick ein Wert bereit (etwa aus einem Testskript), wird er
// einmalig verwendet; sonst fragt ein Eingabefeld nach dem Pfad.

export async function save({ title, defaultPath } = {}) {
  if (window.__devPick !== undefined) {
    const value = window.__devPick;
    delete window.__devPick;
    return value;
  }
  return window.prompt(`${title || ""}\nDateipfad`, defaultPath || "") || null;
}

export async function open({ title, multiple, directory } = {}) {
  if (window.__devPick !== undefined) {
    const value = window.__devPick;
    delete window.__devPick;
    return value;
  }
  const hint = directory ? "Ordnerpfad" : multiple ? "Dateipfade, getrennt durch |" : "Dateipfad";
  const value = window.prompt(`${title || ""}\n${hint}`);
  if (!value) return null;
  if (directory || !multiple) return value.trim();
  return value.split("|").map((path) => path.trim()).filter(Boolean);
}
