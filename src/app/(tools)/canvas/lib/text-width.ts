import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardText } from "@/lib/stores/workspace-types";
import type { TextHeightFit } from "./text-height";

/**
 * A text box as wide as its text (`autoWidth`), as one placed with a click
 * is: it starts at the pointer, a caret wide, and widens as it's typed in,
 * wrapping only once a line runs past `autoTextMax`. Pulling a side sets
 * the width, and the text wraps in it from then on; the bar's "Width fits
 * text" gives it back. A box drawn with a drag has the width it was drawn.
 *
 * `w` always holds the width it measured, so a client from before this, an
 * export, the selection's handles and a connector use the box you see. It
 * is measured as the height is, and by the same person (lib/text-height).
 */

/** An auto box's widest line, px: past this its text wraps. A title's is wider. */
export function autoTextMax(fontSize: number): number {
  return Math.max(640, Math.round(fontSize * 28));
}

/** One line's height at `fontSize` (the page's line height, 1.5). */
const lineHeight = (fontSize: number) => Math.round(fontSize * 1.5);

/** The box of a new text clicked at `at`: empty, its caret at the pointer. */
export function clickedTextBox(at: Vec2, fontSize: number): Rect {
  const h = lineHeight(fontSize);
  return { x: at.x, y: at.y - h / 2, w: Math.round(fontSize * 1.5), h };
}

/** How an auto box is drawn: its text's width, never less than `least` nor past its limit. */
export function autoWidthStyle(o: WhiteboardText, least: number) {
  return {
    width: "max-content",
    minWidth: least,
    maxWidth: Math.max(autoTextMax(o.fontSize), least),
  } as const;
}

/** An auto box's left edge once it's `w` wide: its text's own edge (or middle) stays put. */
export function alignedX(o: Pick<WhiteboardText, "x" | "w" | "align">, w: number): number {
  if (o.align === "center") return o.x + (o.w - w) / 2;
  if (o.align === "right") return o.x + o.w - w;
  return o.x;
}

/**
 * The width and height `el` (an auto box) takes for its text alone, or null
 * when it isn't laid out. A pixel over the measure, which rounds: a line
 * that ends in a fraction of one would wrap.
 */
export function naturalTextBox(el: HTMLElement, fontSize: number): { w: number; h: number } | null {
  const { minHeight, minWidth, maxWidth, width } = el.style;
  Object.assign(el.style, {
    minHeight: "0px",
    minWidth: "0px",
    maxWidth: `${autoTextMax(fontSize)}px`,
    width: "max-content",
  });
  const box = { w: el.offsetWidth + 1, h: el.offsetHeight };
  Object.assign(el.style, { minHeight, minWidth, maxWidth, width });
  return box.h > 0 ? box : null;
}

/** The size auto box `o` writes for `natural`, as `fit` says (lib/text-height), or null to keep its own. */
export function measuredTextBox(
  o: Pick<WhiteboardText, "w" | "h">,
  natural: { w: number; h: number },
  fit: TextHeightFit
): { w: number; h: number } | null {
  const next =
    fit === "grow" ? { w: Math.max(o.w, natural.w), h: Math.max(o.h, natural.h) } : natural;
  // A pixel either way is the same box (rounding).
  return Math.abs(next.w - o.w) > 1 || Math.abs(next.h - o.h) >= 1 ? next : null;
}
