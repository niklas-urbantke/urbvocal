// Mehrspur-Player auf Basis der Web Audio API.
//
// Jede Spur hat einen eigenen GainNode, alle laufen über einen gemeinsamen
// Master. Beim Abspielen werden pro Spur AudioBufferSourceNodes zum selben
// Zeitpunkt gestartet, dadurch bleiben die Spuren sampelgenau synchron.
// Quellknoten sind in Web Audio Einwegobjekte: Pause und Sprung erzeugen sie neu.

import { decodeStem } from "./decoder.js";

export class StemMixer {
  constructor() {
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.connect(this.context.destination);
    this.tracks = new Map(); // name -> { buffer, gain, volume, muted, solo, source }
    this.duration = 0;
    this.offset = 0; // Position in Sekunden, solange pausiert
    this.startedAt = 0; // context.currentTime beim letzten Start
    this.playing = false;
    this.listeners = new Set();
    this.frame = null;
  }

  /** Lädt die Spuren. loader(path) liefert einen ArrayBuffer. */
  async load(stems, loader, onProgress = () => {}) {
    let done = 0;
    await Promise.all(
      stems.map(async ({ name, path }) => {
        const data = await loader(path);
        // Einlesen und Wellenform im Worker; hier nur noch in den AudioBuffer kopieren
        const decoded = await decodeStem(data);
        const buffer = this.context.createBuffer(decoded.channels.length, Math.max(1, decoded.frames), decoded.sampleRate);
        decoded.channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
        const gain = this.context.createGain();
        gain.connect(this.master);
        this.tracks.set(name, { buffer, peaks: decoded.peaks, gain, volume: 1, muted: false, solo: false, source: null });
        this.duration = Math.max(this.duration, buffer.duration);
        onProgress(++done / stems.length);
      }),
    );
    this.applyGains();
  }

  get position() {
    if (!this.playing) return this.offset;
    return Math.min(this.duration, this.offset + this.context.currentTime - this.startedAt);
  }

  async play() {
    if (this.playing || this.tracks.size === 0) return;
    if (this.context.state === "suspended") await this.context.resume();
    if (this.offset >= this.duration) this.offset = 0;

    const when = this.context.currentTime + 0.05;
    for (const track of this.tracks.values()) {
      const source = this.context.createBufferSource();
      source.buffer = track.buffer;
      source.connect(track.gain);
      source.start(when, this.offset);
      track.source = source;
    }
    // Ende erkennen über die längste Spur
    const longest = [...this.tracks.values()].reduce((a, b) => (a.buffer.duration >= b.buffer.duration ? a : b));
    longest.source.onended = () => {
      if (this.playing && this.position >= this.duration - 0.1) {
        this.stopSources();
        this.playing = false;
        this.offset = this.duration;
        this.emit();
      }
    };

    this.startedAt = when;
    this.playing = true;
    this.tick();
    this.emit();
  }

  pause() {
    if (!this.playing) return;
    this.offset = this.position;
    this.stopSources();
    this.playing = false;
    this.emit();
  }

  toggle() {
    return this.playing ? this.pause() : this.play();
  }

  stop() {
    this.pause();
    this.offset = 0;
    this.emit();
  }

  seek(seconds) {
    const wasPlaying = this.playing;
    if (wasPlaying) {
      this.stopSources();
      this.playing = false;
    }
    this.offset = Math.max(0, Math.min(this.duration, seconds));
    if (wasPlaying) this.play();
    else this.emit();
  }

  setVolume(name, volume) {
    this.updateTrack(name, { volume });
  }

  setMuted(name, muted) {
    this.updateTrack(name, { muted });
  }

  setSolo(name, solo) {
    this.updateTrack(name, { solo });
  }

  reset() {
    for (const track of this.tracks.values()) Object.assign(track, { volume: 1, muted: false, solo: false });
    this.applyGains();
    this.emit();
  }

  trackState(name) {
    const track = this.tracks.get(name);
    return track ? { volume: track.volume, muted: track.muted, solo: track.solo } : null;
  }

  peaks(name) {
    return this.tracks.get(name)?.peaks ?? new Float32Array(0);
  }

  /** Tatsächlich wirksame Pegel, so wie sie auch für den Export gelten */
  effectiveGains() {
    const anySolo = [...this.tracks.values()].some((track) => track.solo);
    const gains = {};
    for (const [name, track] of this.tracks) {
      const audible = !track.muted && (!anySolo || track.solo);
      gains[name] = audible ? track.volume : 0;
    }
    return gains;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async dispose() {
    this.stopSources();
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.listeners.clear();
    this.tracks.clear();
    await this.context.close();
  }

  // Intern ------------------------------------------------------------------

  updateTrack(name, patch) {
    const track = this.tracks.get(name);
    if (!track) return;
    Object.assign(track, patch);
    this.applyGains();
    this.emit();
  }

  applyGains() {
    const gains = this.effectiveGains();
    const now = this.context.currentTime;
    for (const [name, track] of this.tracks) {
      // Kurze Rampe verhindert Knackser beim Umschalten
      track.gain.gain.setTargetAtTime(gains[name], now, 0.015);
    }
  }

  stopSources() {
    for (const track of this.tracks.values()) {
      if (!track.source) continue;
      track.source.onended = null;
      try {
        track.source.stop();
      } catch {
        // Quelle war noch nicht gestartet oder schon beendet
      }
      track.source.disconnect();
      track.source = null;
    }
  }

  tick() {
    cancelAnimationFrame(this.frame);
    const loop = () => {
      if (!this.playing) return;
      this.emit();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  emit() {
    for (const listener of this.listeners) listener(this);
  }
}
