import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The standup's two ways to hold it, its two formats, and a blocker cleared away. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Live: on their feet in a ring, one of them talking. */
export const STANDING_RING = draw("standing-ring", [
  {
    d: "M17.4 3.6L30.8 3.4Q33.8 3.6 33.8 6.6L33.6 11Q33.4 13.6 30.6 13.6L26.4 13.8L24 17.4L21.8 13.8L17.6 13.8Q14.6 13.6 14.6 10.8L14.6 6.6Q14.6 3.8 17.4 3.6Z",
    fill: "paper",
    w: 2.2,
  },
  { d: "M19.2 8.6L29.2 8.4", w: 2 },
  ...person(24, 25, 0.95, "accent"),
  ...person(10, 28.6, 0.95, "wood"),
  ...person(38, 28.4, 0.95, "accent2"),
]);

/** Async: letters waiting in their pigeonholes. */
export const PIGEONHOLES = draw("pigeonholes", [
  { d: "M4.4 5L43.6 4.6L44 43.4L4 43.8Z", fill: "wood" },
  { d: "M8.6 9L22 8.8L22 22L8.6 22.2ZM26 8.8L39.4 8.6L39.6 21.8L26 22Z", fill: "paper", w: 2 },
  {
    d: "M8.6 26.2L22 26L22 39.4L8.4 39.6ZM26 26L39.6 25.8L39.8 39.2L26 39.4Z",
    fill: "paper",
    w: 2,
  },
  { d: "M10.4 14L20.2 13.6L20.4 21.4L10.4 21.6Z", fill: "accent", w: 1.9 },
  { d: "M10.6 14.4L15.4 18L20 14", w: 1.7 },
  { d: "M27.8 31.4L37.8 31L38 38.6L27.8 38.8Z", fill: "accent3", w: 1.9 },
  { d: "M28 31.8L33 35.4L37.6 31.4", w: 1.7 },
]);

const SHEET = "M8 4.2Q24 3.2 40 4L40.4 44Q24 45 7.6 44.2Z";

/** Done, doing, and what stands in the way. */
export const SHEET_OF_DAYS = draw("sheet-of-days", [
  { d: SHEET, fill: "paper" },
  { d: "M12.4 11.6L15.2 14.6L20 8.2", tone: "success", w: 3 },
  { d: "M24.2 11.6L35 11.4M24.2 25L35 24.8M24.2 38L32 37.8", tone: "sub", w: 2.2 },
  { d: "M12 25L19.6 24.8M16.4 21.2L20.2 24.8L16.6 28.4", tone: "accent", w: 2.8 },
  { d: "M11.6 34.6L20.4 34.4L20.4 40.6L11.8 40.8Z", fill: "danger", w: 2 },
  { d: "M17.6 34.6L14.6 40.6", w: 1.8 },
]);

/** How far, what next, what is stuck. */
export const SHEET_OF_PROGRESS = draw("sheet-of-progress", [
  { d: SHEET, fill: "paper" },
  {
    d: "M10.8 15L10.8 11.8L13.4 11.7L13.4 15ZM14.6 15L14.6 9.4L17.2 9.3L17.2 15ZM18.4 15L18.4 7L21 6.9L21 15Z",
    fill: "success",
    w: 1.5,
  },
  { d: "M24.2 11.6L35 11.4M24.2 25L35 24.8M24.2 38L32 37.8", tone: "sub", w: 2.2 },
  { d: "M12.6 30L12.4 19.8", w: 2 },
  { d: "M12.4 20.2L20.6 22.6L12.6 25.4Z", fill: "accent", w: 1.9 },
  { d: "M16 32.4L21.4 41.8L10.8 42Z", fill: "warning", w: 2 },
  { d: `M16 35.8L16 38.4${dot(16.1, 40.2)}`, w: 1.8 },
]);

/** The barrier folded up and set aside: the way is clear. */
export const BARRIER_FOLDED = draw("barrier-folded", [
  { d: "M8.4 9.6L14.4 7.8L19.4 41.6L13.4 43.6Z", fill: "danger" },
  { d: "M9.8 18.6L15.8 16.6M11.4 28.8L17.4 26.8M12.8 37.4L18.6 35.4", w: 2 },
  { d: "M4 44.2L25.4 43.8", w: 2.4 },
  { d: ring(31.6, 23, 11.6, 11.6, -2.2, 0.3), fill: "success", w: 2.4 },
  { d: "M25.8 23.4Q28.8 25.4 30.4 28.4Q32.8 21.6 38 17.6", w: 3.2 },
]);
