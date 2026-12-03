// Nur im Browsermodus: stellt per URL-Parameter einen bestimmten Zustand her,
// damit tools/screenshots.sh reproduzierbare Bildschirmfotos aufnehmen kann.
//
//   ?theme=light|dark       Erscheinungsbild
//   ?screen=settings        Einstellungen
//   ?screen=player[&job=ID] Player mit dem Auftrag (ohne ID der neueste fertige)
//   ?screen=setup           Einrichtungsassistent
//   ?lang=de|en             Sprache
//   ?scroll=jobs            zur Ergebnisliste scrollen

import { openJob, showView } from "../app/controller.js";
import { setLanguage } from "../i18n/index.js";
import { getState, setState } from "../state/store.js";
import { setTheme } from "../util/theme.js";

const params = new URLSearchParams(window.location.search);

/** Vor dem Aufbau der Oberfläche: Theme und Sprache */
export function applyEarlyScenario() {
  if (params.get("theme")) setTheme(params.get("theme"));
  if (params.get("lang")) setLanguage(params.get("lang"));
}

/** Nach dem Start der Engine: Ansicht wählen */
export function applyScenario() {
  const screen = params.get("screen");
  if (screen === "settings") showView("settings");
  if (screen === "setup") setState({ forceSetup: true });
  if (params.get("scroll") === "jobs") {
    requestAnimationFrame(() => document.querySelector(".separate__jobs")?.scrollIntoView());
  }
  if (screen === "player") {
    const jobs = getState().jobs.filter((job) => job.state === "done");
    const job = jobs.find((candidate) => candidate.id === params.get("job")) || jobs[0];
    if (job) openJob(job.id);
  }
}
