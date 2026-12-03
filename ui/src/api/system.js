// Dateidialoge und Dateimanager über die Tauri-Plugins.

import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";

export const AUDIO_EXTENSIONS = ["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "wma", "aiff", "aif", "webm", "mp4"];

export async function pickAudioFiles(title) {
  const result = await open({
    title,
    multiple: true,
    directory: false,
    filters: [{ name: "Audio", extensions: AUDIO_EXTENSIONS }],
  });
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

export async function pickDirectory(title, defaultPath) {
  const result = await open({ title, directory: true, multiple: false, defaultPath: defaultPath || undefined });
  return typeof result === "string" ? result : null;
}

export function reveal(path) {
  return revealItemInDir(path);
}

export function openFolder(path) {
  return openPath(path);
}

/** Behält nur Dateien mit bekannter Audio-Endung, etwa nach Drag and Drop */
export function filterAudioPaths(paths) {
  return paths.filter((path) => {
    const extension = String(path).split(".").pop().toLowerCase();
    return AUDIO_EXTENSIONS.includes(extension);
  });
}
