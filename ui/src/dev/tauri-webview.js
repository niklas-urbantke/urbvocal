// Ersatz für @tauri-apps/api/webview im Browsermodus. Drag and Drop mit echten
// Pfaden gibt es im Browser nicht, die Auswahl läuft über den Dateidialog-Ersatz.

export function getCurrentWebview() {
  return { onDragDropEvent: async () => () => {} };
}
