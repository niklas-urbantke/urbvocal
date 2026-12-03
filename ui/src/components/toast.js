// Kurze Meldungen unten rechts, verschwinden nach einigen Sekunden von selbst.

import { h } from "../util/dom.js";
import { icon } from "../util/icon.js";

const ICONS = { success: "check-circle", danger: "alert-circle", warning: "alert-triangle", info: "info" };
let stack = null;

function ensureStack() {
  if (!stack) {
    stack = h("div", { class: "toast-stack", role: "status", "aria-live": "polite" });
    document.body.append(stack);
  }
  return stack;
}

export function showToast(message, tone = "info", timeout = 5000) {
  const close = () => element.remove();
  const element = h(
    "div",
    { class: ["toast", tone !== "info" && `toast--${tone}`] },
    icon(ICONS[tone] || "info", "icon--sm"),
    h("span", { class: "toast__text" }, message),
    h("button", { class: "toast__close", type: "button", "aria-label": "×", onClick: close }, icon("x", "icon--xs")),
  );
  ensureStack().append(element);
  if (timeout) setTimeout(close, timeout);
}
