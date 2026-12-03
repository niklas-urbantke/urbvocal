// Liste aller Modelle von audio-separator mit Filter, für den Expertenmodus.

import { listModels } from "../app/controller.js";
import { t } from "../i18n/index.js";
import { getSettings, updateSettings } from "../state/settings.js";
import { h, mount } from "../util/dom.js";
import { icon } from "../util/icon.js";
import { showToast } from "./toast.js";

const VISIBLE_LIMIT = 150;

export function createModelBrowser() {
  const element = h("div", { class: "model-browser stack" });
  let models = null;
  let loading = false;
  let filter = "";

  const load = async () => {
    loading = true;
    render();
    try {
      models = await listModels();
    } catch (error) {
      showToast(t("errors.generic", { message: error.message }), "danger");
    } finally {
      loading = false;
      render();
    }
  };

  const choose = (filename) => {
    updateSettings({ customModel: filename, preset: `custom:${filename}` });
    render();
  };

  const list = () => {
    const needle = filter.trim().toLowerCase();
    const matches = models.filter(
      (model) => !needle || model.name.toLowerCase().includes(needle) || model.filename.toLowerCase().includes(needle),
    );
    const selected = getSettings().customModel;
    return h(
      "ul",
      { class: "model-list" },
      matches.slice(0, VISIBLE_LIMIT).map((model) =>
        h(
          "li",
          { class: ["model", model.filename === selected && "is-selected"] },
          h(
            "div",
            { class: "model__text" },
            h("span", { class: "model__name" }, model.name),
            h("span", { class: "model__meta" }, `${model.type} · ${model.stems.join(", ")}`),
          ),
          model.filename === selected
            ? h("span", { class: "badge badge--success" }, t("settings.selectedModel"))
            : h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => choose(model.filename) }, t("settings.useModel")),
        ),
      ),
    );
  };

  const render = () => {
    mount(element, 
      h("p", { class: "help" }, t("settings.modelsHint")),
      models
        ? h(
            "div",
            { class: "field__group" },
            h("span", { class: "field__icon" }, icon("search", "icon--sm")),
            h("input", {
              class: "input",
              type: "search",
              placeholder: t("settings.filter"),
              value: filter,
              onInput: (event) => {
                filter = event.target.value;
                mount(listHolder, list());
              },
            }),
          )
        : h(
            "button",
            { class: ["btn btn--secondary", loading && "is-loading"], type: "button", disabled: loading, onClick: load },
            icon("database", "icon--sm"),
            t("settings.loadModels"),
          ),
      models ? listHolder : null,
    );
    if (models) mount(listHolder, list());
  };

  const listHolder = h("div", { class: "model-list-holder" });
  render();
  return element;
}
