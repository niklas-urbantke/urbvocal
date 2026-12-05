// Verdichtet Audiokanäle auf Spitzenwerte für die Wellenform.

/** channels: Float32Array je Kanal; liefert buckets Spitzenwerte zwischen 0 und 1 */
export function computePeaks(channels, buckets) {
  const length = channels[0]?.length ?? 0;
  const peaks = new Float32Array(buckets);
  if (!length) return peaks;
  const size = Math.max(1, Math.floor(length / buckets));
  for (let bucket = 0; bucket < buckets; bucket++) {
    const start = bucket * size;
    const end = Math.min(length, start + size);
    let max = 0;
    // Jede vierte Probe genügt für eine saubere Hüllkurve
    for (let i = start; i < end; i += 4) {
      for (const data of channels) {
        const value = Math.abs(data[i]);
        if (value > max) max = value;
      }
    }
    peaks[bucket] = Math.min(1, max);
  }
  return peaks;
}
