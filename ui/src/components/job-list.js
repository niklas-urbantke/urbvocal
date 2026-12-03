// Liste aller Aufträge mit Fortschritt und Aktionen.

import { reveal } from "../api/system.js";
import { cancelJob, deleteJob, openJob } from "../app/controller.js";
import { getLanguage, t } from "../i18n/index.js";
import { h } from "../util/dom.js";
import { formatDate, formatPercent } from "../util/format.js";
import { icon } from "../util/icon.js";

const STATE_BADGES = {
  queued: "badge--slate",
  running: "badge--azure",
  done: "badge--success",
  failed: "badge--danger",
  cancelled: "badge--warning",
};

function presetName(presetId) {
  const key = presetId.startsWith("custom:") ? "custom" : presetId;
  return t(`presets.${key}.name`);
}

function progressText(progress) {
  if (!progress) return t("jobs.states.running");
  const phase = t(`jobs.phases.${progress.phase}`, { pass: progress.pass });
  return progress.phase === "export" ? phase : `${phase}, ${formatPercent(progress.fraction)}`;
}

function jobActions(job) {
  const buttons = [];
  if (job.state === "done") {
    buttons.push(h("button", { class: "btn btn--primary btn--sm", type: "button", onClick: () => openJob(job.id) }, icon("play", "icon--sm"), t("jobs.open")));
  }
  if (job.exported?.length) {
    buttons.push(
      h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => reveal(job.exported[0]) }, icon("folder-open", "icon--sm"), t("jobs.reveal")),
    );
  }
  if (job.state === "queued" || job.state === "running") {
    buttons.push(h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => cancelJob(job.id) }, icon("stop", "icon--sm"), t("jobs.cancel")));
  } else {
    buttons.push(
      h(
        "button",
        { class: "btn btn--ghost btn--sm btn--icon", type: "button", title: t("jobs.remove"), "aria-label": t("jobs.remove"), onClick: () => deleteJob(job.id) },
        icon("trash", "icon--sm"),
      ),
    );
  }
  return h("div", { class: "job__actions cluster" }, buttons);
}

function jobRow(job, progress) {
  const running = job.state === "running";
  return h(
    "li",
    { class: ["job", `job--${job.state}`] },
    h(
      "div",
      { class: "job__main" },
      h(
        "div",
        { class: "job__title-row" },
        h("span", { class: "job__title", title: job.input_path }, job.title),
        h("span", { class: ["badge", STATE_BADGES[job.state]] }, t(`jobs.states.${job.state}`)),
      ),
      h(
        "div",
        { class: "job__meta" },
        h("span", {}, presetName(job.preset_id)),
        h("span", {}, formatDate(job.created_at, getLanguage())),
        job.state === "failed" && job.error ? h("span", { class: "job__error" }, job.error) : null,
      ),
      running
        ? h(
            "div",
            { class: "job__progress" },
            h("progress", {
              class: "progress-native",
              max: 1,
              value: progress?.phase === "separate" || progress?.phase === "download" ? progress.fraction : undefined,
            }),
            h("span", { class: "job__progress-text" }, progressText(progress)),
          )
        : null,
    ),
    jobActions(job),
  );
}

export function jobList({ jobs, progress }) {
  if (!jobs.length) {
    return h(
      "div",
      { class: "empty" },
      h("span", { class: "empty__icon" }, icon("music", "icon--xl icon--duo icon--indigo")),
      h("p", { class: "empty__title" }, t("jobs.empty")),
    );
  }
  return h("ul", { class: "job-list" }, jobs.map((job) => jobRow(job, progress[job.id])));
}
