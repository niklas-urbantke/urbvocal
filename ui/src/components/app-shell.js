// Rahmen der App: Kopfzeile mit Navigation und Gerätehinweis, darunter die
// aktive Ansicht. Welche Ansicht aktiv ist, entscheidet allein der Store.

import { showView } from "../app/controller.js";
import { t } from "../i18n/index.js";
import { getState, subscribe } from "../state/store.js";
import { h, mount } from "../util/dom.js";
import { icon } from "../util/icon.js";
import { createPlayerView } from "./player-view.js";
import { createSeparateView } from "./separate-view.js";
import { createSettingsView } from "./settings-view.js";
import { createSetupView } from "./setup-view.js";
import { segmented } from "./segmented.js";

function activeViewKey(state) {
  if (!state.runtime) return "loading";
  if (state.runtime.state !== "ready" || state.forceSetup) return "setup";
  if (state.view === "player" && state.openJobId) return `player:${state.openJobId}`;
  return state.view === "settings" ? "settings" : "separate";
}

function createView(key) {
  if (key === "setup") return createSetupView();
  if (key.startsWith("player:")) return createPlayerView();
  if (key === "settings") return createSettingsView();
  if (key === "separate") return createSeparateView();
  return { element: h("div", { class: "app__loading" }, h("span", { class: "spinner" })), update: () => {}, destroy: () => {} };
}

function deviceBadge(state) {
  const engine = state.engine;
  if (engine.starting) return h("span", { class: "badge badge--slate" }, h("span", { class: "spinner spinner--inline" }), t("device.starting"));
  if (!engine.running) return state.runtime?.state === "ready" ? h("span", { class: "badge badge--warning" }, t("device.stopped")) : null;
  if (!engine.device) return null;
  const gpu = engine.device.kind === "gpu";
  return h(
    "span",
    { class: ["badge", gpu ? "badge--success" : "badge--warning"], title: `${engine.device.name} (${engine.device.backend})` },
    icon(gpu ? "zap" : "cpu", "icon--xs"),
    `${gpu ? t("device.gpu") : t("device.cpu")}: ${engine.device.name}`,
  );
}

export function createAppShell(root) {
  const header = h("header", { class: "app__header glass" });
  const main = h("main", { class: "app__main" });
  mount(root, header, main);

  let current = { key: null, language: null, view: null };

  const renderHeader = (state) => {
    const navValue = state.view === "settings" ? "settings" : "separate";
    const setupMode = activeViewKey(state) === "setup";
    mount(
      header,
      h(
        "div",
        { class: "app__brand" },
        h("span", { class: "app__logo" }, icon("urbvocal-logo", "icon--lg")),
        h("span", { class: "app__name" }, "urbvocal"),
        h("span", { class: "app__tagline" }, t("app.tagline")),
      ),
      setupMode
        ? h("span")
        : segmented({
            options: [
              { value: "separate", label: t("nav.separate"), icon: "music" },
              { value: "settings", label: t("nav.settings"), icon: "settings" },
            ],
            value: navValue,
            label: "Navigation",
            onChange: showView,
          }),
      h("div", { class: "app__status" }, deviceBadge(state)),
    );
  };

  const render = (state) => {
    renderHeader(state);
    const key = activeViewKey(state);
    if (key !== current.key || state.languageChanged !== current.language) {
      current.view?.destroy();
      current = { key, language: state.languageChanged, view: createView(key) };
      mount(main, current.view.element);
    } else {
      current.view.update(state);
    }
  };

  subscribe(render);
  render(getState());
}
