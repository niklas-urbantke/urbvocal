import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const dev = (file) => fileURLToPath(new URL(`./src/dev/${file}`, import.meta.url));

// Fester Port, damit tauri.conf.json (devUrl) ihn kennt. 5173 ist oft schon
// von einem anderen Projekt belegt.
//
// Mit --mode browser ersetzt die Konfiguration die Tauri-Pakete durch die
// Gegenstücke in src/dev, die über tools/dev_bridge.py mit der echten Engine
// sprechen. So lässt sich die Oberfläche im normalen Browser testen.
export default defineConfig(({ mode }) => ({
  clearScreen: false,
  server: {
    port: mode === "browser" ? 5188 : 5187,
    strictPort: true,
  },
  resolve: {
    alias:
      mode === "browser"
        ? {
            "@tauri-apps/api/core": dev("tauri-core.js"),
            "@tauri-apps/api/event": dev("tauri-event.js"),
            "@tauri-apps/api/webview": dev("tauri-webview.js"),
            "@tauri-apps/plugin-dialog": dev("plugin-dialog.js"),
            "@tauri-apps/plugin-opener": dev("plugin-opener.js"),
          }
        : {},
  },
  build: {
    target: "es2021",
    outDir: "dist",
    emptyOutDir: true,
  },
}));
