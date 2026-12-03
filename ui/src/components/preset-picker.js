// Auswahl der Voreinstellung als Kachelraster.

import { t } from "../i18n/index.js";
import { h } from "../util/dom.js";
import { icon } from "../util/icon.js";

const ICONS = {
  vocals_best: "mic",
  vocals_standard: "mic",
  vocals_fast: "zap",
  karaoke: "music",
  four_stems: "columns",
  six_stems: "grid",
  custom: "sliders",
};

export function presetPicker({ presets, value, customModel, onChange }) {
  const entries = presets.map((preset) => ({ ...preset, key: preset.id }));
  if (customModel) {
    entries.push({ id: `custom:${customModel}`, key: "custom", cost: 2, recommended: false, stems: [], models: [customModel] });
  }

  return h(
    "div",
    { class: "preset-grid", role: "radiogroup", "aria-label": t("separate.preset") },
    entries.map((preset) => {
      const selected = preset.id === value;
      return h(
        "button",
        {
          class: ["preset", selected && "is-selected"],
          type: "button",
          role: "radio",
          "aria-checked": selected ? "true" : "false",
          onClick: () => onChange(preset.id),
        },
        h(
          "span",
          { class: "preset__head" },
          icon(ICONS[preset.key] || "music", "icon--sm icon--accent"),
          h("span", { class: "preset__name" }, t(`presets.${preset.key}.name`)),
          preset.recommended ? h("span", { class: "badge badge--accent" }, t("presets.recommended")) : null,
        ),
        h("span", { class: "preset__description" }, preset.key === "custom" ? preset.models[0] : t(`presets.${preset.key}.description`)),
        h("span", { class: ["preset__cost", `preset__cost--${preset.cost}`] }, t("presets.cost")[preset.cost] || ""),
      );
    }),
  );
}
