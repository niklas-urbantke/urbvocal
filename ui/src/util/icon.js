// Symbole aus den SVG-Sprites. Die Sprites werden beim Start einmal in das
// Dokument eingefügt, danach reicht ein <use href="#name">.

const SVG_NS = "http://www.w3.org/2000/svg";

export function icon(name, extraClass = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", ["icon", extraClass].filter(Boolean).join(" "));
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#${name}`);
  svg.append(use);
  return svg;
}

export function injectSprites(sprites) {
  const holder = document.createElement("div");
  holder.className = "sprite-holder";
  holder.setAttribute("aria-hidden", "true");
  holder.innerHTML = sprites.join("");
  document.body.prepend(holder);
}
