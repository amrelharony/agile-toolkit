/**
 * The points a Pen stroke keeps as it is drawn.
 *
 * A browser hands the page one pointermove per frame, but a finger or a
 * pen reports far more often: the rest come with it as its coalesced
 * events (PointerEvent.getCoalescedEvents), and a fast curve drawn from
 * the frame's samples alone comes out in straight pieces. So a finger's
 * and a pen's strokes read every sample a move carries.
 *
 * What is kept of them depends on what draws, for every stroke alike (a
 * board-wide rule, not a setting stored on the stroke, so the stored
 * shape of a stroke is unchanged):
 *  - a finger: a sample closer than FINGER_MIN_STEP_PX on screen to the
 *    last point kept is dropped. A fingertip's contact wobbles by a pixel
 *    or so, and those wobbles would show as a ragged line.
 *  - a pen: every sample that moved is kept, with its pressure, which
 *    shapes the stroke's width (pressures, as before).
 *  - a mouse: as it always was, one point per move, dropped within one
 *    board px of the last.
 */

import type { Vec2 } from "@/lib/geometry/bbox";

/** A finger's points are at least this far apart on screen. */
export const FINGER_MIN_STEP_PX = 1.5;
/** A mouse's points are at least this far apart on the board. */
export const MOUSE_MIN_STEP_WORLD = 1;

/** What a stroke reads of a pointer sample. */
export interface PointerSample {
  clientX: number;
  clientY: number;
  pressure: number;
}

/**
 * The samples one pointermove carries for a stroke: its coalesced events
 * for a finger or a pen, where the browser has them, else the event
 * itself. A mouse keeps the event alone.
 */
export function strokeSamples(e: PointerEvent): readonly PointerSample[] {
  if (e.pointerType !== "touch" && e.pointerType !== "pen") return [e];
  const coalesced = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
  return coalesced.length > 0 ? coalesced : [e];
}

/** A pointer's pressure, or the middle one where it reports none. */
export const samplePressure = (s: { pressure: number }) => (s.pressure > 0 ? s.pressure : 0.5);

/**
 * The stroke's points (and, for a pen's stroke, its pressures) with the
 * samples that are kept appended, or null when none is. `samples` are on
 * the board already (world px) with their pressures; `zoom` turns the
 * finger's screen step into board px.
 */
export function appendStrokeSamples(
  stroke: { points: readonly number[]; pressures?: readonly number[] },
  samples: readonly (Vec2 & { pressure: number })[],
  opts: { pointerType: string; zoom: number }
): { points: number[]; pressures?: number[]; kept: (Vec2 & { pressure: number })[] } | null {
  const zoom = opts.zoom > 0 && Number.isFinite(opts.zoom) ? opts.zoom : 1;
  const minStep =
    opts.pointerType === "touch"
      ? FINGER_MIN_STEP_PX / zoom
      : opts.pointerType === "pen"
        ? 0
        : MOUSE_MIN_STEP_WORLD;
  const pts = stroke.points;
  let lastX = pts[pts.length - 2];
  let lastY = pts[pts.length - 1];
  const kept: (Vec2 & { pressure: number })[] = [];
  for (const s of samples) {
    const d = Math.hypot(s.x - lastX, s.y - lastY);
    // A pen's sample is kept if it moved at all; the others need the step.
    if (minStep === 0 ? d === 0 : d < minStep) continue;
    kept.push(s);
    lastX = s.x;
    lastY = s.y;
  }
  if (kept.length === 0) return null;
  const points = pts.slice();
  for (const s of kept) points.push(s.x, s.y);
  if (!stroke.pressures) return { points, kept };
  const pressures = stroke.pressures.slice();
  for (const s of kept) pressures.push(s.pressure);
  return { points, pressures, kept };
}
