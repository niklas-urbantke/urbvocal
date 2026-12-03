// Aufrufe zur Einrichtung der KI-Laufzeit (Rust: commands/runtime.rs).

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const runtimeApi = {
  status: () => invoke("runtime_status"),
  variantSize: (variant) => invoke("runtime_variant_size", { variant }),
  install: (variant) => invoke("runtime_install", { variant }),
  cancel: () => invoke("runtime_cancel"),
  remove: () => invoke("runtime_remove"),
  paths: () => invoke("app_paths"),

  onProgress: (callback) => listen("runtime://progress", (event) => callback(event.payload)),
  onLog: (callback) => listen("runtime://log", (event) => callback(event.payload)),
  onFinished: (callback) => listen("runtime://finished", (event) => callback(event.payload)),
};
