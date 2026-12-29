import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { PLANTED_FLAG } from "../people";

/**
 * Signs that mean the same in every tool: something is in the way, a gate, and
 * whether a goal was reached. Shared, so a blocker looks like a blocker in the
 * standup, the cockpit and the retro.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A road barrier: something is in the way. `components/ink/barrier` paints its planks by a level. */
export const BARRIER = draw("barrier", [
  { d: "M11.4 27L10.6 42.6M36.8 26.6L37.8 42.4", w: 2.6 },
  { d: "M5.4 43.6L16.2 43.2M32 43.2L43 42.8", w: 2.6 },
  { d: "M9.8 32L38.6 31.4L38.9 36.6L10 37.4Z", fill: "warning", w: 2 },
  { d: "M3.6 13L16.6 12.8L11.8 26.6L3.9 26.8Z", fill: "danger" },
  { d: "M16.6 12.8L26.6 12.5L21.8 26.4L11.8 26.6Z", fill: "paper" },
  { d: "M26.6 12.5L36.6 12.2L31.8 26.2L21.8 26.4Z", fill: "danger" },
  { d: "M36.6 12.2L44.3 12L44.6 26L31.8 26.2Z", fill: "paper" },
  { d: ring(23.8, 7, 3.3, 3.3, -2, 0.3), fill: "warning", w: 2 },
]);

/** The gate is shut: not yet. */
export const GATE_DOWN = draw("gate-down", [
  { d: "M14.4 21.6L45 20.8L45.2 28L14.6 29Z", fill: "paper" },
  { d: "M21.6 21.4L28 21.2L24.6 28.6L18.2 28.8Z", fill: "danger", w: 1.7 },
  { d: "M35.2 21L41.6 20.9L38.2 28.2L31.8 28.4Z", fill: "danger", w: 1.7 },
  {
    d: "M5.6 43.4L5.8 20.2Q6 17.4 8.6 17.4L12 17.4Q14.4 17.6 14.4 20.2L14.8 43.4Z",
    fill: "sub",
  },
  { d: ring(10.2, 11.8, 3.9, 3.9, -2, 0.3), fill: "danger", w: 2 },
  { d: "M2.8 44Q24 45.2 45.4 43.8", tone: "sub", w: 1.6 },
]);

/** The gate is open: go on. */
export const GATE_UP = draw("gate-up", [
  { d: "M10.4 21.4L32.4 2.8L37 8.2L15 27Z", fill: "paper" },
  { d: "M16.4 16.4L21.2 12.2L23.8 19.4L19 23.6Z", fill: "danger", w: 1.7 },
  { d: "M26 8.2L30.8 4.2L33.4 11.2L28.6 15.4Z", fill: "danger", w: 1.7 },
  {
    d: "M5.6 43.4L5.8 26.2Q6 23.4 8.6 23.4L12 23.4Q14.4 23.6 14.4 26.2L14.8 43.4Z",
    fill: "sub",
  },
  { d: "M23.4 34.2L39.4 33.6M34.4 29L39.8 33.6L34.8 38.4", w: 2.6 },
  { d: "M2.8 44Q24 45.2 45.4 43.8", tone: "sub", w: 1.6 },
]);

/** The goal was met: the flag stands on the top. */
export const FLAG_PLANTED = draw("flag-planted", PLANTED_FLAG);

/** Partly met: the flag is halfway up the slope. */
export const FLAG_HALFWAY = draw("flag-halfway", [
  { d: "M2.8 43.8L32.2 11.4Q35 8.8 37.4 12.2L45.4 43.4Z", fill: "moss" },
  { d: "M17.4 29L16.8 7.6", w: 2.6 },
  { d: "M16.8 8.4Q10 10.4 2.8 13.4Q10 16.8 17 19.8Z", fill: "warning" },
  { d: `${dot(24.8, 29.2)}${dot(28.8, 24.6)}${dot(32.6, 19.6)}`, tone: "sub", w: 2.8 },
]);

