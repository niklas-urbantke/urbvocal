// Web Worker: liest eine WAV-Spur und berechnet die Wellenform.
// Läuft abseits des Hauptthreads, damit die Oberfläche beim Öffnen großer
// Spuren bedienbar bleibt. Die Ergebnisse werden ohne Kopie übertragen.

import { computePeaks } from "./peaks.js";
import { decodeWavChannels } from "./wav.js";

self.onmessage = (event) => {
  const { buffer, buckets } = event.data;
  try {
    const { sampleRate, frames, data } = decodeWavChannels(buffer);
    const peaks = computePeaks(data, buckets);
    self.postMessage(
      { ok: true, sampleRate, frames, channels: data, peaks },
      [...data.map((channel) => channel.buffer), peaks.buffer],
    );
  } catch (error) {
    self.postMessage({ ok: false, message: error.message || String(error) });
  }
};
