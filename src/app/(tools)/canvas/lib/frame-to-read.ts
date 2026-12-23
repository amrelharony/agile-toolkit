import { pointInRect, screenToWorld, type Camera, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/** A frame this much of the view's width or height is being read already. */
const READING_SHARE = 0.8;

/**
 * The frame a double-tap on its body brings close: the top one under
 * `world`, or null with none there, or with it filling the view already
 * (the double-tap goes back to the whole board then).
 */
export function frameToRead(
  objects: readonly WhiteboardObject[],
  world: Vec2,
  camera: Camera,
  view: { w: number; h: number }
): Rect | null {
  let top: WhiteboardObject | null = null;
  for (const o of objects) {
    if (o.type !== "frame" || o.rotation || !pointInRect(world, o)) continue;
    if (!top || o.z > top.z || (o.z === top.z && o.w * o.h < top.w * top.h)) top = o;
  }
  if (!top || view.w === 0 || view.h === 0) return null;
  const share = Math.max((top.w * camera.zoom) / view.w, (top.h * camera.zoom) / view.h);
  return share >= READING_SHARE ? null : { x: top.x, y: top.y, w: top.w, h: top.h };
}

/** A frame this much of the view's width or height is what's being looked at. */
const IN_VIEW_SHARE = 0.5;

/**
 * The frame the view is on, for the pager that steps through `frames` (in
 * their order): one large enough to read, under the middle of the view, the
 * smallest if several are. Null between frames, or with the board too far
 * out to be on any.
 */
export function frameInView<F extends Rect>(
  frames: readonly F[],
  camera: Camera,
  view: { w: number; h: number }
): F | null {
  if (view.w === 0 || view.h === 0) return null;
  const middle = screenToWorld({ x: view.w / 2, y: view.h / 2 }, camera);
  let on: F | null = null;
  for (const f of frames) {
    if (!pointInRect(middle, f)) continue;
    const share = Math.max((f.w * camera.zoom) / view.w, (f.h * camera.zoom) / view.h);
    if (share >= IN_VIEW_SHARE && (!on || f.w * f.h < on.w * on.h)) on = f;
  }
  return on;
}

/** The widest a frame may be against its height for a phone to open a template on it. */
const PHONE_FRAME_RATIO = 1.1;

/**
 * Where a phone opens a template just added in `bounds`: on its first
 * frame, where that's a column a phone can read (a retro's), with the
 * pager to the others; else null, for the whole of it.
 */
export function firstFrameToRead(frames: readonly WhiteboardObject[], bounds: Rect): Rect | null {
  const inside = frames.filter(
    (f) =>
      f.x >= bounds.x - 1 &&
      f.y >= bounds.y - 1 &&
      f.x + f.w <= bounds.x + bounds.w + 1 &&
      f.y + f.h <= bounds.y + bounds.h + 1
  );
  const first = inside[0];
  if (!first || inside.length < 2 || first.w > first.h * PHONE_FRAME_RATIO) return null;
  // Nothing to gain where it's most of the template already.
  if (first.w > bounds.w * READING_SHARE) return null;
  return { x: first.x, y: first.y, w: first.w, h: first.h };
}
