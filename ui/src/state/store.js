// Zentraler Zustand der Oberfläche. Komponenten abonnieren Änderungen und
// zeichnen sich danach neu. Bewusst schlicht: ein Objekt, ein set, ein subscribe.

const listeners = new Set();

const state = {
  view: "separate", // separate | player | settings
  runtime: null, // Ergebnis von runtime_status
  engine: { running: false, starting: false, device: null, lastError: null },
  presets: [],
  defaultPreset: "vocals_best",
  jobs: [], // neueste zuerst
  progress: {}, // job-id -> { pass, fraction, phase }
  openJobId: null,
};

export function getState() {
  return state;
}

export function setState(patch) {
  Object.assign(state, typeof patch === "function" ? patch(state) : patch);
  for (const listener of listeners) listener(state);
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Fügt einen Auftrag ein oder ersetzt ihn, die Reihenfolge bleibt neueste zuerst */
export function upsertJob(job) {
  const jobs = state.jobs.filter((existing) => existing.id !== job.id);
  jobs.push(job);
  jobs.sort((a, b) => b.created_at - a.created_at);
  const progress = { ...state.progress };
  if (job.state !== "running") delete progress[job.id];
  setState({ jobs, progress });
}

export function removeJob(id) {
  const progress = { ...state.progress };
  delete progress[id];
  setState({
    jobs: state.jobs.filter((job) => job.id !== id),
    progress,
    openJobId: state.openJobId === id ? null : state.openJobId,
    view: state.openJobId === id ? "separate" : state.view,
  });
}
