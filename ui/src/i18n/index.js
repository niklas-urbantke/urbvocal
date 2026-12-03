// Übersetzung: t("setup.download", { size: 3 }) liefert den Text der aktiven Sprache.
// Fehlt ein Schlüssel, wird auf Deutsch und zuletzt auf den Schlüssel selbst zurückgegriffen.

import de from "./de.js";
import en from "./en.js";

const dictionaries = { de, en };
export const languages = ["de", "en"];

let active = "de";

export function detectLanguage() {
  const preferred = (navigator.language || "de").slice(0, 2).toLowerCase();
  return languages.includes(preferred) ? preferred : "en";
}

export function setLanguage(language) {
  active = languages.includes(language) ? language : "de";
  document.documentElement.lang = active;
}

export function getLanguage() {
  return active;
}

function lookup(dictionary, key) {
  return key.split(".").reduce((node, part) => (node == null ? undefined : node[part]), dictionary);
}

export function t(key, params = {}) {
  let value = lookup(dictionaries[active], key);
  if (value === undefined) value = lookup(dictionaries.de, key);
  if (value === undefined) return key;
  if (typeof value !== "string") return value;
  return value.replace(/\{(\w+)\}/g, (_, name) => (name in params ? String(params[name]) : `{${name}}`));
}

/** Anzeigename eines Stems, unbekannte Stems behalten ihren Namen */
export function stemLabel(stem) {
  const label = lookup(dictionaries[active], `stems.${stem}`);
  return typeof label === "string" ? label : stem.replace(/_/g, " ");
}
