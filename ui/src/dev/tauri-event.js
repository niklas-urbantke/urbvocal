// Ersatz für @tauri-apps/api/event im Browsermodus.

import { bridgeListen } from "./bridge.js";

export async function listen(event, callback) {
  return bridgeListen(event, callback);
}
