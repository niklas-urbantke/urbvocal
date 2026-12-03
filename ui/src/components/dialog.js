// Bestätigungsdialog als Promise: await confirmDialog({...}) liefert true oder false.

import { h } from "../util/dom.js";
import { t } from "../i18n/index.js";

export function confirmDialog({ title, message, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    const finish = (result) => {
      backdrop.remove();
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };
    const onKey = (event) => {
      if (event.key === "Escape") finish(false);
    };

    const confirmButton = h(
      "button",
      { class: ["btn", danger ? "btn--danger" : "btn--primary"], type: "button", onClick: () => finish(true) },
      confirmLabel,
    );
    const backdrop = h(
      "div",
      { class: "modal__backdrop dialog-backdrop", onClick: (event) => event.target === backdrop && finish(false) },
      h(
        "div",
        { class: "modal glass glass--strong", role: "dialog", "aria-modal": "true" },
        h("h3", { class: "modal__title" }, title),
        h("p", { class: "dialog__text" }, message),
        h(
          "div",
          { class: "modal__actions" },
          h("button", { class: "btn btn--ghost", type: "button", onClick: () => finish(false) }, t("common.no")),
          confirmButton,
        ),
      ),
    );
    document.addEventListener("keydown", onKey);
    document.body.append(backdrop);
    confirmButton.focus();
  });
}
