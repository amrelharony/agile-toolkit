/**
 * Amr's orange umbrella, open: the one he has over his arm in the book's scenes. His sheet
 * of floating down (a153) has his two fists round a pole and nothing in them, so the pole
 * is this. Drawn in the sheets' own ink and flat colours, behind him, in the units of his
 * packs' cells (192 x 224, the headroom included).
 *
 * On home's stage it's painted on the canvas (components/home/opening/art.ts), on his
 * button it's an svg under his figure (stage-flight.ts).
 */

const INK = "#33200f";
/** Round the middle of the canopy's rim: 0,0 there, the pole straight down from it. */
const PARTS: readonly { d: string; fill?: string; line?: number }[] = [
  // The pole, and the crook it hangs over his arm by.
  { d: "M-2.4-4h4.8V112c0 15-20 15-20 1 0-4 5-4 5 0 0 7 10.2 7 10.2-1Z", fill: "#c97f38", line: 2 },
  { d: "M-2-45-1-57h2l1 12Z", fill: "#c97f38", line: 2 },
  {
    d: "M-64 0C-61-31-31-48 0-48S61-31 64 0Q51-10 38.4 0 25.6-10 12.8 0 0-10-12.8 0-25.6-10-38.4 0-51-10-64 0Z",
    fill: "#f28a26",
    line: 2.6,
  },
  // Every other panel lies in the shade of the one beside it.
  { d: "M0-48C-27-42-37-21-38.4 0Q-51-10-64 0C-61-31-31-48 0-48Z", fill: "#d96f16" },
  { d: "M0-48C-9-36-12.5-17-12.8 0Q0-10 12.8 0C12.5-17 9-36 0-48Z", fill: "#fb9d3c" },
  { d: "M0-48C27-42 37-21 38.4 0Q51-10 64 0C61-31 31-48 0-48Z", fill: "#d96f16" },
  {
    d: "M0-48C-27-42-37-21-38.4 0M0-48C-9-36-12.5-17-12.8 0M0-48C9-36 12.5-17 12.8 0M0-48C27-42 37-21 38.4 0",
    line: 1.7,
  },
];
/** Where the rim's middle is in his cell, and how he holds it, degrees. */
const AT = { x: 121, y: -8, tilt: -7 } as const;

/** Over his cell on a canvas, whose 0,0 is the cell's top left corner. `open`: 0 to 1. */
export function paintUmbrella(ctx: CanvasRenderingContext2D, open = 1): void {
  ctx.save();
  ctx.translate(AT.x, AT.y);
  ctx.rotate((AT.tilt * Math.PI) / 180);
  ctx.scale(0.2 + 0.8 * open, 1);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = INK;
  for (const { d, fill, line } of PARTS) {
    const path = new Path2D(d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (line) {
      ctx.lineWidth = line;
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

const SVG = "http://www.w3.org/2000/svg";

/** Under his figure in his button; what it returns takes it away, folded first or at once. */
export function holdUmbrella(button: HTMLElement): (how: "folded" | "now") => void {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 16 192 208");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("data-amr-umbrella", "");
  svg.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none";
  const g = document.createElementNS(SVG, "g");
  g.setAttribute("transform", `translate(${AT.x} ${AT.y}) rotate(${AT.tilt})`);
  const folds = document.createElementNS(SVG, "g");
  for (const { d, fill = "none", line = 0 } of PARTS) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill);
    if (line) {
      path.setAttribute("stroke", INK);
      path.setAttribute("stroke-width", String(line));
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-linecap", "round");
    }
    folds.append(path);
  }
  g.append(folds);
  svg.append(g);
  button.prepend(svg);
  const [shut, open] = [{ transform: "scaleX(0.2)" }, { transform: "none" }];
  folds.animate?.([shut, open], { duration: 200, easing: "ease-out" });
  let away = false;
  return (how) => {
    if (away) return;
    away = true;
    if (how === "now") return svg.remove();
    const folding = folds.animate?.([open, shut], { duration: 150, easing: "ease-in" });
    if (!folding) return svg.remove();
    folding.onfinish = folding.oncancel = () => svg.remove();
    // A background tab can stall the animation.
    setTimeout(() => svg.remove(), 400);
  };
}
