// Liest WAV-Dateien (PCM 16/24/32 Bit oder Float 32 Bit) direkt in einen AudioBuffer.
//
// decodeAudioData hängt unter WebKitGTK von GStreamer ab und kann ohne passende
// Plugins weder liefern noch scheitern. Die Spuren der Engine sind immer WAV,
// also lesen wir sie selbst; das ist zudem schneller als der Umweg über den Decoder.

const FORMAT_PCM = 1;
const FORMAT_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;

function readTag(view, offset) {
  return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
}

/** Liest Kopf und Lage der Daten aus einer WAV-Datei */
export function parseWavHeader(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (readTag(view, 0) !== "RIFF" || readTag(view, 8) !== "WAVE") {
    throw new Error("Keine WAV-Datei");
  }

  let format = null;
  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const tag = readTag(view, offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (tag === "fmt ") {
      let code = view.getUint16(body, true);
      if (code === FORMAT_EXTENSIBLE && size >= 26) code = view.getUint16(body + 24, true);
      format = {
        code,
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      };
    } else if (tag === "data") {
      if (!format) throw new Error("WAV ohne fmt-Abschnitt");
      // Manche Schreiber tragen eine zu große Länge ein; auf die Datei begrenzen
      const length = Math.min(size, view.byteLength - body);
      return { ...format, dataOffset: body, dataLength: length };
    }
    // Abschnitte sind auf gerade Längen aufgefüllt
    offset = body + size + (size % 2);
  }
  throw new Error("WAV ohne Daten");
}

/** Wandelt die Proben einer WAV-Datei in getrennte Float32-Kanäle */
export function decodeWavChannels(arrayBuffer) {
  const header = parseWavHeader(arrayBuffer);
  const { code, channels, bitsPerSample, dataOffset, dataLength } = header;
  const bytesPerSample = bitsPerSample / 8;
  const frames = Math.floor(dataLength / (bytesPerSample * channels));
  const view = new DataView(arrayBuffer, dataOffset, frames * bytesPerSample * channels);
  const output = Array.from({ length: channels }, () => new Float32Array(frames));

  const read = sampleReader(code, bitsPerSample, view);
  let position = 0;
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      output[channel][frame] = read(position);
      position += bytesPerSample;
    }
  }
  return { ...header, frames, data: output };
}

function sampleReader(code, bits, view) {
  if (code === FORMAT_FLOAT && bits === 32) return (at) => view.getFloat32(at, true);
  if (code !== FORMAT_PCM) throw new Error(`WAV-Format ${code} wird nicht unterstützt`);
  if (bits === 16) return (at) => view.getInt16(at, true) / 32768;
  if (bits === 24) {
    return (at) => {
      // 24 Bit als drei Bytes, Vorzeichen über Verschieben ins höchste Byte
      const value = (view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getUint8(at + 2) << 16)) << 8;
      return (value >> 8) / 8388608;
    };
  }
  if (bits === 32) return (at) => view.getInt32(at, true) / 2147483648;
  throw new Error(`${bits} Bit werden nicht unterstützt`);
}

/** Erzeugt einen AudioBuffer für den angegebenen AudioContext */
export function wavToAudioBuffer(context, arrayBuffer) {
  const { channels, frames, sampleRate, data } = decodeWavChannels(arrayBuffer);
  const buffer = context.createBuffer(channels, Math.max(1, frames), sampleRate);
  data.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
  return buffer;
}
