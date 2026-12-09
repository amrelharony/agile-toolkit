/**
 * Pans the board while a finger or pen drags near its edge, so a drag can
 * carry an object to what lies off screen: a phone has no wheel, and the
 * second finger a pan needs would cancel the drag. The mouse doesn't get
 * it; desktop drags stay as they were.
 *
 * Inside EDGE_PAN_ZONE_PX of an edge the board moves toward that edge in
 * an animation-frame loop, faster the deeper the pointer is in the zone.
 * With reduced motion it jumps a fixed step at a time instead of
 * scrolling. The edge rect is asked for on every frame, so the caller can
 * hand over a rect smaller than the viewport (one clear of the board's
 * chrome), cut to what is on screen (clipEdgeRect).
 */

import { readHeaderBottom } from "@/lib/layout/use-visible-area";

/** How close to an edge, in screen px, a drag starts panning the board. */
export const EDGE_PAN_ZONE_PX = 32;
/** Pan speed with the pointer on the edge itself, in screen px per ms. */
export const EDGE_PAN_MAX_SPEED = 0.6;
/** Reduced motion: each jump's length in screen px, and the wait before each. */
export const EDGE_PAN_STEP_PX = 96;
export const EDGE_PAN_STEP_MS = 400;

/** An area in client px. */
export interface EdgeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Depth into the far zone minus depth into the near one, on one axis. */
function axisDepth(p: number, lo: number, hi: number, zone: number): number {
  if (!Number.isFinite(p) || !Number.isFinite(lo) || !Number.isFinite(hi)) return 0;
  return clamp01((p - (hi - zone)) / zone) - clamp01((lo + zone - p) / zone);
}

/**
 * How deep a point is in the edge zones of `rect`, from -1 to 1 on each
 * axis: negative toward the left or top edge, positive toward the right
 * or bottom one, 1 on the edge itself or past it, 0 outside the zones.
 */
export function edgePanDepth(
  x: number,
  y: number,
  rect: EdgeRect,
  zone = EDGE_PAN_ZONE_PX
): { x: number; y: number } {
  return {
    x: axisDepth(x, rect.left, rect.right, zone),
    y: axisDepth(y, rect.top, rect.bottom, zone),
  };
}

/**
 * What can be seen of the page, in client px: the visual viewport where
 * the browser has one (an on-screen keyboard or a pinch-zoom shrinks it),
 * else the window, and below the site header, which stays on top as the
 * page scrolls. Null outside a browser.
 */
export function readVisibleClientRect(): EdgeRect | null {
  if (typeof window === "undefined") return null;
  const vv = window.visualViewport;
  const left = vv ? vv.offsetLeft : 0;
  const top = vv ? vv.offsetTop : 0;
  return {
    left,
    top: Math.max(top, readHeaderBottom()),
    right: left + (vv ? vv.width : window.innerWidth),
    bottom: top + (vv ? vv.height : window.innerHeight),
  };
}

/**
 * The part of `rect` that can be seen (`visible`): on the page layout the
 * board runs on below the window's bottom, and once the page is scrolled,
 * up under the header, where no finger can reach its edge. Null when none
 * of it can be seen; `rect` as it is without a visible area.
 */
export function clipEdgeRect(rect: EdgeRect | null, visible: EdgeRect | null): EdgeRect | null {
  if (!rect || !visible) return rect;
  const clipped = {
    left: Math.max(rect.left, visible.left),
    top: Math.max(rect.top, visible.top),
    right: Math.min(rect.right, visible.right),
    bottom: Math.min(rect.bottom, visible.bottom),
  };
  return clipped.right > clipped.left && clipped.bottom > clipped.top ? clipped : null;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export interface EdgeAutoPan {
  /** The pointer moved: the board pans while it is in an edge's zone. */
  track(clientX: number, clientY: number): void;
  /** The gesture ended: no more panning until the next `track`. */
  stop(): void;
}

export function createEdgeAutoPan(options: {
  /** The area whose edges pan the board, read on every frame. */
  getEdgeRect: () => EdgeRect | null;
  /** Show more of the board by (dx, dy) screen px: positive is right / down. */
  onPan: (dx: number, dy: number) => void;
}): EdgeAutoPan {
  let point: { x: number; y: number } | null = null;
  let frame: number | null = null;
  // Continuous: the last frame's time. Reduced motion: when the last jump
  // was made, or the wait for the first one began.
  let lastAt: number | null = null;
  let reduced = false;

  const depth = () => {
    const rect = options.getEdgeRect();
    return point && rect ? edgePanDepth(point.x, point.y, rect) : { x: 0, y: 0 };
  };

  const tick = (now: number) => {
    frame = null;
    const d = depth();
    if (d.x === 0 && d.y === 0) {
      // Out of the zones: rest until the pointer comes back.
      lastAt = null;
      return;
    }
    if (reduced) {
      if (lastAt === null) lastAt = now;
      else if (now - lastAt >= EDGE_PAN_STEP_MS) {
        lastAt = now;
        options.onPan(Math.sign(d.x) * EDGE_PAN_STEP_PX, Math.sign(d.y) * EDGE_PAN_STEP_PX);
      }
    } else {
      // Per ms, so the speed is the same at any frame rate; a long frame
      // (a busy main thread) doesn't turn into one big jump.
      const dt = lastAt === null ? 16 : Math.min(64, Math.max(0, now - lastAt));
      lastAt = now;
      options.onPan(d.x * EDGE_PAN_MAX_SPEED * dt, d.y * EDGE_PAN_MAX_SPEED * dt);
    }
    // `onPan` stops the loop when the gesture is gone.
    if (point) frame = requestAnimationFrame(tick);
  };

  return {
    track(clientX, clientY) {
      point = { x: clientX, y: clientY };
      if (frame !== null || typeof requestAnimationFrame !== "function") return;
      const d = depth();
      if (d.x === 0 && d.y === 0) return;
      reduced = prefersReducedMotion();
      lastAt = null;
      frame = requestAnimationFrame(tick);
    },
    stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      point = null;
      lastAt = null;
    },
  };
}
