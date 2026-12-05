// Ablaufsteuerung der App. Die Ansichten rufen nur diese Aktionen auf und
// lesen den Zustand aus dem Store; Engine und Laufzeit kennen sie nicht direkt.

import { engine } from "../api/engine.js";
import { runtimeApi } from "../api/runtime.js";
import { t, stemLabel } from "../i18n/index.js";
import { encodeOptions, getSettings } from "../state/settings.js";
import { getState, removeJob, setState, upsertJob } from "../state/store.js";
import { showToast } from "../components/toast.js";

let engineHooked = false;

/** Start der App: Laufzeit prüfen und, wenn bereit, die Engine hochfahren */
export async function bootstrap() {
  const runtime = await runtimeApi.status();
  setState({ runtime });
  if (runtime.state === "ready") {
    await startEngine();
  }
}

export async function refreshRuntime() {
  const runtime = await runtimeApi.status();
  setState({ runtime });
  return runtime;
}

export async function startEngine() {
  hookEngineEvents();
  setState({ engine: { ...getState().engine, starting: true, lastError: null } });
  try {
    await engine.start();
    setState({ engine: { ...getState().engine, running: true, starting: false } });
    await loadInitialData();
  } catch (error) {
    setState({ engine: { running: false, starting: false, device: null, lastError: error.message } });
    showToast(t("errors.generic", { message: error.message }), "danger");
  }
}

function hookEngineEvents() {
  if (engineHooked) return;
  engineHooked = true;

  engine.on("job.updated", (job) => {
    const previous = getState().jobs.find((existing) => existing.id === job.id);
    upsertJob(job);
    if (previous?.state === "running" && job.state === "done" && job.exported?.length) {
      showToast(t("jobs.exported", { count: job.exported.length }), "success");
    }
    if (previous?.state === "running" && job.state === "failed") {
      showToast(`${job.title}: ${job.error}`, "danger");
    }
  });

  engine.on("job.progress", (data) => {
    setState({ progress: { ...getState().progress, [data.id]: data } });
  });

  engine.on("job.removed", ({ id }) => removeJob(id));

  engine.onState((payload) => {
    const current = getState().engine;
    setState({ engine: { ...current, running: payload.running, lastError: payload.last_error || null } });
    if (!payload.running && current.running) {
      showToast(t("errors.engineCrashed"), "danger");
    }
  });
}

async function loadInitialData() {
  const [presets, jobs] = await Promise.all([engine.request("presets.list"), engine.request("jobs.list")]);
  setState({ presets: presets.presets, defaultPreset: presets.default, jobs });
  // Geräteinfo braucht beim ersten Mal einige Sekunden (Import von PyTorch)
  engine
    .request("system.info")
    .then((info) => setState({ engine: { ...getState().engine, device: info.device } }))
    .catch(() => {});
}

function labelsFor(stems) {
  return Object.fromEntries(stems.map((stem) => [stem, stemLabel(stem)]));
}

/** Legt für jede Datei einen Auftrag an */
export async function addJobs(files, presetId, autoExport) {
  const settings = getSettings();
  const stems = settings.exportStems;
  const payload = {
    files,
    preset: presetId,
    auto_export: autoExport
      ? {
          enabled: true,
          output_dir: settings.outputDir,
          stems,
          labels: labelsFor(["vocals", "instrumental", "drums", "bass", "guitar", "piano", "other"]),
          ...encodeOptions(settings),
        }
      : { enabled: false },
  };
  const added = await engine.request("jobs.add", payload);
  // Die Ereignisse der Engine können schneller sein als die Antwort und
  // tragen dann schon den neueren Zustand (etwa "running"). Nur Unbekanntes eintragen.
  const known = new Set(getState().jobs.map((job) => job.id));
  added.filter((job) => !known.has(job.id)).forEach(upsertJob);
  return added;
}

export function cancelJob(id) {
  return engine.request("jobs.cancel", { id }).catch((error) => showToast(error.message, "danger"));
}

export function deleteJob(id) {
  return engine.request("jobs.remove", { id }).catch((error) => showToast(error.message, "danger"));
}

export function openJob(id) {
  setState({ openJobId: id, view: "player" });
}

export function closePlayer() {
  setState({ openJobId: null, view: "separate" });
}

export function showView(view) {
  setState({ view });
}

/** Speichert den Mix (ohne stem) oder eine einzelne Spur unter einem frei gewählten Pfad */
export async function exportFile(jobId, targetPath, { stem = null, gains = null } = {}) {
  const result = await engine.request("export.file", {
    id: jobId,
    target_path: targetPath,
    stem,
    gains,
    ...encodeOptions(),
  });
  return result.file;
}

export async function exportStems(jobId, stems, targetDir) {
  const result = await engine.request("export.stems", {
    id: jobId,
    stems,
    labels: labelsFor(stems),
    target_dir: targetDir,
    ...encodeOptions(),
  });
  return result.files;
}

export function listModels() {
  return engine.request("models.list");
}
