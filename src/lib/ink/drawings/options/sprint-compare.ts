import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What the scores look at; the goal's is the flag every goal has (`signs.ts`). */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Velocity: the needle of a speedometer, well up. */
export const SPEED = draw("compare-speed", [
  { d: "M4.4 34.8Q4.6 9.4 24 9Q43.6 9.4 43.8 34.4Z", fill: "paper" },
  { d: "M10.4 28.8L14.6 29.8M14.4 18.6L17.8 21.6M24 13.6L24.1 18M33.8 18.4L30.6 21.4", w: 2 },
  { d: "M23.8 34.2L35.6 22.4", w: 3.2, tone: "danger" },
  { d: "M4 35L44.4 34.6L43.8 42.4L4.8 42.8Z", fill: "accent" },
]);

/** Quality: the work under a magnifying glass, and it passes. */
export const LENS = draw("compare-lens", [
  { d: "M29.6 29.4L42.4 42.6", w: 5.4 },
  { d: ring(20, 19.6, 14.6, 14.4, -2.2, 0.3), fill: "info" },
  { d: "M12.4 20Q16.4 22 18.6 26.4Q22 16.4 28.4 11.8", w: 3.4, tone: "success" },
]);

/** Scope stability: what was packed at the start still stands as it was stacked. */
export const STACK = draw("compare-stack", [
  { d: "M4.6 27L22.4 26.6L22.8 43.2L5 43.6Z", fill: "wood" },
  { d: "M25 26.6L42.8 26.2L43.2 42.8L25.4 43.2Z", fill: "accent2" },
  { d: "M14.6 8.6L32.4 8.2L32.8 24.6L15 25Z", fill: "warning" },
  { d: "M13.6 26.8L13.7 32.4M34 26.4L34.1 32M23.6 8.4L23.7 14", tone: "sub", w: 1.8 },
]);

/** Team happiness. */
export const SMILE = draw("compare-smile", [
  { d: ring(24, 24, 19, 18.8, -2.2, 0.3), fill: "warning" },
  { d: `${dot(17, 19.4)}${dot(30.8, 19.2)}`, w: 4.4 },
  { d: "M14 27.4Q24 39.6 34.2 27", w: 2.8 },
]);

/** Predictability: the sprint lands where the team aimed. */
export const ON_TARGET = draw("compare-on-target", [
  { d: ring(21, 26.8, 17, 16.8, -2.2, 0.3), fill: "danger" },
  { d: ring(21, 26.8, 10.2, 10, -2, 0.3), fill: "paper", w: 2.2 },
  { d: dot(21, 26.8), w: 5 },
  { d: "M21.4 26.4L36.6 11.4", w: 3 },
  { d: "M35 13L35.4 6.6L40.6 3.4L41 7.2L44.8 7.8L41.4 13Z", fill: "accent2", w: 2 },
]);
