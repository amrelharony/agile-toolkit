import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const disc = (x: number, y: number, r: number): string => `${ring(x, y, r, r, 0, 0)}Z`;

/** The kinds of work: something new, something broken, something patched up, and a guard. */

const BRICK = "M4.6 21.4L13 13.6L44 13.2L43.8 31.6L35.6 40.4L4.8 40.8Z";
const BRICK_EDGES = "M4.6 21.4L35.8 21L44 13.2M35.8 21L35.6 40.4";

export const FEATURE = draw("mix-feature", [
  { d: BRICK, fill: "moss" },
  { d: BRICK_EDGES, w: 2.4 },
  { d: "M20.4 25.6L20.6 36M15.2 30.8L25.8 30.6", w: 3 },
  { d: "M15.4 5.2L17.8 9.4M27.4 3L27.2 8.4M38.8 4.8L36 9", tone: "sub", w: 2.4 },
]);

export const DEFECT = draw("mix-defect", [
  { d: BRICK, fill: "danger" },
  { d: BRICK_EDGES, w: 2.4 },
  {
    d: "M22.4 13.4L19.6 20.8L24.8 26.4L17.6 32L21.4 40.6M24.8 26.4L31 30M19.6 20.8L13.4 27",
    w: 2.6,
  },
]);

export const DEBT = draw("mix-debt", [
  { d: "M3.4 16.6L44.6 16L44.8 34L3.6 34.6Z", fill: "wood" },
  { d: "M3.2 12.8L9.4 12.6L9.6 38.2L3.4 38.4ZM38.6 12.4L44.8 12.2L45 37.8L38.8 38Z", fill: "wood" },
  { d: "M14.8 14.2L30.4 11.4L33.6 34.8L17.8 37.8Z", fill: "paper" },
  { d: "M19.4 18.4L23.2 22M23.6 17.6L19.2 22.6M24.6 27.6L28.6 31.2M29 27L24.4 32", w: 2.2 },
  { d: "M22.6 41L22.8 44.6", tone: "info", w: 3 },
]);

export const RISK = draw("mix-risk", [
  {
    d: "M24 3.8Q31.8 9 41.6 9.2Q43.2 31.8 24.2 44.4Q5 31.8 6.4 9.4Q16.2 9 24 3.8Z",
    fill: "info",
  },
  { d: "M24 11.4Q29 14.4 35 15Q35 28.6 24.2 36.4Q13.2 28.6 13 15.2Q19 14.4 24 11.4Z", w: 2.2 },
]);

/** Nobody has said yet what kind it is. */
export const UNSORTED = draw("mix-unsorted", [
  { d: "M7.6 6.8L40 5.6L41 41.8L8.8 43Z", fill: "paper" },
  { d: "M18.6 17.4Q18.8 11.6 24.4 11.8Q30.6 12.2 30 18Q29.4 21.6 24.8 24.2L24.6 28.4", w: 3 },
  { d: dot(24.5, 34.8), w: 3.6 },
]);

/** The figures at a glance; the fifth is the shared barrier. */

export const DONE_PILE = draw("glance-done", [
  { d: "M14.4 7.6L42 10.8L38.8 33.6L11.6 30.6Z", fill: "paper" },
  { d: "M10 12.4L38 12.4L37.8 35.8L9.8 36Z", fill: "paper" },
  { d: "M5 17.8L33.2 16.4L34.4 41L6.2 42.4Z", fill: "moss" },
  { d: "M12.4 29.8L18.2 35.2L27.6 23", w: 3.4 },
]);

export const CYCLE_CLOCK = draw("glance-cycle", [
  { d: "M4.6 9L36.4 8.4L36.8 37L5 37.6Z", fill: "paper" },
  { d: "M4.6 9L36.4 8.4L36.6 16.8L4.8 17.4Z", fill: "danger" },
  { d: "M12 5L12.2 12M28.6 4.8L28.8 11.8", w: 2.8 },
  { d: `${dot(11.6, 23.4)}${dot(18.4, 23.2)}${dot(11.8, 30.6)}`, w: 3.2 },
  { d: "M29.8 17.8L36.2 17.6M33 18L33 21.6", w: 2.8 },
  { d: disc(33, 32.4, 10.8), fill: "warning" },
  { d: "M33 26L33 32.6L37.4 35", w: 2.6 },
]);

export const AGAIN = draw("glance-again", [
  { d: "M18 18.6L30.4 18.2L30.8 30.2L18.4 30.6Z", fill: "danger" },
  { d: "M7 21.6Q9 7 24 6.4Q36.4 6.6 40.6 17.4M42.6 8.6L41 18.4L31.6 15.4", w: 3 },
  { d: "M41.2 26.8Q39.4 41.4 24.2 42Q12 41.8 7.6 31M5.6 39.6L7.2 30L16.6 33", w: 3 },
]);

export const TOGETHER = draw("glance-together", [
  { d: disc(10.8, 19.4, 5.2), fill: "wood" },
  { d: disc(37.4, 19.2, 5.2), fill: "plum" },
  { d: "M3.2 41.8Q3.4 27.6 11.2 27.4Q18.6 27.6 19.6 41.6Z", fill: "wood" },
  { d: "M28.6 41.6Q29.4 27.4 37 27.2Q44.8 27.4 45 41.4Z", fill: "plum" },
  { d: "M12.8 43.6Q13.4 24.6 24 24.4Q34.8 24.6 35.4 43.4Z", fill: "info" },
  { d: disc(24, 13.2, 7.2), fill: "info" },
]);
