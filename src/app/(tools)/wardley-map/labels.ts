/**
 * Where each component's name is drawn on the Wardley map, so two
 * components at the same spot (or nearly) don't print their names over
 * each other (audit V3 T075). A label starts just right of its dot; one
 * that would overlap a label already there (the earlier component keeps
 * its spot) moves down a line, then up a line, then two down, and so on,
 * to the nearest free line inside the map. Every dot's own line is kept
 * for its own label, so a moved name never lands level with another
 * component's dot, where it would read as that component's. The
 * components keep their coordinates: only where the names are drawn
 * changes, and labels that don't collide stay where they always were.
 * Pure.
 */

/** A component's dot on the map, in SVG units. */
export interface LabelDot {
  id: string;
  name: string;
  cx: number;
  cy: number;
}

/** The text's anchor: `x` its start, `y` its baseline. */
export interface LabelSpot {
  x: number;
  y: number;
}

/** Between stacked labels, at the map's font size (10). */
export const LABEL_LINE = 11;
/** The label's start right of its dot, and its baseline below the dot's centre. */
const DX = 8;
const DY = 3;
/** A generous average glyph width at font size 10, so a long name isn't under-measured. */
const CHAR_W = 6;
/** Above and below the baseline, at font size 10. */
const ASCENT = 8;
const DESCENT = 3;

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Each dot's label spot, by id; `height` is the map's, to keep labels inside it. */
export function labelSpots(dots: readonly LabelDot[], height: number): Map<string, LabelSpot> {
  const labels = dots.map((dot) => {
    const x = dot.cx + DX;
    const width = Math.max(1, dot.name.length) * CHAR_W;
    const boxAt = (y: number): Box => ({ x0: x, x1: x + width, y0: y - ASCENT, y1: y + DESCENT });
    return { id: dot.id, x, home: dot.cy + DY, boxAt };
  });
  const out = new Map<string, LabelSpot>();

  // First every label with room keeps its place right of its dot.
  const kept: Box[] = [];
  const moving: typeof labels = [];
  for (const label of labels) {
    const box = label.boxAt(label.home);
    if (kept.some((b) => overlaps(b, box))) moving.push(label);
    else {
      kept.push(box);
      out.set(label.id, { x: label.x, y: label.home });
    }
  }

  // Then the others move, off every dot's own line (kept or not) and off
  // the labels moved before them.
  const taken: Box[] = labels.map((label) => label.boxAt(label.home));
  for (const label of moving) {
    let y = label.home;
    // Each box taken blocks two lines at most, so 2n + 1 lines either way
    // always hold a free one, even when the map's edge cuts off one side.
    for (let k = 1; k <= 4 * taken.length; k++) {
      const lines = k % 2 === 1 ? (k + 1) / 2 : -k / 2;
      const candidate = label.home + lines * LABEL_LINE;
      const box = label.boxAt(candidate);
      // A label is only moved to a line inside the map.
      if (box.y0 < 0 || box.y1 > height) continue;
      if (!taken.some((b) => overlaps(b, box))) {
        y = candidate;
        break;
      }
    }
    taken.push(label.boxAt(y));
    out.set(label.id, { x: label.x, y });
  }
  return out;
}
