/** What a class or a token can paint a part of a drawing with. */
const DRAWN_PAINT = [
  "color",
  "display",
  "fill",
  "fill-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "opacity",
  "stroke",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-opacity",
  "stroke-width",
  "visibility",
];

/** What of a drawing is painted by a class, a style, or a token in its own attribute. */
const PAINTED_PARTS = 'svg [class], svg [style], svg [fill*="var"], svg [stroke*="var"]';

/**
 * Writes the paint of every drawing's parts onto the parts themselves, and
 * returns the way back: for a picture file of a tool or of a board.
 * html-to-image copies the inside of an SVG without its stylesheet, so a
 * drawing painted by classes would come out solid black. A token only comes
 * along in a browser that lists custom properties among an element's own.
 */
export function paintDrawings(root: HTMLElement): () => void {
  const parts = Array.from(root.querySelectorAll<SVGElement>(PAINTED_PARTS)).map((part) => {
    const computed = getComputedStyle(part);
    return {
      part,
      was: part.getAttribute("style"),
      wrote: "" as string | null,
      paint: DRAWN_PAINT.map((name) => ({
        name,
        value: computed.getPropertyValue(name),
        before: part.style.getPropertyValue(name),
        written: "",
      })),
    };
  });
  // Every part read before any is written: a read after a write lays the page out again.
  for (const one of parts) {
    for (const p of one.paint) {
      if (p.value) one.part.style.setProperty(p.name, p.value);
      p.written = one.part.style.getPropertyValue(p.name);
    }
    one.wrote = one.part.getAttribute("style");
  }
  return () => {
    for (const { part, was, wrote, paint } of parts) {
      if (part.getAttribute("style") === wrote) {
        if (was === null) part.removeAttribute("style");
        else part.setAttribute("style", was);
        continue;
      }
      for (const { name, before, written } of paint) {
        // Drawn again while the picture was taken (a running timer): the new one stays.
        if (part.style.getPropertyValue(name) !== written) continue;
        if (before) part.style.setProperty(name, before);
        else part.style.removeProperty(name);
      }
      if (!part.getAttribute("style")) part.removeAttribute("style");
    }
  };
}
