// Zeichnet die Wellenform einer Spur auf ein Canvas.
//
// Farben kommen aus CSS: die Klasse am Canvas setzt --wave-color und
// --wave-played. So bleiben alle Farben in den Stylesheets und folgen dem Theme.

/** Verdichtet einen AudioBuffer auf Spitzenwerte pro Bildspalte */
export function computePeaks(buffer, buckets) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const length = channels[0].length;
  const size = Math.max(1, Math.floor(length / buckets));
  const peaks = new Float32Array(buckets);
  for (let bucket = 0; bucket < buckets; bucket++) {
    const start = bucket * size;
    const end = Math.min(length, start + size);
    let max = 0;
    // Bei langen Titeln reicht jede vierte Probe für eine saubere Hüllkurve
    for (let i = start; i < end; i += 4) {
      for (const data of channels) {
        const value = Math.abs(data[i]);
        if (value > max) max = value;
      }
    }
    peaks[bucket] = max;
  }
  return peaks;
}

export class Waveform {
  constructor(canvas, buffer) {
    this.canvas = canvas;
    this.buffer = buffer;
    this.progress = 0;
    this.peaks = null;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
  }

  resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (width === this.canvas.width && height === this.canvas.height && this.peaks) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.peaks = computePeaks(this.buffer, Math.max(1, Math.floor(width / (2 * ratio))));
    this.draw();
  }

  setProgress(fraction) {
    const next = Math.max(0, Math.min(1, fraction));
    if (Math.abs(next - this.progress) < 0.0005) return;
    this.progress = next;
    this.draw();
  }

  draw() {
    if (!this.peaks) return;
    const context = this.canvas.getContext("2d");
    const { width, height } = this.canvas;
    const styles = getComputedStyle(this.canvas);
    const color = styles.getPropertyValue("--wave-color").trim() || "gray";
    const played = styles.getPropertyValue("--wave-played").trim() || color;
    const ratio = window.devicePixelRatio || 1;
    const bar = 2 * ratio;
    const middle = height / 2;
    const playedX = this.progress * width;

    context.clearRect(0, 0, width, height);
    for (let i = 0; i < this.peaks.length; i++) {
      const x = i * bar;
      const amplitude = Math.max(ratio, this.peaks[i] * (height * 0.92));
      context.fillStyle = x < playedX ? played : color;
      context.fillRect(x, middle - amplitude / 2, Math.max(1, bar - ratio), amplitude);
    }
  }

  dispose() {
    this.observer.disconnect();
  }
}
