import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { aabbIntersect } from "@/lib/geometry/bbox";
import { drawnRect } from "./turn";

/**
 * Bring forward / Send backward: each selected object one step up (1) or
 * down (-1) the stack, past the next object that overlaps it, so every
 * step shows (a step past something across the board would change
 * nothing you can see). The selected objects keep their order among
 * themselves: one never passes another. What's passed on the way, not
 * overlapping it, can't tell.
 *
 * As few objects as can be are written, as each is a versioned write to
 * the room (and one a teammate is dragging or typing in loses that to
 * this copy). Of two ways, the one writing fewer:
 *  - Deal the run of z values from the object to the one it passes out
 *    again over that run, the object in its new place: few writes when
 *    the two are near in the stack, every object between when they're not.
 *  - Give the object the z just past the one it passes, and move on past
 *    it only what overlaps what moved and would no longer be above (or
 *    below) it: one write, unless the stack is packed there.
 * z stays whole (CSS z-index takes integers). Equal z values (two peers
 * each took the top at once) are told apart by board order, as they draw.
 *
 * Returns each object whose z changes, with its new z; empty when there
 * is nothing to step past.
 */
export function stepZ(
  objects: readonly WhiteboardObject[],
  selected: ReadonlySet<string>,
  dir: 1 | -1
): Map<string, number> {
  const z = new Map(objects.map((o) => [o.id, o.z]));
  const at = new Map(objects.map((o, i) => [o.id, i]));
  const rects = new Map(objects.map((o) => [o.id, drawnRect(o)]));
  const overlaps = (a: string, b: string) => aabbIntersect(rects.get(a)!, rects.get(b)!);
  // Bottom to top, as they draw: by z, then by board order.
  const stack = () =>
    objects.map((o) => o.id).sort((a, b) => z.get(a)! - z.get(b)! || at.get(a)! - at.get(b)!);
  // The one leading the way moves first, so a later move never shifts
  // where an earlier one was found.
  const picked = stack().filter((id) => selected.has(id));
  if (dir > 0) picked.reverse();
  for (const id of picked) {
    const order = stack();
    const from = order.indexOf(id);
    let to = -1;
    for (let k = from + dir; k >= 0 && k < order.length; k += dir) {
      if (selected.has(order[k])) break;
      if (overlaps(order[k], id)) {
        to = k;
        break;
      }
    }
    if (to < 0) continue;
    const dealt = dealRun(order, from, to, z);
    const placed = placePast(order, from, to, dir, z, overlaps);
    (dealt && dealt.size <= placed.size ? dealt : placed).forEach((value, moved) => {
      z.set(moved, value);
    });
  }
  const changed = new Map<string, number>();
  for (const o of objects) {
    const next = z.get(o.id)!;
    if (next !== o.z) changed.set(o.id, next);
  }
  return changed;
}

/**
 * `objects` on z values of their own from `base` up, keeping their order
 * among themselves: bottom to top as they draw (by z, then by the order
 * given, the board's), not by when each was made. The list keeps its order.
 */
export function stackedFrom<T extends { z: number }>(objects: readonly T[], base: number): T[] {
  const rank = new Map(
    objects
      .slice()
      .sort((a, b) => a.z - b.z)
      .map((o, i) => [o, i])
  );
  return objects.map((o) => ({ ...o, z: base + rank.get(o)! }));
}

/**
 * The run from `from` to `to` in `order`, its object moved to `to` and its
 * z values dealt out again over it; null when two of them share a z (the
 * deal would leave the object level with what it passes).
 */
function dealRun(
  order: readonly string[],
  from: number,
  to: number,
  z: ReadonlyMap<string, number>
): Map<string, number> | null {
  const lo = Math.min(from, to);
  const run = order.slice(lo, Math.max(from, to) + 1);
  const zs = run.map((id) => z.get(id)!);
  if (zs.some((v, i) => i > 0 && v <= zs[i - 1])) return null;
  const moved = run.splice(from - lo, 1)[0];
  run.splice(to - lo, 0, moved);
  const out = new Map<string, number>();
  run.forEach((id, i) => {
    if (z.get(id) !== zs[i]) out.set(id, zs[i]);
  });
  return out;
}

/**
 * The object at `from` given the z just past the one at `to`, and then,
 * in stack order beyond that one, whatever overlaps something moved and
 * is no longer past it moved on one step more.
 */
function placePast(
  order: readonly string[],
  from: number,
  to: number,
  dir: 1 | -1,
  z: ReadonlyMap<string, number>,
  overlaps: (a: string, b: string) => boolean
): Map<string, number> {
  const id = order[from];
  const out = new Map<string, number>([[id, z.get(order[to])! + dir]]);
  for (let k = to + dir; k >= 0 && k < order.length; k += dir) {
    const other = order[k];
    if (other === id) continue;
    let need: number | null = null;
    for (const [moved, value] of Array.from(out)) {
      if (!overlaps(moved, other)) continue;
      const past = value + dir;
      if (need === null || (dir > 0 ? past > need : past < need)) need = past;
    }
    const now = z.get(other)!;
    if (need !== null && (dir > 0 ? now < need : now > need)) out.set(other, need);
  }
  return out;
}
