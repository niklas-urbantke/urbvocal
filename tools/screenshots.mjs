// Nimmt die Bildschirmfotos für die README auf (docs/bilder/).
//
// Voraussetzungen, jeweils in eigenem Terminal:
//   python3 tools/dev_bridge.py
//   npm --prefix ui run dev:browser
// und mindestens ein fertiges Ergebnis (für den Player).
//
// Startet ein Headless-Chromium und steuert es über das DevTools-Protokoll.
// Kommt ohne zusätzliche Pakete aus (Node 22 bringt WebSocket mit).
//
// Aufruf: node tools/screenshots.mjs

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "bilder");
const URL = "http://localhost:5188";
const PORT = 9333;
const BROWSER = process.env.CHROMIUM || "chromium";

const SHOTS = [
  { name: "trennen", query: "theme=light&lang=de" },
  { name: "ergebnisse", query: "theme=dark&lang=de&scroll=jobs" },
  { name: "player", query: "theme=dark&lang=de&screen=player" },
  { name: "einstellungen", query: "theme=light&lang=de&screen=settings" },
  { name: "einrichtung", query: "theme=dark&lang=de&screen=setup" },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((target) => target.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Browser startet noch
    }
    await sleep(200);
  }
  throw new Error("Chromium antwortet nicht");
}

function client(url) {
  const socket = new WebSocket(url);
  let nextId = 1;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  };
  const ready = new Promise((resolve) => (socket.onopen = resolve));
  const send = async (method, params = {}) => {
    await ready;
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params }));
    const message = await new Promise((resolve) => pending.set(id, resolve));
    if (message.error) throw new Error(message.error.message);
    return message.result;
  };
  return { send, close: () => socket.close() };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const profile = mkdtempSync(join(tmpdir(), "urbvocal-shots-"));
  const browser = spawn(BROWSER, [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--hide-scrollbars",
    "--window-size=1280,860",
    "about:blank",
  ]);

  try {
    const cdp = client(await connect());
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
    for (const shot of SHOTS) {
      await cdp.send("Page.navigate", { url: `${URL}/?${shot.query}` });
      // Engine-Start, Laden der Spuren und Zeichnen der Wellenformen abwarten
      await sleep(6000);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      const file = join(OUT, `${shot.name}.png`);
      writeFileSync(file, Buffer.from(data, "base64"));
      console.log(file);
    }
    cdp.close();
  } finally {
    // Erst nach dem Beenden aufräumen, sonst schreibt Chromium noch ins Profil
    const exited = new Promise((resolve) => browser.once("exit", resolve));
    browser.kill();
    await exited;
    // Hilfsprozesse von Chromium schreiben kurz nach; kurz warten und das
    // Aufräumen nicht zum Fehler des ganzen Laufs machen
    await sleep(1000);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch {
      console.warn(`Temporäres Profil bleibt liegen: ${profile}`);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
