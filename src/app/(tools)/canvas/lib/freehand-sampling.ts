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
 *
 * Each is kept to a hundredth of a board px, and a stroke that runs on and
 * on keeps every other point: a live room carries only so much in one
 * message, and turns a longer stroke away.
 */

import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardFreehand } from "@/lib/stores/workspace-types";

/** A finger's points are at least this far apart on screen. */
export const FINGER_MIN_STEP_PX = 1.5;
/** A mouse's points are at least this far apart on the board. */
export const MOUSE_MIN_STEP_WORLD = 1;
/** Most points a stroke keeps: teammates' boards take none longer (whiteboard/object-validator). */
export const MAX_STROKE_POINTS = 5_000;

const round = (n: number) => Math.round(n * 100) / 100;

/** `list`'s points, `size` numbers each, every other one left out, the first and the last kept. */
function everyOther(list: readonly number[], size: number): number[] {
  const last = list.length / size - 1;
  return list.filter((_, i) => {
    const at = Math.floor(i / size);
    return at % 2 === 0 || at === last;
  });
}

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
  for (const sample of samples) {
    const s = { x: round(sample.x), y: round(sample.y), pressure: round(sample.pressure) };
    const d = Math.hypot(s.x - lastX, s.y - lastY);
    // A pen's sample is kept if it moved at all; the others need the step.
    if (minStep === 0 ? d === 0 : d < minStep) continue;
    kept.push(s);
    lastX = s.x;
    lastY = s.y;
  }
  if (kept.length === 0) return null;
  let points = pts.slice();
  for (const s of kept) points.push(s.x, s.y);
  const long = points.length / 2 > MAX_STROKE_POINTS;
  if (long) points = everyOther(points, 2);
  if (!stroke.pressures) return { points, kept };
  const pressures = stroke.pressures.slice();
  for (const s of kept) pressures.push(s.pressure);
  return { points, pressures: long ? everyOther(pressures, 1) : pressures, kept };
}

/**
 * A stroke as the board keeps it once its pointer lifts. A click or a tap
 * drew one point, which is a dot: the point twice, a line of no length whose
 * round ends the board, the exports and an older page of a teammate's all
 * draw, as wide as the pen whatever the stylus's pressure. Its box is the dot
 * itself, as a live room takes nothing flat. Any other stroke is as drawn.
 */
export function finishedStroke(stroke: WhiteboardFreehand): WhiteboardFreehand {
  if (stroke.points.length !== 2) return stroke;
  const [x, y] = stroke.points;
  const size = stroke.strokeWidth;
  const dot = {
    ...stroke,
    points: [x, y, x, y],
    x: x - size / 2,
    y: y - size / 2,
    w: size,
    h: size,
  };
  delete dot.pressures;
  return dot;
}
