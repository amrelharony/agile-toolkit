/**
 * Where each component's name is drawn on the Wardley map, so two
 * components at the same spot (or nearly) don't print their names over
 * each other (audit V3 T075). A label starts just right of its dot; one
 * that would overlap a label already there (the earlier component keeps
 * its spot) moves down a line, then up a line, then two down, and so on,
 * to the nearest free line inside the map. Every dot's own line is kept
 * for its own label, so a moved name never lands level with another
 * component's dot, where it would read as that component's. A name that
 * would run off the map's right edge is drawn left of its dot, off the
 * other dots and names there, and one too long for either side is cut with
 * "…" (the list below the map has it in full). The components keep their
 * coordinates: only where the names are drawn changes, and labels that
 * don't collide stay where they always were. Pure.
 */

/** A component's dot on the map, in SVG units. */
export interface LabelDot {
  id: string;
  name: string;
  cx: number;
  cy: number;
}

/** The text's anchor: `x` its start (its end with `anchor: "end"`), `y` its baseline. */
export interface LabelSpot {
  x: number;
  y: number;
  /** Set for a name left of its dot, which ends at `x`. */
  anchor?: "end";
  /** The name cut to its room, when neither side holds it all. */
  text?: string;
}

/** Between stacked labels, at the map's font size (12). */
export const LABEL_LINE = 14;
/** The label's start right of its dot, and its baseline below the dot's centre. */
const DX = 11;
const DY = 4;
/** The free edge right of a label, and left of one (clear of the axis). */
const EDGE_RIGHT = 2;
const EDGE_LEFT = 4;
/** Around a dot's centre: its radius and half its outline. */
const DOT_R = 8;
/** Above and below the baseline, at font size 12. */
const ASCENT = 10;
const DESCENT = 4;

