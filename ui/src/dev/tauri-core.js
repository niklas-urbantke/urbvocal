// Ersatz für @tauri-apps/api/core im Browsermodus.

import { BRIDGE_URL, bridgeInvoke } from "./bridge.js";

export async function invoke(cmd, args = {}) {
  if (cmd === "read_stem") {
    const response = await fetch(`${BRIDGE_URL}/stem?path=${encodeURIComponent(args.path)}`);
    if (!response.ok) throw { code: "forbidden", message: `HTTP ${response.status}` };
    return response.arrayBuffer();
  }
  return bridgeInvoke(cmd, args);
}
