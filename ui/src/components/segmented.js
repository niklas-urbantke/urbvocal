// Umschalter aus mehreren Knöpfen (Format, Sprache, Ansicht).

import { h } from "../util/dom.js";
import { icon } from "../util/icon.js";

/**
 * options: [{ value, label, icon? }]
 * Liefert das Element; onChange bekommt den neuen Wert.
 */
export function segmented({ options, value, onChange, label, small = false }) {
  const group = h("div", { class: ["segmented", small && "segmented--small"], role: "group", "aria-label": label });
  for (const option of options) {
    const selected = option.value === value;
    group.append(
      h(
        "button",
        {
          class: ["segmented__item", selected && "is-selected"],
          type: "button",
          "aria-pressed": selected ? "true" : "false",
          onClick: () => onChange(option.value),
        },
        option.icon ? icon(option.icon, "icon--sm") : null,
        option.label,
      ),
    );
  }
  return group;
}
