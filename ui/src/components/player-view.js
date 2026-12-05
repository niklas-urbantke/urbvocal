// Player für ein fertiges Ergebnis: alle Spuren mit Wellenform, Lautstärke,
// Stumm und Solo, dazu Transportleiste und Speichern von Mix oder Einzelspuren.

import { readStem } from "../api/engine.js";
import { pickDirectory, pickSaveFile, reveal } from "../api/system.js";
import { closePlayer, exportFile, exportStems } from "../app/controller.js";
import { StemMixer } from "../audio/mixer.js";
import { Waveform } from "../audio/waveform.js";
import { stemLabel, t } from "../i18n/index.js";
import { getSettings, updateSettings } from "../state/settings.js";
import { getState } from "../state/store.js";
import { withTimeout } from "../util/async.js";
import { h, mount } from "../util/dom.js";
import { baseName, dirName, formatTime } from "../util/format.js";
import { icon } from "../util/icon.js";
import { exportOptions } from "./export-options.js";
import { showToast } from "./toast.js";

const LOAD_TIMEOUT_MS = 60_000;
const STEM_ORDER = ["vocals", "instrumental", "drums", "bass", "guitar", "piano", "other"];

function sortStems(names) {
  const rank = (name) => (STEM_ORDER.includes(name) ? STEM_ORDER.indexOf(name) : STEM_ORDER.length);
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function createPlayerView() {
  const job = getState().jobs.find((candidate) => candidate.id === getState().openJobId);
  const element = h("section", { class: "player" });
  const mixer = new StemMixer();
  const waveforms = new Map();
  const trackControls = new Map();
  let busy = false;

  if (!job) {
    closePlayer();
    return { element, update: () => {}, destroy: () => mixer.dispose() };
  }

  const stems = sortStems(Object.keys(job.stems));
  const timeLabel = h("span", { class: "transport__time" }, "0:00 / 0:00");
  const playButton = h("button", { class: "btn btn--primary btn--icon transport__play", type: "button", disabled: true, onClick: () => mixer.toggle() });
  const seekBar = h("input", {
    class: "range transport__seek",
    type: "range",
    min: 0,
    max: 1000,
    value: 0,
    disabled: true,
    "aria-label": "Position",
    onInput: (event) => mixer.seek((event.target.value / 1000) * mixer.duration),
  });
  const tracksBox = h("div", { class: "tracks" }, h("div", { class: "tracks__loading" }, h("span", { class: "spinner" }), t("player.loading")));
  const exportBox = h("div", { class: "player__export card card--glass" });

  // Aktualisiert Transport und Wellenformen bei jeder Änderung im Mixer
  mixer.subscribe(() => {
    const position = mixer.position;
    const fraction = mixer.duration ? position / mixer.duration : 0;
    timeLabel.textContent = `${formatTime(position)} / ${formatTime(mixer.duration)}`;
    if (document.activeElement !== seekBar) seekBar.value = String(Math.round(fraction * 1000));
    mount(playButton, icon(mixer.playing ? "pause" : "play", "icon--sm"));
    playButton.setAttribute("aria-label", mixer.playing ? t("player.pause") : t("player.play"));
    for (const waveform of waveforms.values()) waveform.setProgress(fraction);
    for (const [name, controls] of trackControls) controls.sync(mixer.trackState(name));
  });

  const trackRow = (name) => {
    const waveform = new Waveform(mixer.peaks(name), `waveform--${name}`);
    waveform.element.addEventListener("click", (event) => mixer.seek(waveform.fractionAt(event.clientX) * mixer.duration));
    const volume = h("input", {
      class: "range track__volume",
      type: "range",
      min: 0,
      max: 100,
      value: 100,
      "aria-label": `${t("player.volume")} ${stemLabel(name)}`,
      onInput: (event) => mixer.setVolume(name, event.target.value / 100),
    });
    const volumeValue = h("span", { class: "track__volume-value" }, "100 %");
    const muteButton = h("button", { class: "btn btn--ghost btn--sm track__toggle", type: "button", onClick: () => mixer.setMuted(name, !mixer.trackState(name).muted) }, t("player.mute"));
    const soloButton = h("button", { class: "btn btn--ghost btn--sm track__toggle", type: "button", onClick: () => mixer.setSolo(name, !mixer.trackState(name).solo) }, t("player.solo"));
    // Nur diese eine Spur speichern, im gewählten Format
    const saveLabel = t("export.saveStem", { stem: stemLabel(name) });
    const saveButton = h(
      "button",
      {
        class: "btn btn--ghost btn--sm btn--icon track__save",
        type: "button",
        title: saveLabel,
        "aria-label": saveLabel,
        onClick: () =>
          runExport(
            () => chooseFile(saveLabel, stemLabel(name)),
            async (target) => [await exportFile(job.id, target, { stem: name })],
          ),
      },
      icon("download", "icon--sm"),
    );

    const row = h("div", { class: `track track--${name}` });
    trackControls.set(name, {
      sync: (state) => {
        if (!state) return;
        // Stumm oder durch Solo einer anderen Spur ausgeblendet: Spur abdunkeln
        row.classList.toggle("is-silent", mixer.effectiveGains()[name] === 0);
        volume.value = String(Math.round(state.volume * 100));
        volumeValue.textContent = `${Math.round(state.volume * 100)} %`;
        muteButton.classList.toggle("is-active", state.muted);
        soloButton.classList.toggle("is-active", state.solo);
        muteButton.setAttribute("aria-pressed", String(state.muted));
        soloButton.setAttribute("aria-pressed", String(state.solo));
      },
    });

    waveforms.set(name, waveform);
    return mount(
      row,
      h(
        "div",
        { class: "track__head" },
        h("span", { class: `track__name track__name--${name}` }, stemLabel(name)),
        h("div", { class: "track__buttons" }, muteButton, soloButton, saveButton),
        h("div", { class: "track__volume-row" }, icon("volume", "icon--xs"), volume, volumeValue),
      ),
      h("div", { class: "track__wave" }, waveform.element),
    );
  };

  // Mehrere Dateien: nur den Zielordner wählen
  const chooseFolder = async () => {
    const folder = await pickDirectory(t("export.chooseTarget"), getSettings().outputDir);
    if (folder) updateSettings({ outputDir: folder });
    return folder;
  };

  // Eine Datei: Speichern-Dialog mit vorgeschlagenem, änderbarem Namen
  const chooseFile = async (title, label) => {
    const settings = getSettings();
    const name = `${job.title} - ${label}.${settings.format}`;
    const separator = settings.outputDir.includes("\\") ? "\\" : "/";
    const suggestion = settings.outputDir ? `${settings.outputDir}${separator}${name}` : name;
    const target = await pickSaveFile(title, suggestion, settings.format);
    if (target) updateSettings({ outputDir: dirName(target) });
    return target;
  };

  const runExport = async (pickTarget, task) => {
    if (busy) return;
    const target = await pickTarget();
    if (!target) return;
    busy = true;
    renderExport();
    try {
      const files = await task(target);
      const message = files.length === 1 ? t("export.saved", { name: baseName(files[0]) }) : t("export.savedMany", { count: files.length });
      showToast(message, "success");
      if (files[0]) reveal(files[0]);
    } catch (error) {
      showToast(t("export.failed", { message: error.message }), "danger");
    } finally {
      busy = false;
      renderExport();
    }
  };

  const renderExport = () => {
    mount(exportBox, 
      h(
        "div",
        { class: "card__body stack" },
        h("h3", { class: "section-subtitle" }, icon("save", "icon--sm"), t("export.title")),
        exportOptions(),
        h(
          "div",
          { class: "cluster" },
          h(
            "button",
            {
              class: ["btn btn--primary", busy && "is-loading"],
              type: "button",
              disabled: busy,
              onClick: () =>
                runExport(
                  () => chooseFile(t("export.saveMix"), t("export.mixName")),
                  async (target) => [await exportFile(job.id, target, { gains: mixer.effectiveGains() })],
                ),
            },
            icon("download", "icon--sm"),
            t("export.saveMix"),
          ),
          h(
            "button",
            {
              class: ["btn btn--secondary", busy && "is-loading"],
              type: "button",
              disabled: busy,
              onClick: () => runExport(chooseFolder, (folder) => exportStems(job.id, stems, folder)),
            },
            icon("layout", "icon--sm"),
            t("export.saveStems"),
          ),
        ),
        busy ? h("p", { class: "help" }, t("export.saving")) : null,
      ),
    );
  };

  element.append(
    h(
      "div",
      { class: "player__head" },
      h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => closePlayer() }, icon("arrow-left", "icon--sm"), t("player.back")),
      h("h2", { class: "player__title", title: job.input_path }, job.title),
    ),
    h(
      "div",
      { class: "card card--glass player__main" },
      h(
        "div",
        { class: "card__body stack" },
        h(
          "div",
          { class: "transport" },
          playButton,
          h("button", { class: "btn btn--ghost btn--icon", type: "button", "aria-label": t("player.stop"), onClick: () => mixer.stop() }, icon("stop", "icon--sm")),
          seekBar,
          timeLabel,
          h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => mixer.reset() }, icon("refresh", "icon--sm"), t("player.resetMix")),
        ),
        tracksBox,
      ),
    ),
    exportBox,
  );
  renderExport();

  // Leertaste startet und stoppt, solange kein Eingabefeld den Fokus hat
  const onKey = (event) => {
    if (event.code !== "Space" || ["INPUT", "TEXTAREA", "BUTTON"].includes(document.activeElement?.tagName)) return;
    event.preventDefault();
    mixer.toggle();
  };
  document.addEventListener("keydown", onKey);

  // Spuren laden; hängt etwas (Dateizugriff, Audiogerät), lieber eine klare Meldung als ewiges Warten
  withTimeout(
    mixer.load(
      stems.map((name) => ({ name, path: job.stems[name] })),
      readStem,
    ),
    LOAD_TIMEOUT_MS,
    t("player.loadTimeout"),
  )
    .then(() => {
      mount(tracksBox, ...stems.map(trackRow));
      playButton.disabled = false;
      seekBar.disabled = false;
      mixer.emit();
    })
    .catch((error) => {
      mount(tracksBox, h("div", { class: "alert alert--danger" }, t("player.loadFailed"), " ", error.message || String(error)));
    });

  return {
    element,
    update: () => {},
    destroy: () => {
      document.removeEventListener("keydown", onKey);
      mixer.dispose();
    },
  };
}
