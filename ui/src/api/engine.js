// Client für die Python-Engine.
//
// Anfragen gehen über den Rust-Befehl engine_send als JSON an die Engine.
// Antworten kommen als Ereignis "engine://message" zurück und werden über die
// id der wartenden Anfrage zugeordnet. Alles ohne id ist ein Ereignis der
// Engine (Fortschritt, Statuswechsel) und geht an die registrierten Hörer.

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

class EngineError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

class EngineClient {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.eventListeners = new Map();
    this.stateListeners = new Set();
    this.readyWaiters = [];
    this.ready = false;
    this.attached = false;
  }

  /** Einmalig die Tauri-Ereignisse abonnieren */
  async attach() {
    if (this.attached) return;
    this.attached = true;
    await listen("engine://message", (event) => this.handleMessage(event.payload));
    await listen("engine://state", (event) => this.handleState(event.payload));
  }

  async start() {
    await this.attach();
    if (await invoke("engine_running")) {
      this.ready = true;
      return;
    }
    const readyPromise = new Promise((resolve, reject) => this.readyWaiters.push({ resolve, reject }));
    await invoke("engine_start");
    await readyPromise;
  }

  stop() {
    return invoke("engine_stop");
  }

  request(method, params = {}) {
    const id = String(this.nextId++);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      invoke("engine_send", { message: { id, method, params } }).catch((error) => {
        this.pending.delete(id);
        reject(new EngineError(error?.code || "send_failed", error?.message || String(error)));
      });
    });
  }

  on(event, callback) {
    if (!this.eventListeners.has(event)) this.eventListeners.set(event, new Set());
    this.eventListeners.get(event).add(callback);
    return () => this.eventListeners.get(event)?.delete(callback);
  }

  onState(callback) {
    this.stateListeners.add(callback);
    return () => this.stateListeners.delete(callback);
  }

  handleMessage(message) {
    if (message.type === "response") {
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      this.pending.delete(message.id);
      if (message.ok) waiter.resolve(message.result);
      else waiter.reject(new EngineError(message.error?.code, message.error?.message));
      return;
    }
    if (message.type === "event") {
      if (message.event === "engine.ready") {
        this.ready = true;
        this.readyWaiters.splice(0).forEach((waiter) => waiter.resolve());
      }
      this.eventListeners.get(message.event)?.forEach((callback) => callback(message.data));
    }
  }

  handleState(payload) {
    if (!payload.running) {
      this.ready = false;
      const error = new EngineError("engine_stopped", payload.last_error || "Engine beendet");
      this.readyWaiters.splice(0).forEach((waiter) => waiter.reject(error));
      for (const waiter of this.pending.values()) waiter.reject(error);
      this.pending.clear();
    }
    this.stateListeners.forEach((callback) => callback(payload));
  }
}

export const engine = new EngineClient();

/** Lädt eine getrennte Spur als ArrayBuffer über das Asset-Protokoll */
export async function readStem(path) {
  const response = await fetch(convertFileSrc(path));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}
