// Hauptansicht: Dateien wählen, Voreinstellung festlegen, Trennung starten
// und darunter die Liste der Aufträge.

import { pickDirectory } from "../api/system.js";
import { addJobs } from "../app/controller.js";
import { stemLabel, t } from "../i18n/index.js";
import { getSettings, updateSettings } from "../state/settings.js";
import { getState } from "../state/store.js";
import { h, mount } from "../util/dom.js";
import { displayPath } from "../util/format.js";
import { icon } from "../util/icon.js";
import { createDropZone } from "./drop-zone.js";
import { exportOptions } from "./export-options.js";
import { jobList } from "./job-list.js";
import { presetPicker } from "./preset-picker.js";
import { showToast } from "./toast.js";

export function createSeparateView() {
  let files = [];
  let submitting = false;

  const element = h("div", { class: "separate" });
  const optionsSection = h("section", { class: "card card--glass separate__options" });
  const jobsSection = h("section", { class: "separate__jobs" });

  const dropZone = createDropZone({
    getFiles: () => files,
    onChange: (next) => {
      files = next;
      dropZone.render();
      renderOptions();
    },
  });

  const currentPreset = () => {
    const settings = getSettings();
    const state = getState();
    const exists =
      state.presets.some((preset) => preset.id === settings.preset) ||
      (settings.customModel && settings.preset === `custom:${settings.customModel}`);
    return exists ? settings.preset : state.defaultPreset;
  };

  const presetStems = () => {
    const preset = getState().presets.find((p) => p.id === currentPreset());
    return preset?.stems?.length ? preset.stems : [];
  };

  const start = async () => {
    const settings = getSettings();
    if (!files.length) return showToast(t("separate.noFiles"), "warning");
    if (settings.autoExport && !settings.outputDir) return showToast(t("separate.needOutputDir"), "warning");
    submitting = true;
    renderOptions();
    try {
      const added = await addJobs(files, currentPreset(), settings.autoExport);
      showToast(t("separate.queued", { count: added.length }), "success");
      files = [];
      dropZone.render();
    } catch (error) {
      showToast(t("errors.generic", { message: error.message }), "danger");
    } finally {
      submitting = false;
      renderOptions();
    }
  };

  const chooseOutputDir = async () => {
    const folder = await pickDirectory(t("separate.chooseOutputDir"), getSettings().outputDir);
    if (folder) {
      updateSettings({ outputDir: folder });
      renderOptions();
    }
  };

  const toggleExportStem = (stem, enabled) => {
    const current = new Set(getSettings().exportStems);
    if (enabled) current.add(stem);
    else current.delete(stem);
    updateSettings({ exportStems: [...current] });
  };

  const autoExportBlock = () => {
    const settings = getSettings();
    const stems = presetStems();
    const selected = settings.exportStems;
    return h(
      "div",
      { class: "auto-export" },
      h(
        "label",
        { class: "switch" },
        h("input", {
          type: "checkbox",
          checked: settings.autoExport,
          onChange: (event) => {
            updateSettings({ autoExport: event.target.checked });
            renderOptions();
          },
        }),
        h("span", { class: "switch__track" }),
        t("separate.autoExport"),
      ),
      h("p", { class: "help" }, t("separate.autoExportHint")),
      settings.autoExport
        ? h(
            "div",
            { class: "auto-export__details" },
            h(
              "div",
              { class: "field" },
              h("span", { class: "label" }, t("separate.outputDir")),
              h(
                "div",
                { class: "folder-picker" },
                h("span", { class: ["folder-picker__path", !settings.outputDir && "is-empty"] }, settings.outputDir ? displayPath(settings.outputDir, getState().runtime?.home_dir) : t("separate.noOutputDir")),
                h("button", { class: "btn btn--secondary btn--sm", type: "button", onClick: chooseOutputDir }, icon("folder-open", "icon--sm"), t("separate.chooseOutputDir")),
              ),
            ),
            stems.length
              ? h(
                  "div",
                  { class: "field" },
                  h("span", { class: "label" }, t("separate.stemsToExport")),
                  h(
                    "div",
                    { class: "cluster" },
                    stems.map((stem) =>
                      h(
                        "label",
                        { class: "checkbox" },
                        h("input", {
                          type: "checkbox",
                          // Leere Auswahl heißt: alle Spuren
                          checked: !selected.length || selected.includes(stem),
                          onChange: (event) => {
                            if (!selected.length) updateSettings({ exportStems: [...stems] });
                            toggleExportStem(stem, event.target.checked);
                          },
                        }),
                        stemLabel(stem),
                      ),
                    ),
                  ),
                )
              : null,
            exportOptions(),
          )
        : null,
    );
  };

  const renderOptions = () => {
    const state = getState();
    mount(optionsSection, 
      h(
        "div",
        { class: "card__body stack" },
        h("h2", { class: "section-title" }, t("separate.title")),
        dropZone.element,
        h("h3", { class: "section-subtitle" }, t("separate.preset")),
        presetPicker({
          presets: state.presets,
          value: currentPreset(),
          customModel: getSettings().customModel,
          onChange: (preset) => {
            updateSettings({ preset });
            renderOptions();
          },
        }),
        autoExportBlock(),
        h(
          "div",
          { class: "separate__start" },
          h(
            "button",
            {
              class: ["btn btn--primary btn--lg", submitting && "is-loading"],
              type: "button",
              disabled: submitting || !files.length || !state.engine.running,
              onClick: start,
            },
            icon("play", "icon--sm"),
            t("separate.start"),
          ),
        ),
      ),
    );
  };

  const renderJobs = () => {
    const state = getState();
    mount(jobsSection, 
      h("h2", { class: "section-title" }, t("jobs.title")),
      jobList({ jobs: state.jobs, progress: state.progress }),
    );
  };

  element.append(optionsSection, jobsSection);
  renderOptions();
  renderJobs();

  let lastPresets = getState().presets;
  let lastEngine = getState().engine.running;
  return {
    element,
    update: (state) => {
      renderJobs();
      // Optionen nur neu zeichnen, wenn sich ihre Grundlage geändert hat
      if (state.presets !== lastPresets || state.engine.running !== lastEngine) {
        lastPresets = state.presets;
        lastEngine = state.engine.running;
        renderOptions();
      }
    },
    destroy: () => dropZone.destroy(),
  };
}
