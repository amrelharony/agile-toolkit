/**
 * How a weekly story's strip is laid out, from its panels' sizes alone. Pure,
 * and decided from props only, so the server's HTML and the browser's first
 * render always agree.
 *
 * The weekly editions come drawn in three shapes: four near-square panels in a
 * 2 x 2, a pair of tall panels side by side, or one panel (16:9 or square).
 * Anything else (the older stories' four 3:2 panels, three panels, a panel with
 * no size yet in the portal) keeps the plain two-column grid.
 */
import type { Panel } from "./types";

export type StripShape = "square" | "pair" | "single" | "grid";

/** A panel with a real size. The portal's new panel starts at 0 x 0. */
const sized = (p: Panel) => p.width > 0 && p.height > 0;

/** Near square: a 2 x 2 of these reads as the drawn strip. */
const nearSquare = (p: Panel) =>
  sized(p) && p.width / p.height >= 0.8 && p.width / p.height <= 1.25;

export function stripShape(panels: readonly Panel[]): StripShape {
  if (panels.length === 4 && panels.every(nearSquare)) return "square";
  if (panels.length === 2 && panels.every(sized)) return "pair";
  if (panels.length === 1 && sized(panels[0])) return "single";
  return "grid";
}

/**
 * The drawn strip's width over its height, which caps its width on a laptop so
 * the whole strip fits under the header. A string with three decimals, so the
 * server and the browser write the same style.
 */
export function stripRatio(shape: Exclude<StripShape, "grid">, panels: readonly Panel[]): string {
  const [a, b, c] = panels;
  const ratio =
    shape === "square"
      ? (a.width + b.width) / (a.height + c.height)
      : shape === "pair"
        ? (a.width + b.width) / Math.max(a.height, b.height)
        : a.width / a.height;
  return ratio.toFixed(3);
}
