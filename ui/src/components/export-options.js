// Auswahl von Format, Bittiefe und MP3-Bitrate. Wird beim automatischen
// Speichern und im Player verwendet und schreibt direkt in die Einstellungen.

import { h, mount } from "../util/dom.js";
import { t } from "../i18n/index.js";
import { getSettings, updateSettings } from "../state/settings.js";
import { segmented } from "./segmented.js";

const FORMATS = [
  { value: "wav", label: "WAV" },
  { value: "flac", label: "FLAC" },
  { value: "mp3", label: "MP3" },
];
const BIT_DEPTHS = [
  { value: 16, label: "16 Bit" },
  { value: 24, label: "24 Bit" },
];
const BITRATES = [192, 256, 320].map((value) => ({ value, label: `${value} kbit/s` }));

export function exportOptions() {
  const container = h("div", { class: "export-options" });

  const render = () => {
    const settings = getSettings();
    const lossless = settings.format !== "mp3";
    mount(container, 
      h(
        "div",
        { class: "field" },
        h("span", { class: "label" }, t("export.format")),
        segmented({
          options: FORMATS,
          value: settings.format,
          label: t("export.format"),
          small: true,
          onChange: (format) => {
            updateSettings({ format });
            render();
          },
        }),
      ),
      h(
        "div",
        { class: "field" },
        h("span", { class: "label" }, lossless ? t("export.bitDepth") : t("export.bitrate")),
        segmented({
          options: lossless ? BIT_DEPTHS : BITRATES,
          value: lossless ? settings.bitDepth : settings.mp3Bitrate,
          label: lossless ? t("export.bitDepth") : t("export.bitrate"),
          small: true,
          onChange: (value) => {
            updateSettings(lossless ? { bitDepth: value } : { mp3Bitrate: value });
            render();
          },
        }),
      ),
    );
  };

  render();
  return container;
}
