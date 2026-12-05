// Ersatz für @tauri-apps/api/core im Browsermodus.

import { BRIDGE_URL, bridgeInvoke } from "./bridge.js";

export async function invoke(cmd, args = {}) {
  return bridgeInvoke(cmd, args);
}

/** Wie das Asset-Protokoll der App: Dateien aus dem Auftragsordner über die Brücke */
export function convertFileSrc(path) {
  return `${BRIDGE_URL}/stem?path=${encodeURIComponent(path)}`;
}
