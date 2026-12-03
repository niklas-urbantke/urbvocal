// Kleine Helfer zum Aufbau von DOM-Knoten ohne Framework.
// Stile werden ausschließlich über Klassen gesetzt, nie über style-Attribute.

/**
 * Erzeugt ein Element.
 * h("button", { class: "btn", onClick: fn, disabled: true }, "Text", child)
 */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") {
      element.className = Array.isArray(value) ? value.filter(Boolean).join(" ") : value;
    } else if (key === "dataset") {
      Object.assign(element.dataset, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in element && typeof value !== "string") {
      element[key] = value;
    } else {
      element.setAttribute(key, value === true ? "" : String(value));
    }
  }
  append(element, children);
  return element;
}

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

/** Ersetzt den Inhalt eines Elements */
export function mount(parent, ...children) {
  parent.replaceChildren();
  return append(parent, children);
}

/** Setzt oder entfernt eine Klasse abhängig von einer Bedingung */
export function toggleClass(element, name, enabled) {
  element.classList.toggle(name, Boolean(enabled));
}
