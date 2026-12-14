import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { aabbIntersect, normalizedRect } from "@/lib/geometry/bbox";

/**
 * Bring forward / Send backward: each selected object one step up (1) or
 * down (-1) the stack, past the next object that overlaps it, so every
 * step shows (a step past something across the board would change
 * nothing you can see). The selected objects keep their order among
 * themselves: one never passes another. The stack's z values are dealt
 * out again over the objects whose place changed, so z stays whole (CSS
 * z-index takes integers) and nothing else moves.
 *
 * Returns each object whose z changes, with its new z; empty when there
 * is nothing to step past.
 */
export function stepZ(
  objects: readonly WhiteboardObject[],
  selected: ReadonlySet<string>,
  dir: 1 | -1
): Map<string, number> {
  const order = objects
    .map((o, i) => ({ o, i }))
    .sort((a, b) => a.o.z - b.o.z || a.i - b.i)
    .map((x) => x.o);
  const zs = order.map((o) => o.z);
  const rects = new Map(order.map((o) => [o.id, normalizedRect(o)]));
  const overlaps = (a: WhiteboardObject, b: WhiteboardObject) =>
    aabbIntersect(rects.get(a.id)!, rects.get(b.id)!);
  // The one leading the way moves first, so a later move never shifts
  // where an earlier one was found.
  const picked = order.filter((o) => selected.has(o.id));
  if (dir > 0) picked.reverse();
  for (const o of picked) {
    const from = order.indexOf(o);
    let to = -1;
    for (let k = from + dir; k >= 0 && k < order.length; k += dir) {
      if (selected.has(order[k].id)) break;
      if (overlaps(order[k], o)) {
        to = k;
        break;
      }
    }
    if (to < 0) continue;
    order.splice(from, 1);
    order.splice(to, 0, o);
  }
  const changed = new Map<string, number>();
  order.forEach((o, k) => {
    if (o.z !== zs[k]) changed.set(o.id, zs[k]);
  });
  return changed;
}
