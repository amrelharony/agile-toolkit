/**
 * Where a ladder check's steps stand, worked out from its scores alone: which
 * hold, which one is still open, and where each is drawn in a box so many px
 * wide. Pure, for ladder-figure.tsx and its test.
 */

import type { DimensionScore } from "@/lib/assessments/score";
import type { AssessmentScoring } from "@/lib/assessments/types";

type Ladder = Extract<AssessmentScoring, { kind: "ladder" }>;

/**
 * `held`: reached, with every step under it. `open`: the first step short of
 * the mark, where to start. `loose`: at the mark, on top of a step that isn't.
 * `short`: under the mark, past the open one. `unscored`: too few answers.
 */
export type RungState = "held" | "open" | "loose" | "short" | "unscored";

const EPS = 1e-9;

/**
 * Each step's state, in the check's order. Walked from the base ("unbroken")
 * a step nobody could score is passed over, as the verdict above the results
 * does. For the highest one reached ("highest") every step up to it counts as
 * held, whatever its own score: that is how far things have gone.
 */
export function rungStates(
  scoring: Ladder,
  dimensions: readonly Pick<DimensionScore, "id" | "score">[],
  leading: readonly string[] = []
): RungState[] {
  const reached = (d: Pick<DimensionScore, "score">) =>
    d.score !== null && d.score >= scoring.at - EPS;
  if (scoring.mode === "highest") {
    const top = dimensions.findIndex((d) => leading.includes(d.id));
    return dimensions.map((d, i) => (i <= top ? "held" : d.score === null ? "unscored" : "short"));
  }
  const open = dimensions.findIndex((d) => d.score !== null && !reached(d));
  return dimensions.map((d, i) => {
    if (d.score === null) return "unscored";
    if (i === open) return "open";
    if (open >= 0 && i > open) return reached(d) ? "loose" : "short";
    return "held";
  });
}

export interface RungBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The ladders drawn as boxes on top of each other: stones, or a stair. */
export type StackLook = "stones" | "stair";

const STEP = 44;
const GAP = 3;
/** Room on the left for the arrow at the open step, and above for a flag on the top one. */
const LEFT = 26;
const FLAG = 26;

/**
 * The steps from the lowest up. Stones get narrower on both sides, a stair on
 * the left only, so each has a ledge something can stand on.
 */
export function stackBoxes(
  look: StackLook,
  count: number,
  width: number,
  flagOnTop = false
): { boxes: RungBox[]; height: number; ledge: number } {
  const top = flagOnTop ? FLAG : 4;
  const left = look === "stones" ? LEFT : 2;
  const room = width - left - 2;
  const ledge = look === "stones" ? Math.round(room * 0.04) : Math.min(26, Math.round(room * 0.08));
  const boxes = Array.from({ length: count }, (_, i) => ({
    x: left + i * ledge,
    y: top + (count - 1 - i) * (STEP + GAP),
    w: room - i * ledge * (look === "stones" ? 2 : 1),
    h: STEP,
  }));
  return { boxes, height: top + count * (STEP + GAP), ledge };
}

/** A trail's stops from the lowest up: they wind from side to side on their way. */
export function trailStops(
  count: number,
  flagOnTop = false
): { stops: { x: number; y: number }[]; height: number } {
  const top = flagOnTop ? FLAG + 18 : 18;
  const WIND = [0, 46, 62, 30, 4, 40, 58];
  const stops = Array.from({ length: count }, (_, i) => ({
    x: 38 + WIND[i % WIND.length],
    y: top + (count - 1 - i) * STEP,
  }));
  return { stops, height: top + (count - 1) * STEP + 20 };
}