/** What a name or a dot covers of the map. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Generous glyph widths at font size 12, so a name isn't under-measured. */
function glyphWidth(ch: string): number {
  if (/[iljtfrI.,:;'’|!()[\] ]/.test(ch)) return 4.4;
  if (/[MW@%]/.test(ch)) return 13;
  if (/[mw]/.test(ch)) return 11;
  if (/[A-Z0-9]/.test(ch)) return 9.2;
  return (ch.codePointAt(0) ?? 0) >= 0x2e80 ? 14.4 : 7.4;
}

const textWidth = (text: string) =>
  Math.max(
    7.4,
    Array.from(text).reduce((sum, ch) => sum + glyphWidth(ch), 0)
  );

/** As much of the name as fits in `room`, ending in "…". */
function cutTo(name: string, room: number): string {
  const chars = Array.from(name);
  while (chars.length > 1 && textWidth(`${chars.join("").trimEnd()}…`) > room) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Each dot's label spot, by id; `height` is the map's, to keep labels inside
 * it, and `width` too (without it every name starts right of its dot).
 */
export function labelSpots(
  dots: readonly LabelDot[],
  height: number,
  width?: number
): Map<string, LabelSpot> {
  const labels = dots.map((dot) => {
    const full = textWidth(dot.name);
    const right = width === undefined ? Infinity : width - EDGE_RIGHT - (dot.cx + DX);
    const left = dot.cx - DX - EDGE_LEFT;
    const flip = full > right && (full <= left || left > right);
    const room = flip ? left : right;
    const text = full > room ? cutTo(dot.name, room) : undefined;
    const drawn = text === undefined ? full : textWidth(text);
    const x = flip ? dot.cx - DX : dot.cx + DX;
    const x0 = flip ? x - drawn : x;
    const boxAt = (y: number): Box => ({ x0, x1: x0 + drawn, y0: y - ASCENT, y1: y + DESCENT });
    const spotAt = (y: number): LabelSpot => ({
      x,
      y,
      ...(flip ? { anchor: "end" as const } : {}),
      ...(text === undefined ? {} : { text }),
    });
    // Left of its dot a name can reach over the dots there: it goes round them.
    const others: Box[] = flip
      ? dots
          .filter((d) => d !== dot)
          .map(({ cx, cy }) => ({
            x0: cx - DOT_R,
            x1: cx + DOT_R,
            y0: cy - DOT_R,
            y1: cy + DOT_R,
          }))
      : [];
    return { id: dot.id, flip, home: dot.cy + DY, boxAt, spotAt, others };
  });
  const out = new Map<string, LabelSpot>();

  // First every label with room keeps its place beside its dot, the ones
  // right of theirs before the ones drawn on the left.
  const kept: Box[] = [];
  const moving: typeof labels = [];
  for (const label of [...labels.filter((l) => !l.flip), ...labels.filter((l) => l.flip)]) {
    const box = label.boxAt(label.home);
    if ([...kept, ...label.others].some((b) => overlaps(b, box))) moving.push(label);
    else {
      kept.push(box);
      out.set(label.id, label.spotAt(label.home));
    }
  }

  // Then the others move, off every dot's own line (kept or not) and off
  // the labels moved before them.
  const taken: Box[] = labels.map((label) => label.boxAt(label.home));
  for (const label of moving) {
    let y = label.home;
    const blocked = [...taken, ...label.others];
    // Each box taken blocks two lines at most, so 2n + 1 lines either way
    // always hold a free one, even when the map's edge cuts off one side.
    for (let k = 1; k <= 4 * blocked.length; k++) {
      const lines = k % 2 === 1 ? (k + 1) / 2 : -k / 2;
      const candidate = label.home + lines * LABEL_LINE;
      const box = label.boxAt(candidate);
      // A label is only moved to a line inside the map.
      if (box.y0 < 0 || box.y1 > height) continue;
      if (!blocked.some((b) => overlaps(b, box))) {
        y = candidate;
        break;
      }
    }
    taken.push(label.boxAt(y));
    out.set(label.id, label.spotAt(y));
  }
  return out;
}

/** What the dots and the names beside them cover, for a word that wants a free place. */
export function covered(dots: readonly LabelDot[], spots: ReadonlyMap<string, LabelSpot>): Box[] {
  return dots.flatMap(({ id, name, cx, cy }) => {
    const dot = { x0: cx - DOT_R, x1: cx + DOT_R, y0: cy - DOT_R, y1: cy + DOT_R };
    const spot = spots.get(id);
    if (!spot) return [dot];
    const w = textWidth(spot.text ?? name);
    const x0 = spot.anchor === "end" ? spot.x - w : spot.x;
    return [dot, { x0, x1: x0 + w, y0: spot.y - ASCENT, y1: spot.y + DESCENT }];
  });
}

/** From the middle of the dashed ring to the word above it, below it or beside it. */
const RING = 15;

/**
 * Where the word on the next component's ring goes: above it, else below, right
 * or left of it, wherever it is inside the map and on nothing. Null when all
 * four are taken: the band's own name still says it.
 */
export function wordBeside(
  x: number,
  y: number,
  word: string,
  taken: readonly Box[],
  { w, h }: { w: number; h: number }
): { x: number; y: number } | null {
  const width = textWidth(word);
  const middle = Math.min(Math.max(x - width / 2, 2), w - width - 2);
  const places = [
    { x: middle, y: y - RING - DESCENT + 2 },
    { x: middle, y: y + RING + ASCENT },
    { x: x + RING, y: y + DY },
    { x: x - RING - width, y: y + DY },
  ];
  return (
    places.find((at) => {
      const box = { x0: at.x, x1: at.x + width, y0: at.y - ASCENT, y1: at.y + DESCENT };
      const inside = box.x0 >= 0 && box.x1 <= w && box.y0 >= 0 && box.y1 <= h;
      return inside && !taken.some((b) => overlaps(b, box));
    }) ?? null
  );
}
