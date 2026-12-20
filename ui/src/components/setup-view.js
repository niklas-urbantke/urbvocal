// Einrichtung der KI-Laufzeit beim ersten Start (oder nach einem Update).
//
// Zeigt die erkannte Hardware, lässt die PyTorch-Variante wählen und begleitet
// die Installation mit Schritten und dem Protokoll von uv.

import { runtimeApi } from "../api/runtime.js";
import { refreshRuntime, startEngine } from "../app/controller.js";
import { getLanguage, t } from "../i18n/index.js";
import { getState, setState } from "../state/store.js";
import { h, mount } from "../util/dom.js";
import { displayPath, formatNumber } from "../util/format.js";
import { icon } from "../util/icon.js";

const STEP_KEYS_FULL = ["python", "venv", "torch", "engine", "verify"];
const STEP_KEYS_UPDATE = ["engine", "verify"];
const LOG_LIMIT = 400;

export function createSetupView() {
  const runtime = getState().runtime;
  const outdated = runtime?.state === "outdated";
  const local = {
    variant: runtime?.variant || runtime?.hardware?.recommended || "cpu",
    phase: runtime?.installing ? "running" : "idle", // idle | running | done | failed | cancelled
    step: 0,
    total: outdated ? STEP_KEYS_UPDATE.length : STEP_KEYS_FULL.length,
    stepKey: null,
    error: null,
    log: [],
    showLog: false,
    sizes: {},
  };

  const element = h("section", { class: "setup" });
  const logBox = h("pre", { class: "setup__log", "aria-live": "off" });
  const unlisten = [];

  const appendLog = (line) => {
    local.log.push(line);
    if (local.log.length > LOG_LIMIT) local.log.splice(0, local.log.length - LOG_LIMIT);
    logBox.textContent = local.log.join("\n");
    logBox.scrollTop = logBox.scrollHeight;
  };

  runtimeApi.onLog(appendLog).then((off) => unlisten.push(off));
  runtimeApi
    .onProgress(({ step, total, key }) => {
      Object.assign(local, { step, total, stepKey: key, phase: "running" });
      render();
    })
    .then((off) => unlisten.push(off));
  runtimeApi
    .onFinished(async ({ ok, cancelled, error }) => {
      local.phase = ok ? "done" : cancelled ? "cancelled" : "failed";
      local.error = error;
      render();
      if (ok) {
        await refreshRuntime();
        setState({ forceSetup: false });
        await startEngine();
      }
    })
    .then((off) => unlisten.push(off));

  // Downloadgrößen für die Anzeige vorab holen
  for (const variant of runtime?.hardware?.available || []) {
    runtimeApi.variantSize(variant).then((size) => {
      local.sizes[variant] = size;
      if (local.phase === "idle") render();
    });
  }

  const install = async () => {
    Object.assign(local, { phase: "running", step: 0, error: null, log: [] });
    logBox.textContent = "";
    render();
    try {
      await runtimeApi.install(local.variant);
    } catch (error) {
      Object.assign(local, { phase: "failed", error: error.message });
      render();
    }
  };

  const variantList = () => {
    const hardware = getState().runtime.hardware;
    return h(
      "div",
      { class: "variant-list", role: "radiogroup", "aria-label": t("setup.variant") },
      hardware.available.map((variant) =>
        h(
          "label",
          { class: ["variant", local.variant === variant && "is-selected"] },
          h("input", {
            type: "radio",
            name: "variant",
            value: variant,
            checked: local.variant === variant,
            onChange: () => {
              local.variant = variant;
              render();
            },
          }),
          h(
            "span",
            { class: "variant__text" },
            h("span", { class: "variant__name" }, t(`variants.${variant}`)),
            local.sizes[variant] ? h("span", { class: "variant__size" }, t("setup.download", { size: formatNumber(local.sizes[variant], getLanguage()) })) : null,
          ),
          variant === hardware.recommended ? h("span", { class: "badge badge--accent" }, t("setup.recommended")) : null,
        ),
      ),
    );
  };

  const stepper = () => {
    const keys = local.total === STEP_KEYS_UPDATE.length ? STEP_KEYS_UPDATE : STEP_KEYS_FULL;
    return h(
      "ol",
      { class: "setup__steps" },
      keys.map((key, index) => {
        const number = index + 1;
        const state = number < local.step || local.phase === "done" ? "done" : number === local.step ? "current" : "todo";
        return h(
          "li",
          { class: ["setup__step", `setup__step--${state}`] },
          icon(state === "done" ? "check-circle" : state === "current" ? "loader" : "circle", "icon--sm"),
          h("span", {}, t(`setup.steps.${key}`)),
        );
      }),
    );
  };

  const statusLine = () => {
    if (local.phase === "done") return h("div", { class: "alert alert--success" }, t("setup.done"));
    if (local.phase === "cancelled") return h("div", { class: "alert alert--warning" }, t("setup.cancelled"));
    if (local.phase === "failed")
      return h("div", { class: "alert alert--danger" }, h("strong", {}, t("setup.failed")), h("p", {}, local.error || ""));
    return null;
  };

  const actions = () => {
    if (local.phase === "running") {
      return h("button", { class: "btn btn--ghost", type: "button", onClick: () => runtimeApi.cancel() }, t("setup.cancel"));
    }
    if (local.phase === "done") return null;
    const label = local.phase === "idle" ? (outdated ? t("setup.update") : t("setup.start")) : t("setup.retry");
    // Aus den Einstellungen heraus geöffnet und Laufzeit vorhanden: Rückweg anbieten
    const canGoBack = getState().forceSetup && getState().runtime?.state === "ready";
    return [
      canGoBack
        ? h("button", { class: "btn btn--ghost", type: "button", onClick: () => setState({ forceSetup: false }) }, icon("arrow-left", "icon--sm"), t("common.back"))
        : null,
      h("button", { class: "btn btn--primary btn--lg", type: "button", onClick: install }, icon("download", "icon--sm"), label),
    ];
  };

  const render = () => {
    const state = getState().runtime;
    const hardware = state.hardware;
    const running = local.phase === "running";
    mount(element, 
      h(
        "div",
        { class: "card card--glass setup__card" },
        h(
          "div",
          { class: "card__body setup__body" },
          h("div", { class: "setup__head" }, icon("cpu", "icon--xl icon--duo icon--indigo"), h("h2", {}, t("setup.title"))),
          h("p", { class: "setup__intro" }, outdated ? t("setup.outdatedIntro") : t("setup.intro")),
          h(
            "dl",
            { class: "setup__facts" },
            h("dt", {}, t("setup.detected")),
            h("dd", {}, hardware.gpu_name || t("setup.noGpu"), ` (${hardware.os}, ${hardware.arch})`),
            h("dt", {}, t("setup.location")),
            h("dd", { class: "setup__path", title: state.runtime_dir }, displayPath(state.runtime_dir, state.home_dir)),
          ),
          !running && local.phase !== "done" && (!outdated || getState().forceSetup) ? variantList() : null,
          local.phase !== "idle" ? stepper() : null,
          statusLine(),
          h("div", { class: "setup__actions" }, actions()),
          local.log.length
            ? h(
                "button",
                {
                  class: "btn btn--ghost btn--sm",
                  type: "button",
                  onClick: () => {
                    local.showLog = !local.showLog;
                    render();
                  },
                },
                icon("terminal", "icon--sm"),
                local.showLog ? t("setup.hideLog") : t("setup.showLog"),
              )
            : null,
          local.showLog ? logBox : null,
        ),
      ),
    );
  };

  render();
  return {
    element,
    update: () => {},
    destroy: () => unlisten.forEach((off) => off()),
  };
}
