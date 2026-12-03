// Ablagefläche für Audiodateien mit Knöpfen für Datei- und Ordnerauswahl.
// Drag and Drop kommt bei Tauri als Fensterereignis mit echten Pfaden an.

import { getCurrentWebview } from "@tauri-apps/api/webview";
import { filterAudioPaths, pickAudioFiles, pickDirectory } from "../api/system.js";
import { t } from "../i18n/index.js";
import { h, mount } from "../util/dom.js";
import { baseName } from "../util/format.js";
import { icon } from "../util/icon.js";

export function createDropZone({ getFiles, onChange }) {
  const element = h("div", { class: "drop-zone" });
  let unlisten = null;

  getCurrentWebview()
    .onDragDropEvent((event) => {
      const { type } = event.payload;
      if (type === "enter" || type === "over") element.classList.add("is-dragging");
      if (type === "leave") element.classList.remove("is-dragging");
      if (type === "drop") {
        element.classList.remove("is-dragging");
        const paths = event.payload.paths || [];
        // Ordner haben keine Endung; die Engine sucht darin selbst nach Audiodateien
        const accepted = paths.filter((path) => filterAudioPaths([path]).length || !baseName(path).includes("."));
        if (accepted.length) onChange(mergeUnique(getFiles(), accepted));
      }
    })
    .then((off) => (unlisten = off));

  const chooseFiles = async () => {
    const files = await pickAudioFiles(t("separate.chooseFiles"));
    if (files.length) onChange(mergeUnique(getFiles(), files));
  };

  const chooseFolder = async () => {
    const folder = await pickDirectory(t("separate.chooseFolder"));
    if (folder) onChange(mergeUnique(getFiles(), [folder]));
  };

  const render = () => {
    const files = getFiles();
    mount(element, 
      h(
        "div",
        { class: "drop-zone__inner" },
        icon("upload", "icon--xl icon--duo icon--azure"),
        h("p", { class: "drop-zone__title" }, t("separate.dropTitle")),
        h("p", { class: "drop-zone__hint" }, t("separate.dropHint")),
        h(
          "div",
          { class: "cluster drop-zone__actions" },
          h("button", { class: "btn btn--secondary", type: "button", onClick: chooseFiles }, icon("file-plus", "icon--sm"), t("separate.chooseFiles")),
          h("button", { class: "btn btn--ghost", type: "button", onClick: chooseFolder }, icon("folder-open", "icon--sm"), t("separate.chooseFolder")),
        ),
      ),
      files.length
        ? h(
            "div",
            { class: "drop-zone__files" },
            h(
              "div",
              { class: "spread" },
              h("strong", {}, t("separate.selected", { count: files.length })),
              h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => onChange([]) }, icon("x", "icon--sm"), t("separate.clear")),
            ),
            h(
              "ul",
              { class: "file-chips" },
              files.map((file) =>
                h(
                  "li",
                  { class: "chip", title: file },
                  icon(baseName(file).includes(".") ? "music" : "folder", "icon--xs"),
                  h("span", { class: "chip__label" }, baseName(file)),
                  h(
                    "button",
                    {
                      class: "chip__remove",
                      type: "button",
                      "aria-label": t("jobs.remove"),
                      onClick: () => onChange(getFiles().filter((other) => other !== file)),
                    },
                    icon("x", "icon--xs"),
                  ),
                ),
              ),
            ),
          )
        : null,
    );
  };

  render();
  return { element, render, destroy: () => unlisten?.() };
}

function mergeUnique(existing, added) {
  return [...new Set([...existing, ...added])];
}
