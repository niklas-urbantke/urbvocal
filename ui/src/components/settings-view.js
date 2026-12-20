// Einstellungen: Sprache, Erscheinungsbild, KI-Laufzeit, Ordner und Modelle.

import { runtimeApi } from "../api/runtime.js";
import { openFolder } from "../api/system.js";
import { refreshRuntime } from "../app/controller.js";
import { languages, setLanguage, t, getLanguage } from "../i18n/index.js";
import { updateSettings } from "../state/settings.js";
import { getState, setState } from "../state/store.js";
import { h, mount } from "../util/dom.js";
import { displayPath } from "../util/format.js";
import { icon } from "../util/icon.js";
import { getTheme, setTheme } from "../util/theme.js";
import { confirmDialog } from "./dialog.js";
import { createModelBrowser } from "./model-browser.js";
import { segmented } from "./segmented.js";
import { showToast } from "./toast.js";

const LANGUAGE_NAMES = { de: "Deutsch", en: "English" };

function section(title, iconName, ...content) {
  return h(
    "section",
    { class: "card card--glass settings__section" },
    h("div", { class: "card__body stack" }, h("h3", { class: "section-subtitle" }, icon(iconName, "icon--sm"), title), ...content),
  );
}

function facts(rows) {
  return h(
    "dl",
    { class: "facts" },
    rows.filter(Boolean).flatMap(([label, value]) => [h("dt", {}, label), h("dd", {}, value)]),
  );
}

function licensesSection(paths) {
  const button = (path, iconName, label) =>
    path ? h("button", { class: "btn btn--ghost", type: "button", onClick: () => openFolder(path) }, icon(iconName, "icon--sm"), label) : null;
  return section(
    t("settings.licenses"),
    "file-text",
    h("p", { class: "help" }, t("settings.licensesHint")),
    h(
      "div",
      { class: "cluster" },
      button(paths.license, "file-text", t("settings.openLicense")),
      button(paths.notices, "list", t("settings.openNotices")),
    ),
  );
}

export function createSettingsView() {
  const element = h("div", { class: "settings" });
  const modelBrowser = createModelBrowser();
  let paths = null;

  runtimeApi.paths().then((result) => {
    paths = result;
    render();
  });

  const removeRuntime = async () => {
    const confirmed = await confirmDialog({
      title: t("settings.remove"),
      message: t("settings.removeConfirm"),
      confirmLabel: t("settings.remove"),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await runtimeApi.remove();
      showToast(t("settings.removed"), "success");
      setState({ engine: { running: false, starting: false, device: null, lastError: null } });
      await refreshRuntime();
    } catch (error) {
      showToast(t("errors.generic", { message: error.message }), "danger");
    }
  };

  const runtimeSection = () => {
    const { runtime, engine } = getState();
    const device = engine.device;
    return section(
      t("settings.runtime"),
      "cpu",
      facts([
        [t("settings.runtimeState"), runtime.state === "ready" ? t("settings.runtimeReady") : t("settings.runtimeMissing")],
        runtime.variant ? [t("setup.variant"), t(`variants.${runtime.variant}`)] : null,
        runtime.torch_version ? [t("settings.torch"), runtime.torch_version] : null,
        device ? [t("settings.device"), `${device.name} (${device.backend})`] : null,
        [t("setup.location"), displayPath(runtime.runtime_dir, runtime.home_dir)],
      ]),
      h(
        "div",
        { class: "cluster" },
        h("button", { class: "btn btn--secondary", type: "button", onClick: () => setState({ forceSetup: true }) }, icon("refresh", "icon--sm"), t("settings.reinstall")),
        runtime.state !== "missing"
          ? h("button", { class: "btn btn--danger", type: "button", onClick: removeRuntime }, icon("trash", "icon--sm"), t("settings.remove"))
          : null,
      ),
    );
  };

  const render = () => {
    mount(element, 
      h("h2", { class: "section-title" }, t("settings.title")),
      section(
        t("settings.general"),
        "settings",
        h(
          "div",
          { class: "field" },
          h("span", { class: "label" }, t("settings.language")),
          segmented({
            options: languages.map((value) => ({ value, label: LANGUAGE_NAMES[value] })),
            value: getLanguage(),
            label: t("settings.language"),
            onChange: (language) => {
              updateSettings({ language });
              setLanguage(language);
              // Alle Ansichten mit der neuen Sprache neu aufbauen
              setState({ languageChanged: Date.now() });
            },
          }),
        ),
        h(
          "div",
          { class: "field" },
          h("span", { class: "label" }, t("settings.theme")),
          segmented({
            options: [
              { value: "light", label: t("settings.themeLight"), icon: "sun" },
              { value: "dark", label: t("settings.themeDark"), icon: "moon" },
            ],
            value: getTheme(),
            label: t("settings.theme"),
            onChange: (theme) => {
              setTheme(theme);
              render();
            },
          }),
        ),
      ),
      runtimeSection(),
      paths
        ? section(
            t("settings.folders"),
            "folder",
            facts([
              [t("settings.dataFolder"), displayPath(paths.data, getState().runtime?.home_dir)],
              [t("settings.logFolder"), displayPath(paths.logs, getState().runtime?.home_dir)],
            ]),
            h(
              "div",
              { class: "cluster" },
              h("button", { class: "btn btn--ghost", type: "button", onClick: () => openFolder(paths.data) }, icon("folder-open", "icon--sm"), t("settings.openData")),
              h("button", { class: "btn btn--ghost", type: "button", onClick: () => openFolder(paths.logs) }, icon("file-text", "icon--sm"), t("settings.openLogs")),
            ),
          )
        : null,
      getState().engine.running ? section(t("settings.models"), "database", modelBrowser) : null,
      paths ? licensesSection(paths) : null,
    );
  };

  render();

  // Nur neu zeichnen, wenn sich Laufzeit oder Engine ändern. Fortschritts-
  // meldungen dürfen das Filterfeld der Modellliste nicht zurücksetzen.
  let lastRuntime = getState().runtime;
  let lastEngine = getState().engine;
  return {
    element,
    update: (state) => {
      if (state.runtime === lastRuntime && state.engine === lastEngine) return;
      lastRuntime = state.runtime;
      lastEngine = state.engine;
      render();
    },
    destroy: () => {},
  };
}
