// Nur im Browsermodus (vite --mode browser): Verbindung zu tools/dev_bridge.py.
// Ersetzt die Tauri-Laufzeit, damit die Oberfläche im normalen Browser läuft.

export const BRIDGE_URL = "http://127.0.0.1:5199";

let source = null;
const listeners = new Map();

export async function bridgeInvoke(cmd, args = {}) {
  const response = await fetch(`${BRIDGE_URL}/invoke`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  const payload = await response.json();
  if (!payload.ok) throw payload.error;
  return payload.result;
}

export function bridgeListen(event, callback) {
  if (!source) {
    source = new EventSource(`${BRIDGE_URL}/events`);
    source.onmessage = (message) => {
      const { event: name, payload } = JSON.parse(message.data);
      listeners.get(name)?.forEach((handler) => handler({ event: name, payload }));
    };
  }
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(callback);
  return () => listeners.get(event)?.delete(callback);
}
