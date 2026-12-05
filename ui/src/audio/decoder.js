// Dekodiert WAV-Spuren in einem eigenen Worker je Spur, damit mehrere Spuren
// parallel und ohne Einfrieren der Oberfläche geladen werden.

export const WAVEFORM_BUCKETS = 1600;

/** Liefert { sampleRate, frames, channels: Float32Array[], peaks: Float32Array } */
export function decodeStem(arrayBuffer) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./decode-worker.js", import.meta.url), { type: "module" });
    const finish = (callback, value) => {
      worker.terminate();
      callback(value);
    };
    worker.onmessage = ({ data }) => {
      if (data.ok) finish(resolve, data);
      else finish(reject, new Error(data.message));
    };
    worker.onerror = (event) => finish(reject, new Error(event.message || "Worker-Fehler"));
    // Den Puffer übergeben statt kopieren; danach gehört er dem Worker
    worker.postMessage({ buffer: arrayBuffer, buckets: WAVEFORM_BUCKETS }, [arrayBuffer]);
  });
}