/** Not met: the flag lies at the foot of the hill. */
export const FLAG_FALLEN = draw("flag-fallen", [
  { d: "M17.4 43.6L33.8 11.8Q36 8.8 38 12.4L45.6 43.4Z", fill: "moss" },
  { d: "M3 43.6L26.6 26.6", w: 2.6 },
  { d: "M26.4 26.8L14.2 35.6Q14.8 40.6 18.4 44Q24.4 37.8 26.4 26.8Z", fill: "danger" },
  { d: "M3 45.2Q10.6 44 20 45", tone: "sub", w: 1.6 },
]);

/** More than was promised: the flag is on the top and the way goes on up. */
export const FLAG_BEYOND = draw("flag-beyond", [
  { d: "M3 44Q8.8 41.4 12.6 35.4Q18.4 27.6 24.4 35.2Q29.6 41.8 37 43.8Z", fill: "moss" },
  { d: "M18.4 32L18 10.6", w: 2.6 },
  { d: "M18 11.4Q11.6 13 4.6 16.2Q11.6 19.4 18.2 22Z", fill: "info" },
  { d: "M26.4 29.6Q36.4 23 39.2 6.6M32.6 11.6L39.4 5L44 13", w: 2.6 },
]);

/** Nobody has said yet whether it was met. */
export const FLAG_ASKED = draw("flag-asked", [
  { d: "M11.4 4.2L10.4 43.4", w: 2.6 },
  { d: "M11.4 6.2Q24 10.2 41 5.4L40.6 27Q24.6 31.4 10.9 27.4Z", fill: "paper" },
  { d: "M22 14Q22.6 10.8 25.8 11Q29.4 11.4 28.8 14.6Q28.2 16.6 25.8 18L25.6 20.2", w: 2.6 },
  { d: dot(25.5, 24), w: 3 },
  { d: "M3.4 44Q15.6 42.4 30 43.8", tone: "sub", w: 1.6 },
]);

/** The answers to "Did we meet the goal?", by the answer's own value. */
export const GOAL_FLAGS = {
  met: FLAG_PLANTED,
  partly: FLAG_HALFWAY,
  "not-met": FLAG_FALLEN,
} as const;

/** How a sprint's done compares with what it said, by the grade's own value. */
export const SAY_DO_FLAGS = {
  met: FLAG_PLANTED,
  close: FLAG_HALFWAY,
  missed: FLAG_FALLEN,
  over: FLAG_BEYOND,
} as const;

/** How many: tally marks on a slip, five to a gate. */
export const TALLY_SLIP = draw("tally-slip", [
  { d: "M3.4 5.4L44.6 4.4L45.2 42.6L3 43.6Z", fill: "warning" },
  { d: "M10.6 12.6L10 34.6M16.8 12.2L16.6 35M23.2 12.6L23 34.6M29.4 12.2L29.6 34.8", w: 2.8 },
  { d: "M6 31.4L33.8 15.6", w: 2.8 },
  { d: "M38.6 12.6L38.4 34.8", w: 2.8 },
]);

/** Days in a row: a fire that is kept going. */
export const FLAME = draw("flame", [
  {
    d: "M24.8 3.2Q26.4 11.6 34.2 18.4Q41.4 25.6 38.4 34.6Q34.6 44.6 23.6 44.8Q12.2 44.2 9.4 34.2Q7.4 25.6 14 18.4Q15.2 23.2 18.6 24.2Q17.4 12.4 24.8 3.2Z",
    fill: "danger",
  },
  {
    d: "M24.8 23Q31.4 29.2 30.4 35.6Q29 41.6 23.8 41.6Q18 41.2 17.4 35.6Q17.2 31.4 20.6 29Q21.8 31.4 23.8 31.6Q22.8 27 24.8 23Z",
    fill: "warning",
    w: 1.8,
  },
]);
