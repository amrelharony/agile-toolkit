import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Where a chain's next sticky goes (Tab, Shift+Tab or Mod+Enter in a
 * sticky's editor, the + buttons, the phone's Next): beside the one it
 * comes from, the same size, NEXT_STICKY_GAP px off its edge.
 *
 * To the right, a chain runs in rows of NEXT_STICKY_ROW: the next of a
 * row's sixth note starts a new row, under the row's first. Below, it
 * runs in columns the same way, a new column to the right of the first.
 * To the left, along the row only. A spot something already stands on
 * (another note, a shape, a card) is passed for the next one along, up
 * to NEXT_STICKY_MAX_STEPS of them; with none of those free, the first
 * anyway. Frames and kanbans (they hold notes), lines, connectors and
 * ink (they cross notes), and whatever the source itself overlaps (a
 * zone drawn behind it) never take a spot. Where a chain's row starts is
 * read from the notes alone. Pure: the caller keeps the new note in the
 * source's frame and brings it into view.
 */
export type NextStickyDir = "right" | "below" | "left";

export const NEXT_STICKY_GAP = 16;
/** Notes in a chain's row (or column) before it wraps. */
export const NEXT_STICKY_ROW = 6;
/** Spots tried before settling for the first one. */
export const NEXT_STICKY_MAX_STEPS = 12;

const NEVER_TAKES_A_SPOT: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>(
  ["frame", "kanban", "connector", "line", "arrow", "freehand"]
);

/** Whether `o` takes a spot a new note or shape could go in. */
export const takesASpot = (o: WhiteboardObject): boolean => !NEVER_TAKES_A_SPOT.has(o.type);

/** Overlapping by more than a pixel: notes edge to edge don't count. */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
}

export function nextStickyRect(
  src: Pick<WhiteboardObject, "id" | "x" | "y" | "w" | "h">,
  dir: NextStickyDir,
  objects: readonly WhiteboardObject[]
): Rect {
  const blockers = objects.filter((o) => o.id !== src.id && takesASpot(o) && !overlaps(o, src));
  const notes = blockers.filter((o) => o.type === "sticky");
  const taken = (r: Rect, by: readonly WhiteboardObject[] = blockers) =>
    by.some((o) => overlaps(r, o));
  const px = src.w + NEXT_STICKY_GAP;
  const py = src.h + NEXT_STICKY_GAP;
  const at = (col: number, row: number): Rect => ({
    x: src.x + col * px,
    y: src.y + row * py,
    w: src.w,
    h: src.h,
  });

  const spots: Rect[] = [];
  if (dir === "left") {
    for (let i = 1; i <= NEXT_STICKY_MAX_STEPS; i++) spots.push(at(-i, 0));
  } else {
    // How far into its row (or column) the source is: the notes standing
    // edge to edge before it, as a chain leaves them.
    const back = (i: number) => (dir === "right" ? at(-i, 0) : at(0, -i));
    let k = 0;
    while (k < NEXT_STICKY_ROW - 1 && taken(back(k + 1), notes)) k++;
    // Then on from it, in reading order, wrapping at the row's end.
    for (let n = k + 1; spots.length < NEXT_STICKY_MAX_STEPS; n++) {
      const along = (n % NEXT_STICKY_ROW) - k;
      const across = Math.floor(n / NEXT_STICKY_ROW);
      spots.push(dir === "right" ? at(along, across) : at(across, along));
    }
  }
  return spots.find((r) => !taken(r)) ?? spots[0];
}
