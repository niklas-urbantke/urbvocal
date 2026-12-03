// Einstieg der Oberfläche: Sprites einhängen, Sprache setzen, Rahmen aufbauen
// und den Start (Laufzeit prüfen, Engine starten) anstoßen.

import designSprite from "./assets/urbdesign-icons.svg?raw";
import appSprite from "./assets/urbvocal-icons.svg?raw";
import { bootstrap } from "./app/controller.js";
import { createAppShell } from "./components/app-shell.js";
import { showToast } from "./components/toast.js";
import { detectLanguage, setLanguage, t } from "./i18n/index.js";
import { getSettings } from "./state/settings.js";
import { injectSprites } from "./util/icon.js";

async function start() {
  // Nur im Browsermodus vorhanden; im App-Build entfernt Vite diesen Zweig
  const scenario = import.meta.env.MODE === "browser" ? await import("./dev/scenario.js") : null;

  injectSprites([designSprite, appSprite]);
  setLanguage(getSettings().language || detectLanguage());
  scenario?.applyEarlyScenario();
  createAppShell(document.getElementById("app"));

  await bootstrap();
  scenario?.applyScenario();
}

start().catch((error) => {
  showToast(t("errors.generic", { message: error?.message || String(error) }), "danger", 0);
});
