// Wellenform einer Spur als SVG.
//
// SVG statt Canvas: Das Canvas des AppImage-WebKit zeichnete teils gar nicht,
// SVG braucht keine GPU-Beschleunigung. Die Balken liegen zweimal übereinander,
// der gespielte Teil wird über ein Rechteck im clipPath freigelegt. Farben
// kommen ausschließlich aus dem Stylesheet (Klassen am SVG).

const SVG_NS = "http://www.w3.org/2000/svg";
const HEIGHT = 100;
let counter = 0;

function svg(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

/** Ein Pfad mit einem senkrechten Balken je Spitzenwert, mittig ausgerichtet */
function barsPath(peaks) {
  const parts = [];
  for (let i = 0; i < peaks.length; i++) {
    const height = Math.max(1.5, peaks[i] * HEIGHT * 0.92);
    const top = (HEIGHT - height) / 2;
    parts.push(`M${i} ${top.toFixed(2)}h0.62v${height.toFixed(2)}h-0.62z`);
  }
  return parts.join("");
}

export class Waveform {
  constructor(peaks, stemClass) {
    const id = `wave-clip-${++counter}`;
    const width = Math.max(1, peaks.length);
    const d = barsPath(peaks);

    this.width = width;
    this.clipRect = svg("rect", { x: 0, y: 0, width: 0, height: HEIGHT });
    this.element = svg("svg", {
      class: `waveform ${stemClass}`,
      viewBox: `0 0 ${width} ${HEIGHT}`,
      preserveAspectRatio: "none",
      role: "img",
    });
    const defs = svg("defs");
    const clip = svg("clipPath", { id });
    clip.append(this.clipRect);
    defs.append(clip);
    this.element.append(
      defs,
      svg("path", { class: "waveform__bars", d }),
      svg("path", { class: "waveform__played", d, "clip-path": `url(#${id})` }),
    );
    this.progress = 0;
  }

  setProgress(fraction) {
    const next = Math.max(0, Math.min(1, fraction));
    if (Math.abs(next - this.progress) < 0.0005) return;
    this.progress = next;
    this.clipRect.setAttribute("width", (next * this.width).toFixed(2));
  }

  /** Klickposition als Anteil der Breite */
  fractionAt(clientX) {
    const rect = this.element.getBoundingClientRect();
    return rect.width ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
  }
}
